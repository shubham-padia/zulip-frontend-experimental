// The copy button of code blocks, as in zulip/zulip's
// web/src/rendered_markdown.ts (Apache-2.0).

import {$t} from "../i18n.ts";

import {check_icon, copy_icon} from "./dom_icons.ts";

// How long the button shows that the code was copied.
const COPIED_DURATION_MS = 1500;

export function add_copy_buttons(content: DocumentFragment): void {
    for (const block of content.querySelectorAll("div.codehilite")) {
        const button = document.createElement("button");
        button.type = "button";
        button.className = "copy-code-button";
        const label = $t({defaultMessage: "Copy code"});
        button.setAttribute("aria-label", label);
        button.title = label;
        button.append(copy_icon(), check_icon());
        block.prepend(button);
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
        await navigator.clipboard.writeText(code);
    } catch {
        return;
    }
    const label = $t({defaultMessage: "Copied!"});
    button.classList.add("copy-code-button-copied");
    button.title = label;
    button.setAttribute("aria-label", label);
    setTimeout(() => {
        const default_label = $t({defaultMessage: "Copy code"});
        button.classList.remove("copy-code-button-copied");
        button.title = default_label;
        button.setAttribute("aria-label", default_label);
    }, COPIED_DURATION_MS);
}
