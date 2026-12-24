// The header of code blocks: their language, and the copy and "View in
// playground" buttons, as in
// zulip/zulip's web/src/rendered_markdown.ts, realm_playground.ts
// and playground_links_popover.ts (Apache-2.0).

import {copy_text} from "../copy_text.ts";
import {$t} from "../i18n.ts";
import {toggle_popover} from "../popovers/popover_state.ts";
import type {Playground} from "../settings/api/playgrounds.ts";
import {expand_url_template} from "../url_template.ts";

import {check_icon, copy_icon, external_link_icon} from "./dom_icons.ts";

// How long the button shows that the code was copied.
const COPIED_DURATION_MS = 1500;

export function add_code_block_headers(content: DocumentFragment): void {
    for (const block of content.querySelectorAll("div.codehilite")) {
        const header = document.createElement("div");
        header.className = "code-block-header";
        header.dataset["language"] = block.getAttribute("data-code-language") ?? "";
        const button = document.createElement("button");
        button.type = "button";
        button.className = "icon-button copy-code-button";
        const label = $t({defaultMessage: "Copy code"});
        button.setAttribute("aria-label", label);
        button.dataset["tooltip"] = label;
        button.append(copy_icon(), check_icon());
        header.append(button);
        block.prepend(header);
        // Tells compose_paste.ts, where the code is pasted, that the
        // block names its language.
        block.classList.add("zulip-code-block");
    }
}

// Copies a code block when its copy button is clicked. Returns
// whether the target was a copy button.
export function copy_code_on_click(target: Element): boolean {
    const button = target.closest(".copy-code-button");
    if (!(button instanceof HTMLButtonElement)) {
        return false;
    }
    const code = button.closest(".codehilite")?.querySelector("code")?.textContent ?? "";
    void copy_code(button, code);
    return true;
}

async function copy_code(button: HTMLButtonElement, code: string): Promise<void> {
    try {
        await copy_text(code);
    } catch {
        return;
    }
    const label = $t({defaultMessage: "Copied!"});
    button.classList.add("copy-code-button-copied");
    button.dataset["tooltip"] = label;
    button.setAttribute("aria-label", label);
    setTimeout(() => {
        const default_label = $t({defaultMessage: "Copy code"});
        button.classList.remove("copy-code-button-copied");
        button.dataset["tooltip"] = default_label;
        button.setAttribute("aria-label", default_label);
    }, COPIED_DURATION_MS);
}

// The organization's code playgrounds by their Pygments language.
// The server marks each code block with its lexer's name, such as
// "JavaScript" for both `js` and `javascript`, or with the language
// as written when Pygments has no lexer for it, so the names match
// as they are.
export type PlaygroundsByLanguage = ReadonlyMap<string, readonly Playground[]>;

export function group_playgrounds_by_language(
    playgrounds: readonly Playground[],
): PlaygroundsByLanguage {
    const by_language = new Map<string, Playground[]>();
    for (const playground of playgrounds) {
        const language_playgrounds = by_language.get(playground.pygments_language);
        if (language_playgrounds === undefined) {
            by_language.set(playground.pygments_language, [playground]);
        } else {
            language_playgrounds.push(playground);
        }
    }
    return by_language;
}

function block_playgrounds(
    block: Element,
    playgrounds: PlaygroundsByLanguage,
): readonly Playground[] | undefined {
    const language = block.getAttribute("data-code-language");
    return language === null ? undefined : playgrounds.get(language);
}

// Gives each code block whose language has a playground a button to
// view the code there, before its copy button, and takes the button
// away from the others, so that the buttons follow the
// organization's playgrounds.
export function update_playground_buttons(
    content: ParentNode,
    playgrounds: PlaygroundsByLanguage,
): void {
    for (const block of content.querySelectorAll("div.codehilite")) {
        block.querySelector(".playground-link-button")?.remove();
        block.classList.remove("codehilite-with-playground");
        const language_playgrounds = block_playgrounds(block, playgrounds);
        if (language_playgrounds === undefined) {
            continue;
        }
        const button = document.createElement("button");
        button.type = "button";
        button.className = "icon-button playground-link-button";
        let label = $t({defaultMessage: "View in playground"});
        const [playground] = language_playgrounds;
        if (language_playgrounds.length === 1 && playground !== undefined) {
            label = $t(
                {defaultMessage: "View in {playground_name}"},
                {playground_name: playground.name},
            );
        } else {
            button.setAttribute("aria-haspopup", "menu");
            button.setAttribute("aria-expanded", "false");
        }
        button.setAttribute("aria-label", label);
        button.dataset["tooltip"] = label;
        button.append(external_link_icon());
        block.querySelector(".copy-code-button")?.before(button);
        block.classList.add("codehilite-with-playground");
    }
}

// Opens a code block's code in its playground when the block's
// playground button is clicked, or, when the language has several
// playgrounds, a menu of them. Returns whether the target was a
// playground button.
export function open_playground_on_click(
    target: Element,
    playgrounds: PlaygroundsByLanguage,
): boolean {
    const button = target.closest(".playground-link-button");
    if (!(button instanceof HTMLButtonElement)) {
        return false;
    }
    const block = button.closest(".codehilite");
    const language_playgrounds = block === null ? undefined : block_playgrounds(block, playgrounds);
    if (block === null || language_playgrounds === undefined) {
        return true;
    }
    const code = block.querySelector("code")?.textContent ?? "";
    const links = language_playgrounds.map((playground) => ({
        id: playground.id,
        name: playground.name,
        url: expand_url_template(playground.url_template, {code}),
    }));
    const [link] = links;
    if (links.length === 1 && link !== undefined) {
        window.open(link.url, "_blank", "noopener,noreferrer");
        return true;
    }
    toggle_popover({kind: "playground_links", links, anchor: button, placement: "bottom-end"});
    return true;
}
