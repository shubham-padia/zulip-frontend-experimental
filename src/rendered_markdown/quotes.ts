// Quotes of a message start with a line that says who wrote it and
// links to it, as "Quote message" writes it. Such a quote shows as one
// line, with the person's picture, the time of the message and its
// first words, and opens in place. The text in the page stays the
// same, for copying and quoting.

import {$t} from "../i18n.ts";
import {
    known_picture_kind,
    load_picture_kind,
    picture_src,
} from "../user_picture/generated_pictures.ts";
import {initials_color_class, name_initials} from "../user_picture/initials.ts";

import {chevron_down_icon} from "./dom_icons.ts";
import {element_text} from "./message_text.ts";

// The id at the end of a link to a message, such as
// "/#narrow/channel/9-Denmark/topic/lunch/near/12".
const MESSAGE_LINK_HASH = /#narrow\/.*\/near\/(\d+)$/;

// Sent from the line of a quote that the user opened or closed.
export const QUOTE_TOGGLED_EVENT = "quote-toggled";

// More than a line has room for.
const MAX_PREVIEW_LENGTH = 300;

export type QuoteSource = {
    line: HTMLElement;
    link: HTMLAnchorElement;
    author_id: number;
    message_id: number;
};

// The blockquotes after the line. "Quote message" writes no line for
// a message of the same person and conversation as the one before.
function quotes_after(line: Element): Element[] {
    const quotes: Element[] = [];
    let next = line.nextElementSibling;
    while (next?.tagName === "BLOCKQUOTE") {
        quotes.push(next);
        next = next.nextElementSibling;
    }
    return quotes;
}

function is_quote_open(line: Element): boolean {
    return line.classList.contains("quote-source-open");
}

function set_quote_open(line: Element, open: boolean): void {
    line.classList.toggle("quote-source-open", open);
    for (const quote of quotes_after(line)) {
        quote.classList.toggle("quoted-message-open", open);
    }
    line.querySelector(".quote-toggle")?.setAttribute("aria-expanded", String(open));
}

function quote_toggle(): HTMLButtonElement {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "quote-toggle";
    button.setAttribute("aria-label", $t({defaultMessage: "Quoted message"}));
    button.append(chevron_down_icon());
    return button;
}

// Reads the line before a quote, if it starts with a silent mention
// and a link to a message, and ends with a colon. Between them it may
// say which conversation the message is from.
function parse_quote_source(line: Element | null): QuoteSource | undefined {
    if (!(line instanceof HTMLParagraphElement)) {
        return undefined;
    }
    const [mention, link] = line.children;
    if (
        !(mention instanceof HTMLElement) ||
        !mention.matches(".user-mention.silent") ||
        !(link instanceof HTMLAnchorElement)
    ) {
        return undefined;
    }
    const message_id = MESSAGE_LINK_HASH.exec(link.getAttribute("href") ?? "")?.[1];
    const text_before_link = [...line.childNodes]
        .slice(0, [...line.childNodes].indexOf(link))
        .filter((node) => node !== mention)
        .map((node) => node.textContent)
        .join("");
    if (
        message_id === undefined ||
        text_before_link.trim() !== "" ||
        !/[:：]\s*$/.test(line.textContent)
    ) {
        return undefined;
    }
    return {
        line,
        link,
        author_id: Number(mention.dataset["userId"]),
        message_id: Number(message_id),
    };
}

// The person's own words in a quote, without what they quoted, unless
// they wrote nothing else.
function quote_preview(quote: Element): string {
    const own_words = document.createElement("div");
    own_words.append(...quote.cloneNode(true).childNodes);
    for (const nested of own_words.querySelectorAll("blockquote")) {
        parse_quote_source(nested.previousElementSibling)?.line.remove();
        nested.remove();
    }
    const text = element_text(own_words);
    return text === "" ? element_text(quote) : text;
}

// Makes the quotes that say whose message they quote show as one line,
// and returns those lines.
export function process_quotes(content: DocumentFragment): QuoteSource[] {
    const quote_sources: QuoteSource[] = [];
    for (const quote of content.querySelectorAll("blockquote")) {
        const source = parse_quote_source(quote.previousElementSibling);
        if (source === undefined) {
            continue;
        }
        const {line, link} = source;
        const quotes = quotes_after(line);
        line.classList.add("quote-source");
        line.querySelector(".user-mention")?.classList.add("quote-author");
        link.classList.add("quote-link");
        for (const element of quotes) {
            element.classList.add("quoted-message");
        }
        const colon = link.nextSibling;
        if (colon === line.lastChild && colon !== null) {
            // It has no use beside the words.
            const hidden = document.createElement("span");
            hidden.className = "quote-colon";
            colon.replaceWith(hidden);
            hidden.append(colon);
        }
        line.dataset["preview"] = quotes
            .map((element) => quote_preview(element))
            .join(" ")
            .slice(0, MAX_PREVIEW_LENGTH);
        line.append(quote_toggle());
        // What a search found shows.
        set_quote_open(
            line,
            quotes.some((element) => element.querySelector(".highlight") !== null),
        );
        quote_sources.push(source);
    }
    return quote_sources;
}

// Opens or closes a quote when its line is clicked, except on the
// name or a link. Returns whether it did.
export function toggle_quote(target: Element): boolean {
    const line = target.closest(".quote-source");
    if (line === null || target.closest("a, .user-mention") !== null) {
        return false;
    }
    set_quote_open(line, !is_quote_open(line));
    line.dispatchEvent(new CustomEvent(QUOTE_TOGGLED_EVENT, {bubbles: true}));
    return true;
}

// Opens the quotes in a message's new content that were open in its
// old one, such as when a link's preview arrives.
export function keep_open_quotes(previous: Element, content: Element): void {
    function lines_by_link(element: Element): Map<string, Element> {
        return new Map(
            [...element.querySelectorAll(".quote-source")].map((line) => [
                line.querySelector(".quote-link")?.getAttribute("href") ?? "",
                line,
            ]),
        );
    }
    const new_lines = lines_by_link(content);
    for (const [href, line] of lines_by_link(previous)) {
        const new_line = new_lines.get(href);
        if (new_line !== undefined && is_quote_open(line)) {
            set_quote_open(new_line, true);
        }
    }
}

// Shows the closed quotes in the selection until the browser has
// copied it, as it leaves out what does not show.
export function show_selected_quotes_for_copy(selection: Selection): void {
    const quotes = [
        ...document.querySelectorAll(".quoted-message:not(.quoted-message-open)"),
    ].filter((quote) =>
        Array.from({length: selection.rangeCount}, (_, index) => selection.getRangeAt(index)).some(
            (range) => range.intersectsNode(quote),
        ),
    );
    for (const quote of quotes) {
        quote.classList.add("quoted-message-copied");
    }
    setTimeout(() => {
        for (const quote of quotes) {
            quote.classList.remove("quoted-message-copied");
        }
    }, 0);
}

// Shows the author's picture, or their initials, as UserPicture does,
// unless another picture is to show by the time it has loaded. It is a
// style of the line, which holds only the message's text.
export async function show_quote_picture(
    {line, author_id}: QuoteSource,
    author: {picture_url: string; name: string},
    is_current: () => boolean,
): Promise<void> {
    const {picture_url, name} = author;
    const kind = known_picture_kind(picture_url) ?? (await load_picture_kind(picture_url));
    if (!is_current()) {
        return;
    }
    const initials = name_initials(name).join("");
    if (kind === "generated" && initials !== "") {
        line.classList.add("quote-source-initials", initials_color_class(author_id));
        line.dataset["initials"] = initials;
        return;
    }
    line.classList.remove("quote-source-initials");
    line.style.setProperty("--quote-picture", `url(${JSON.stringify(picture_src(picture_url))})`);
}
