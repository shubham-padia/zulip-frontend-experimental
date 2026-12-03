// Pasting into the compose box, as zulip/zulip's
// web/src/compose_paste.ts (Apache-2.0): HTML on the clipboard
// becomes Markdown, through turndown with Zulip's own rules, and a
// pasted link to a Zulip channel, topic or message becomes a
// "#**channel>topic**" link, and a link that a linkifier makes
// becomes the linkifier's text, such as "#1234".

import TurndownService from "turndown";

import {fence_re} from "../markdown/fenced_code.ts";
import type {NarrowUrlContext} from "../narrow_url.ts";
import {narrow_to_hash, parse_narrow_terms} from "../narrow_url.ts";
import {make_narrow_url_context} from "../state/narrow_url_context.ts";
import type {AppState, Linkifier} from "../state/types.ts";
import {escape_html} from "../util.ts";

import {minimum_paste_size_to_avoid_direct_paste} from "./compose_long_paste.ts";
import {apply_selection, textarea_selection} from "./compose_textarea.ts";
import {
    escape_markdown_syntax_characters,
    will_produce_broken_stream_topic_link,
} from "./compose_typeahead.ts";
import {is_url} from "./is_url.ts";
import {reverse_linkify_text} from "./reverse_linkifier.ts";

export const MENTION_SELECTOR = ".user-mention, .user-group-mention, .topic-mention";

// What the Markdown for mentions needs to know.
export type PasteConverterContext = {
    user_full_name: (user_id: number) => string | undefined;
    group_name: (group_id: number) => string | undefined;
    // The organization's linkifiers, for pasted links that they make.
    linkifiers: readonly Linkifier[];
};

export type PasteContext = PasteConverterContext & {
    url_context: NarrowUrlContext;
    // The organization's Zulip server, whose links are Zulip links,
    // as well as this client's own.
    realm_url: string;
    empty_topic_display_name: string;
};

export function paste_context(state: AppState): PasteContext {
    return {
        user_full_name: (user_id) => state.users[user_id]?.full_name,
        group_name: (group_id) => state.user_groups[group_id]?.name,
        linkifiers: state.realm_linkifiers,
        url_context: make_narrow_url_context(state),
        realm_url: state.realm.realm_url,
        empty_topic_display_name: state.realm.realm_empty_topic_display_name,
    };
}

function deduplicate_newlines(attribute: string): string {
    // Any run of newlines, with any whitespace after each, becomes
    // a single newline.
    return attribute.replaceAll(/(\n+\s*)+/g, "\n");
}

function image_to_zulip_markdown(_content: string, node: HTMLElement): string {
    if (node.nodeName === "IMG" && node.classList.contains("emoji") && node.hasAttribute("alt")) {
        // For Zulip's custom emoji.
        return node.getAttribute("alt") ?? "";
    }
    // For inline images presented in Markdown syntax, we need the
    // original image rather than the thumbnail.
    const src =
        node.getAttribute("data-original-src") ??
        node.getAttribute("src") ??
        node.getAttribute("href") ??
        "";
    // Zulip and other Markdown images have alt text; older Zulip
    // image previews only have a title.
    const alt = node.classList.contains("inline-image")
        ? (node.getAttribute("alt") ?? "")
        : deduplicate_newlines(node.getAttribute("title") ?? "");
    return src === "" ? (node.getAttribute("alt") ?? "") : `![${alt}](${src})`;
}

function is_ignored_node(child: ChildNode): boolean {
    // Empty or whitespace-only text, and comments.
    return child.nodeValue?.trim() === "" || child.nodeName === "#comment";
}

// The count of text nodes with text in the tree, stopping once it
// reaches `cutoff`, to avoid walking the whole tree.
function count_valid_text_nodes_upto(child_nodes: ChildNode[], cutoff: number): number {
    if (cutoff <= 0) {
        return 0;
    }
    let textful_nodes = 0;
    for (const child of child_nodes) {
        if (is_ignored_node(child)) {
            continue;
        }
        if (child.nodeValue && child.nodeType === Node.TEXT_NODE) {
            textful_nodes += 1;
            if (textful_nodes >= cutoff) {
                return textful_nodes;
            }
        }
        textful_nodes += count_valid_text_nodes_upto([...child.childNodes], cutoff - textful_nodes);
        if (textful_nodes >= cutoff) {
            return textful_nodes;
        }
    }
    return textful_nodes;
}

function within_single_element(html_fragment: HTMLElement): boolean {
    return (
        html_fragment.childNodes.length === 1 &&
        html_fragment.firstElementChild !== null &&
        html_fragment.firstElementChild.innerHTML !== ""
    );
}

// Whether the fragment has one text node with text, so that its
// styles, such as a heading's, can be dropped.
function has_single_textful_child_node(html_fragment: HTMLElement): boolean {
    if (count_valid_text_nodes_upto([...html_fragment.childNodes], 2) >= 2) {
        return false;
    }
    return (
        html_fragment.firstElementChild !== null && html_fragment.firstElementChild.innerHTML !== ""
    );
}

function get_the_only_textful_child_content(child_nodes: ChildNode[]): string | null {
    for (const child of child_nodes) {
        if (is_ignored_node(child)) {
            continue;
        }
        if (child.nodeValue && child.nodeType === Node.TEXT_NODE) {
            // There is only one such text node.
            return child.nodeValue;
        }
        const child_text_node = get_the_only_textful_child_content([...child.childNodes]);
        if (child_text_node) {
            return child_text_node;
        }
    }
    return null;
}

function parse_body(paste_html: string): HTMLElement {
    return new DOMParser().parseFromString(paste_html, "text/html").body;
}

export function is_white_space_pre(paste_html: string): boolean {
    const html_fragment = parse_body(paste_html);
    return (
        within_single_element(html_fragment) &&
        html_fragment.firstElementChild instanceof HTMLElement &&
        html_fragment.firstElementChild.style.whiteSpace === "pre"
    );
}

function is_from_excel(body: HTMLElement): boolean {
    const html_tag = body.parentElement;
    if (html_tag?.nodeName !== "HTML") {
        return false;
    }
    const excel_namespaces = [
        "urn:schemas-microsoft-com:office:excel",
        "urn:schemas-microsoft-com:office:office",
    ];
    const has_excel_metadata = [...html_tag.querySelectorAll("meta")].some(
        (meta) =>
            (meta.name === "ProgId" && meta.content === "Excel.Sheet") ||
            (meta.name === "Generator" && meta.content.includes("Microsoft Excel")),
    );
    if (!has_excel_metadata || !html_tag.querySelector("[class^='xl']")) {
        return false;
    }
    const html_outer = html_tag.outerHTML;
    return (
        html_outer.includes("<!--StartFragment-->") &&
        excel_namespaces.some((namespace) => html_outer.includes(namespace))
    );
}

// Pasting only a table from LibreOffice Writer looks the same.
function is_from_libreoffice_calc(body: HTMLElement): boolean {
    const html_tag = body.parentElement;
    if (html_tag?.nodeName !== "HTML") {
        return false;
    }
    const has_libreoffice_metadata = [...html_tag.querySelectorAll("meta")].some(
        (meta) => meta.name === "generator" && meta.content.startsWith("LibreOffice"),
    );
    // Calc always pastes a single <table>; Writer may paste more.
    return (
        has_libreoffice_metadata &&
        body.children.length <= 1 &&
        body.firstElementChild?.tagName === "TABLE"
    );
}

// Whether the paste is an image, for the upload to handle.
export function is_single_image(paste_html: string): boolean {
    const html_fragment = parse_body(paste_html);
    return (
        is_from_excel(html_fragment) ||
        is_from_libreoffice_calc(html_fragment) ||
        (html_fragment.querySelectorAll("img").length === 1 &&
            count_valid_text_nodes_upto([...html_fragment.childNodes], 1) === 0)
    );
}

function get_code_block_language(
    pre_element: HTMLElement,
    code_element_class_name: string,
): string {
    if (pre_element.parentElement?.classList.contains("zulip-code-block") === true) {
        return pre_element.closest(".codehilite")?.getAttribute("data-code-language") ?? "";
    }
    return /language-(\S+)/.exec(code_element_class_name)?.[1] ?? "";
}

function is_absolute_http_url(url: string): boolean {
    try {
        const parsed = new URL(url);
        return parsed.protocol === "http:" || parsed.protocol === "https:";
    } catch {
        return false;
    }
}

// Whether a link's text is its URL. The serialized href adds a
// trailing slash to an empty path, so the attribute can match where
// the href does not. A relative reference such as "#usage" can equal
// the attribute without being the URL, and keeps its link.
function is_raw_url_link_text(content: string, node: HTMLAnchorElement): boolean {
    if (content === node.href) {
        return true;
    }
    return content === (node.getAttribute("href") ?? "") && is_absolute_http_url(content);
}

// As compose_ui.cursor_inside_inline_code_span: whether the cursor
// follows an opening run of backticks on its line that is not yet
// closed.
export function cursor_inside_inline_code_span(textarea: HTMLTextAreaElement): boolean {
    const value = textarea.value;
    const caret = textarea.selectionStart;
    const line_start = value.lastIndexOf("\n", caret - 1) + 1;
    const current_line_prefix = value.slice(line_start, caret);

    let open_backtick_count = 0;
    for (const match of current_line_prefix.matchAll(/`+/g)) {
        const count = match[0].length;
        // A code span closes only with as many backticks as opened it.
        if (open_backtick_count === 0) {
            open_backtick_count = count;
        } else if (count === open_backtick_count) {
            open_backtick_count = 0;
        }
    }
    return open_backtick_count > 0;
}

// Whether text at `position` would be in a code block once the
// message is rendered. Zulip renders the message to find out; the
// fences are what decide it, so this follows them as
// fenced_code.ts does: a quote's content is Markdown, while the
// content of a spoiler or math block is not code.
export function position_inside_code_block(content: string, position: number): boolean {
    const lines = content.slice(0, position).split("\n");
    // The line with the cursor is never a fence once text is in it.
    lines.pop();
    const open_fences: {fence: string; is_code: boolean; is_quote: boolean}[] = [];
    for (const line of lines) {
        const top = open_fences.at(-1);
        if (top !== undefined && line === top.fence) {
            open_fences.pop();
            continue;
        }
        if (top !== undefined && !top.is_quote) {
            continue;
        }
        const match = fence_re.exec(line);
        if (match) {
            const lang = match[3] ?? "";
            const is_quote = lang === "quote";
            const is_code = !is_quote && !["spoiler", "math", "tex", "latex"].includes(lang);
            open_fences.push({fence: match[1] ?? "", is_code, is_quote});
        }
    }
    return open_fences.at(-1)?.is_code === true;
}

export function cursor_inside_code_block(textarea: HTMLTextAreaElement): boolean {
    return position_inside_code_block(textarea.value, textarea.selectionStart);
}

export function paste_handler_converter(
    paste_html: string,
    context: PasteConverterContext,
    textarea?: HTMLTextAreaElement,
): string {
    const copied_html_fragment = parse_body(paste_html);
    const outer_elements_to_retain = ["PRE", "UL", "OL", "A", "CODE", "TIME"];
    // If the whole selection is in one element, such as an <h1>,
    // its styling is dropped, unless it is what shows the structure
    // of the copied content. A mention anywhere in the selection must
    // reach the mention rule, so it never takes this path.
    const first_element = copied_html_fragment.firstElementChild;
    if (
        has_single_textful_child_node(copied_html_fragment) &&
        first_element !== null &&
        !outer_elements_to_retain.includes(first_element.nodeName) &&
        copied_html_fragment.querySelector(MENTION_SELECTOR) === null
    ) {
        const text_content = get_the_only_textful_child_content([...copied_html_fragment.children]);
        if (text_content) {
            // Firefox keeps the wrapping newlines of a <p> in its
            // text, which would wrap the pasted paragraph badly.
            return text_content.replaceAll(/\s*\n\s*/g, " ");
        }
        paste_html = first_element.innerHTML;
    }

    const turndown_service = new TurndownService({
        emDelimiter: "*",
        codeBlockStyle: "fenced",
        headingStyle: "atx",
        br: "",
    });
    // No escaping, which would add backslashes.
    turndown_service.escape = (text) => text;

    turndown_service.addRule("mentions", {
        filter: (node) => node.nodeName === "SPAN" && node.matches(MENTION_SELECTOR),
        replacement(_content, node) {
            const is_silent = node.classList.contains("silent");
            const is_group = node.classList.contains("user-group-mention");
            // Group mentions use @*name*; user, topic and wildcard
            // mentions use @**name**.
            const delimiter = is_group ? "*" : "**";
            const prefix = (is_silent ? "@_" : "@") + delimiter;

            const user_id = node.getAttribute("data-user-id");
            if (
                node.classList.contains("user-mention") &&
                !node.classList.contains("channel-wildcard-mention") &&
                user_id !== null
            ) {
                // The user's own name rather than the shown text,
                // which can have a suffix such as "(guest)". An unknown
                // user gets the id-only syntax, which the server
                // resolves.
                const full_name = context.user_full_name(Number(user_id));
                return `${prefix}${full_name ?? ""}|${user_id}${delimiter}`;
            }

            const group_id = node.getAttribute("data-user-group-id");
            if (is_group && group_id !== null) {
                // A system group shows a name, such as "Owners", that
                // is not its mention name, such as "role:owners".
                const group_name = context.group_name(Number(group_id));
                if (group_name !== undefined) {
                    return `${prefix}${group_name}${delimiter}`;
                }
            }

            let name = (node.textContent ?? "").trim();
            if (name.startsWith("@")) {
                name = name.slice(1);
            }
            return `${prefix}${name}${delimiter}`;
        },
    });
    turndown_service.addRule("style", {
        filter: "style",
        replacement: () => "",
    });
    turndown_service.addRule("strikethrough", {
        filter: (node) => ["DEL", "S", "STRIKE"].includes(node.nodeName),
        replacement: (content) => `~~${content}~~`,
    });
    turndown_service.addRule("timestamp", {
        filter(node) {
            // The wrapper tells Zulip's timestamps from other sites'
            // <time datetime> elements.
            if (
                node.nodeName === "TIME" &&
                node.hasAttribute("datetime") &&
                node.querySelector(".timestamp-content-wrapper") !== null
            ) {
                return true;
            }
            // Chrome drops the <time> when it copies, so the copy
            // handler keeps the time on the wrapper's text.
            return node.hasAttribute("data-datetime") && node.closest("time") === null;
        },
        replacement(_content, node) {
            const datetime = node.getAttribute("datetime") ?? node.getAttribute("data-datetime");
            return `<time:${datetime ?? ""}>`;
        },
    });
    turndown_service.addRule("links", {
        filter: ["a"],
        replacement(content, node) {
            if (!(node instanceof HTMLAnchorElement)) {
                return content;
            }
            if (is_raw_url_link_text(content, node)) {
                return content;
            }
            if (node.childNodes.length === 1 && node.firstChild?.nodeName === "IMG") {
                // A link around only an image is the image.
                return content;
            }
            if (reverse_linkify_text(node.href, context.linkifiers) === content.trim()) {
                // The link text is already the linkifier's text for
                // the URL.
                return content;
            }
            return `[${content}](${node.href})`;
        },
    });
    turndown_service.addRule("listItem", {
        // As turndown's own rule, with an indent of 2 spaces rather
        // than 4.
        filter: "li",
        replacement(content, node) {
            content = content.replace(/^\n+/, "").replace(/\n+$/, "\n").replaceAll("\n", "\n  ");
            let prefix = "* ";
            const parent = node.parentElement;
            if (parent?.nodeName === "OL") {
                const start = parent.getAttribute("start");
                const index = [...parent.children].indexOf(node);
                prefix = `${start ? Number(start) + index : index + 1}. `;
            }
            return prefix + content + (node.nextSibling && !content.endsWith("\n") ? "\n" : "");
        },
    });

    // A math block is a .katex-display for each expression, in one
    // <p>, with empty ones for extra blank lines between them. The
    // rule takes every .katex-display, so that none become text, and
    // writes the whole <p> once, from the TeX in each annotation.
    // Inline math is the same, with a .katex in place of each
    // .katex-display.
    const processed_math_block_parents = new Set<HTMLElement>();
    turndown_service.addRule("katex-math-block", {
        filter: (node) =>
            node.classList.contains("katex-display") &&
            node.closest(".katex-display > .katex-display") === null,
        replacement(content, node) {
            const parent = node.parentElement;
            if (parent === null || processed_math_block_parents.has(parent)) {
                return "";
            }
            processed_math_block_parents.add(parent);
            let math_block_markdown = "```math\n";
            let consecutive_empty_display_count = 0;
            for (const child of parent.children) {
                const annotation_element = child.querySelector(
                    ':scope .katex-mathml annotation[encoding="application/x-tex"]',
                );
                if (annotation_element?.textContent) {
                    math_block_markdown += annotation_element.textContent.trim() + "\n\n";
                    consecutive_empty_display_count = 0;
                } else {
                    // A math block selected with no text before it
                    // has no annotation in its first display.
                    if (
                        child.classList.contains("katex-display") &&
                        child.querySelector("math")?.textContent !== ""
                    ) {
                        math_block_markdown += content + "\n\n";
                        continue;
                    }
                    math_block_markdown +=
                        consecutive_empty_display_count === 0 ? "\n".repeat(3) : "\n\n";
                    consecutive_empty_display_count += 1;
                }
            }
            // No extra newline at the end.
            return math_block_markdown.slice(0, -1) + "```";
        },
    });
    turndown_service.addRule("katex-inline-math", {
        filter(node) {
            if (
                !node.classList.contains("katex-mathml") &&
                !node.classList.contains("katex-html")
            ) {
                return false;
            }
            // The math block rule writes those in a .katex-display.
            return node.parentElement?.parentElement?.classList.contains("katex-display") !== true;
        },
        replacement(content, node) {
            if (node.classList.contains("katex-html")) {
                return "";
            }
            const annotation_element = node.querySelector(
                'annotation[encoding="application/x-tex"]',
            );
            const katex_source = annotation_element?.textContent?.trim() ?? content;
            return `$$${katex_source}$$`;
        },
    });
    turndown_service.addRule("zulipImagePreview", {
        // Image previews in Zulip messages; message_inline_image is
        // for content from older versions of Zulip.
        filter: (node) =>
            (node.classList.contains("message_inline_image") ||
                node.classList.contains("message-media-preview-image")) &&
            node.firstChild?.nodeName === "A",
        replacement(content, node) {
            // A preview whose link is copied too is skipped, so that
            // the link is not pasted twice. The link, when copied,
            // comes before the preview, as the first element with
            // its URL.
            const copied_html = new DOMParser().parseFromString(paste_html, "text/html");
            const image_link = node.firstElementChild;
            const href = image_link?.getAttribute("href") ?? "";
            const anchor_parent = copied_html.querySelector(
                `a[href='${CSS.escape(href)}']`,
            )?.parentElement;
            if (
                !(image_link instanceof HTMLElement) ||
                href === "" ||
                anchor_parent?.classList.contains("message_inline_image") !== true ||
                !anchor_parent.classList.contains("message-media-preview-image")
            ) {
                return "";
            }
            return image_to_zulip_markdown(content, image_link);
        },
    });
    turndown_service.addRule("images", {
        filter: "img",
        replacement: image_to_zulip_markdown,
    });
    // As turndown's own rule, except that: a one-line code block with
    // no language becomes inline code; a <pre> whose only non-empty
    // child is a <code> counts, as Zulip's code blocks are; a Zulip
    // code block keeps its language; and inline code gets no
    // backticks if the cursor is already in an inline code span.
    turndown_service.addRule("fencedCodeBlock", {
        filter(node, options) {
            const text_children = [...node.childNodes].filter(
                (child) => child.textContent !== null && child.textContent.trim() !== "",
            );
            return (
                options.codeBlockStyle === "fenced" &&
                node.nodeName === "PRE" &&
                text_children.length === 1 &&
                text_children[0]?.nodeName === "CODE"
            );
        },
        replacement(content, node, options) {
            const code_element = [...node.children].find((child) => child.nodeName === "CODE");
            const code = code_element?.textContent ?? "";
            const language = get_code_block_language(
                node,
                code_element?.getAttribute("class") ?? "",
            );
            if (!code.includes("\n")) {
                if (textarea !== undefined && cursor_inside_inline_code_span(textarea)) {
                    return content;
                }
                if (!code) {
                    return "";
                }
                const extra_space = /^`|^ .*?[^ ].* $|`$/.test(code) ? " " : "";
                // The shortest run of backticks not in the code.
                let delimiter = "`";
                const matches = new Set(Array.from(code.matchAll(/`+/g), (match) => match[0]));
                while (matches.has(delimiter)) {
                    delimiter += "`";
                }
                return delimiter + extra_space + code + extra_space + delimiter;
            }

            const fence_char = (options.fence ?? "```").charAt(0);
            let fence_size = 3;
            const fence_in_code_re = new RegExp(`^${fence_char}{3,}`, "gm");
            for (const match of code.matchAll(fence_in_code_re)) {
                if (match[0].length >= fence_size) {
                    fence_size = match[0].length + 1;
                }
            }
            const fence = fence_char.repeat(fence_size);
            return `\n\n${fence}${language}\n${code.replace(/\n$/, "")}\n${fence}\n\n`;
        },
    });
    // Block elements get two newlines around them in turndown; a
    // <div> gets one, as editors such as VS Code wrap each line in
    // one.
    turndown_service.addRule("no extra newline", {
        filter: "div",
        replacement: (content) => `\n${content}\n`,
    });
    turndown_service.addRule("message-header paste output", {
        filter: (node) =>
            node.nodeName === "P" && node.getAttribute("data-message-header-paragraph") === "true",
        replacement: (content) => `\n\n${content}\n`,
    });

    let markdown_text = turndown_service.turndown(paste_html);
    // Escaped ordered list syntax.
    markdown_text = markdown_text.replaceAll(/^(\W* {0,3})(\d+)\\\. /gm, "$1$2. ");
    // No newlines before a list or between its items.
    markdown_text = markdown_text.replaceAll(/\n+([*+-])[ \t]+/g, "\n$1 ");
    return markdown_text;
}

function can_paste_url_over_range(textarea: HTMLTextAreaElement): boolean {
    const selected = textarea.value.slice(textarea.selectionStart, textarea.selectionEnd);
    // Nothing selected, or a URL, which a URL does not link.
    return selected !== "" && !is_url(selected.trim());
}

export function cursor_at_markdown_link_marker(textarea: HTMLTextAreaElement): boolean {
    const start = textarea.selectionStart;
    return textarea.value.slice(Math.max(0, start - 2), start) === "](";
}

export function maybe_transform_html(html: string, text: string): string {
    if (is_white_space_pre(html)) {
        // Text styled with `white-space: pre`, such as from VS Code,
        // is pasted as it is, as code.
        return `<pre><code>${escape_html(text)}</code></pre>`;
    }
    return html;
}

// Replaces the selection with the text, with undo.
function insert_text(textarea: HTMLTextAreaElement, text: string): void {
    const {text: value, start, end} = textarea_selection(textarea);
    const cursor = start + text.length;
    apply_selection(textarea, {
        text: value.slice(0, start) + text + value.slice(end),
        start: cursor,
        end: cursor,
    });
}

// Replaces the selection with the text, and selects it, so that a
// following insert_text replaces it as a separate undo step.
function add_text_and_select(textarea: HTMLTextAreaElement, text: string): void {
    const {text: value, start, end} = textarea_selection(textarea);
    apply_selection(textarea, {
        text: value.slice(0, start) + text + value.slice(end),
        start,
        end: start + text.length,
    });
}

// The pasted text goes in first, so that undo gives it back.
function replace_pasted_text(
    textarea: HTMLTextAreaElement,
    pasted_text: string,
    replacement_text: string,
): void {
    add_text_and_select(textarea, pasted_text);
    insert_text(textarea, replacement_text);
}

// As compose_ui.format_text's "linked": the selection becomes the
// text of a link to the URL, with the cursor after it.
function paste_url_over_selection(textarea: HTMLTextAreaElement, url: string): void {
    const {text, start, end} = textarea_selection(textarea);
    const selected = text.slice(start, end);
    const trimmed_start = start + selected.length - selected.trimStart().length;
    const trimmed_end = end - (selected.length - selected.trimEnd().length);
    const link = `[${text.slice(trimmed_start, trimmed_end)}](${url})`;
    const cursor = trimmed_start + link.length;
    apply_selection(textarea, {
        text: text.slice(0, trimmed_start) + link + text.slice(trimmed_end),
        start: cursor,
        end: cursor,
    });
}

function is_zulip_origin(url: URL, realm_url: string): boolean {
    if (url.origin === window.location.origin) {
        return true;
    }
    try {
        return url.origin === new URL(realm_url).origin;
    } catch {
        return false;
    }
}

// As hash_util.decode_stream_topic_from_url: the channel, topic and
// message of a link to them, or null for any other URL.
export function decode_stream_topic_from_url(
    url_text: string,
    context: PasteContext,
): {channel_id: number; topic_name?: string; message_id?: number} | null {
    let url: URL;
    try {
        url = new URL(url_text, window.location.origin);
    } catch {
        return null;
    }
    if (!is_zulip_origin(url, context.realm_url) || !url.hash.startsWith("#narrow")) {
        return null;
    }
    const terms = parse_narrow_terms(url.hash, context.url_context);
    // Only a channel, a topic and a message.
    if (terms === undefined || terms.length > 3) {
        return null;
    }
    const [channel_term, topic_term, message_term] = terms;
    if (channel_term?.operator !== "channel" || channel_term.negated) {
        return null;
    }
    const channel_id = channel_term.operand;
    if (topic_term === undefined) {
        return {channel_id};
    }
    if (topic_term.operator !== "topic") {
        return null;
    }
    const topic_name = topic_term.operand;
    if (message_term === undefined) {
        return {channel_id, topic_name};
    }
    if (message_term.operator === "with") {
        // A link that follows the message is a link to its topic.
        return {channel_id, topic_name};
    }
    if (message_term.operator !== "near") {
        return null;
    }
    return {channel_id, topic_name, message_id: message_term.operand};
}

// As topic_link_util.get_fallback_markdown_link: a Markdown link,
// for a name that would break the "#**channel>topic**" syntax.
function get_fallback_markdown_link(
    channel_id: number,
    channel_name: string,
    topic_name: string | undefined,
    message_id: number | undefined,
    context: PasteContext,
): string {
    const escape = escape_markdown_syntax_characters;
    if (topic_name === undefined) {
        const url = narrow_to_hash({kind: "channel", channel_id}, context.url_context);
        return `[#${escape(channel_name)}](${url})`;
    }
    const topic_url = narrow_to_hash(
        {kind: "topic", channel_id, topic: topic_name},
        context.url_context,
    );
    const topic_display_name = topic_name === "" ? context.empty_topic_display_name : topic_name;
    const label = `#${escape(channel_name)} > ${escape(topic_display_name)}`;
    if (message_id !== undefined) {
        return `[${label} @ 💬](${topic_url}/near/${message_id})`;
    }
    return `[${label}](${topic_url})`;
}

export function try_stream_topic_syntax_text(text: string, context: PasteContext): string | null {
    const stream_topic = decode_stream_topic_from_url(text, context);
    if (stream_topic === null) {
        return null;
    }
    const {channel_id, topic_name, message_id} = stream_topic;
    const channel_name = context.url_context.channel_name(channel_id);
    if (channel_name === undefined) {
        return null;
    }
    // The URL is a valid link, but the #**channel>topic** syntax for
    // it could be broken.
    if (
        will_produce_broken_stream_topic_link(channel_name) ||
        (topic_name !== undefined && will_produce_broken_stream_topic_link(topic_name))
    ) {
        return get_fallback_markdown_link(
            channel_id,
            channel_name,
            topic_name,
            message_id,
            context,
        );
    }
    let syntax_text = `#**${channel_name}`;
    if (topic_name !== undefined) {
        syntax_text += `>${topic_name}`;
    }
    if (message_id !== undefined) {
        syntax_text += `@${message_id}`;
    }
    return `${syntax_text}**`;
}

// Pastes the text, as Markdown from the HTML where there is HTML.
export function do_paste_text(
    textarea: HTMLTextAreaElement,
    paste_html: string,
    paste_text: string,
    context: PasteConverterContext,
): void {
    let text_to_insert = paste_text;
    if (paste_html !== "") {
        text_to_insert = paste_handler_converter(paste_html, context, textarea);
        const trimmed_paste_text = paste_text.trim();
        if (trimmed_paste_text !== text_to_insert) {
            // The plain text goes in first, so that undo gives back
            // the text without the formatting.
            add_text_and_select(textarea, trimmed_paste_text);
        }
    }
    const reverse_linkified_text = reverse_linkify_text(text_to_insert, context.linkifiers);
    if (reverse_linkified_text !== null) {
        // The URLs go in first, so that undo gives them back.
        add_text_and_select(textarea, text_to_insert);
        text_to_insert = reverse_linkified_text;
    }
    insert_text(textarea, text_to_insert);
}

// Whether Shift is down, so that Ctrl+Shift+V pastes plain text in
// Firefox too, which does not do it on its own.
let shift_pressed = false;
let tracking_shift = false;

export function track_shift_key(): void {
    if (tracking_shift) {
        return;
    }
    tracking_shift = true;
    const update = (event: KeyboardEvent): void => {
        shift_pressed = event.shiftKey;
    };
    window.addEventListener("keydown", update, {capture: true});
    window.addEventListener("keyup", update, {capture: true});
    window.addEventListener("blur", () => {
        shift_pressed = false;
    });
}

// What the paste handler reads of a paste event.
export type PasteEvent = {
    readonly clipboardData: Pick<DataTransfer, "getData"> | null;
    preventDefault: () => void;
};

// The textarea's paste handler. It leaves a paste with no HTML and
// no Zulip link to the browser.
export function paste_handler(
    event: PasteEvent,
    textarea: HTMLTextAreaElement,
    context: PasteContext,
    // Whether a long paste waits for the choice in the compose box's
    // banner; the message edit form has no such banner.
    has_long_paste_banner = true,
): void {
    const clipboard_data = event.clipboardData;
    if (clipboard_data === null || textarea.readOnly || textarea.disabled) {
        return;
    }
    const paste_text = clipboard_data.getData("text");
    let paste_html = clipboard_data.getData("text/html");
    const reverse_linkified_text = reverse_linkify_text(paste_text, context.linkifiers);
    const trimmed_paste_text = paste_text.trim();
    // A long paste waits for the choice in its banner.
    const avoid_direct_paste =
        has_long_paste_banner && paste_text.length >= minimum_paste_size_to_avoid_direct_paste;

    // Links only, over a selection that a link can take.
    if (is_url(trimmed_paste_text)) {
        if (cursor_at_markdown_link_marker(textarea)) {
            // After "](", the URL goes in as it is.
            return;
        }
        if (can_paste_url_over_range(textarea)) {
            event.preventDefault();
            paste_url_over_selection(textarea, trimmed_paste_text);
            return;
        }
        if (!cursor_inside_code_block(textarea) && !shift_pressed) {
            const syntax_text = try_stream_topic_syntax_text(trimmed_paste_text, context);
            if (syntax_text !== null) {
                event.preventDefault();
                replace_pasted_text(textarea, trimmed_paste_text, `${syntax_text} `);
            }
            if (reverse_linkified_text !== null) {
                event.preventDefault();
                replace_pasted_text(textarea, paste_text, reverse_linkified_text);
            }
            return;
        }
    }
    // No Markdown nor linkifier text in a code block, nor with Shift.
    if (
        (paste_html !== "" || reverse_linkified_text !== null) &&
        !cursor_inside_code_block(textarea) &&
        !shift_pressed
    ) {
        if (is_single_image(paste_html)) {
            // The upload takes an image.
            return;
        }
        event.preventDefault();
        if (!avoid_direct_paste) {
            paste_html = maybe_transform_html(paste_html, paste_text);
            do_paste_text(textarea, paste_html, paste_text, context);
        }
    }
    if (avoid_direct_paste) {
        event.preventDefault();
    }
}
