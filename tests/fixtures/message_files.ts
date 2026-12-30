import {expand_file_tokens} from "../../src/compose/file_tokens.ts";

// The text of a message's field, with each chip as its name in ‹›.
export function field_with_files(container: ParentNode): string {
    const field = container.querySelector<HTMLTextAreaElement>(
        ".compose-textarea, .message-edit-textarea, .failed-message-textarea",
    );
    return expand_file_tokens(field?.value ?? "", (label) => `‹${label}›`);
}

function texts(container: ParentNode, selector: string): string[] {
    return Array.from(container.querySelectorAll(selector), (element) => element.textContent);
}

// Each chip's name, and what it says behind it.
export function chip_texts(container: ParentNode): string[] {
    return texts(container, ".compose-file-chip");
}

export function problem_texts(container: ParentNode): string[] {
    return texts(container, ".message-problem").map((text) =>
        text.replaceAll(/[\u{2068}\u{2069}]/gu, ""),
    );
}
