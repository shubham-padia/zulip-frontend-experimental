// Links to uploaded files that stand on a line of their own show as
// tiles with the file's type. Only their style changes, so that
// copying gives the same text.

import type {FileKind} from "../file_kind.ts";
import {file_extension, file_kind} from "../file_kind.ts";
import {$t} from "../i18n.ts";

// Files that have a preview or a player of their own.
const MEDIA_KINDS: ReadonlySet<FileKind> = new Set(["image", "video", "audio"]);

function starts_line(link: Element): boolean {
    let node = link.previousSibling;
    while (node?.nodeType === Node.TEXT_NODE && node.textContent?.trim() === "") {
        node = node.previousSibling;
    }
    return node === null || node.nodeName === "BR";
}

function ends_line(link: Element): boolean {
    let node = link.nextSibling;
    while (node?.nodeType === Node.TEXT_NODE && node.textContent?.trim() === "") {
        node = node.nextSibling;
    }
    return node === null || node.nodeName === "BR";
}

// Whether a link is all that its line has.
export function is_on_own_line(link: Element): boolean {
    return starts_line(link) && ends_line(link);
}

export function process_file_links(
    content: DocumentFragment,
    // The path of an uploaded file that a URL leads to, if it does.
    upload_path: (href: string) => string | undefined,
): void {
    for (const link of content.querySelectorAll<HTMLElement>("a[href]")) {
        const path = upload_path(link.getAttribute("href") ?? "");
        if (path === undefined || link.parentElement?.tagName !== "P" || !is_on_own_line(link)) {
            continue;
        }
        const extension = file_extension(path);
        const kind = file_kind(path);
        if (MEDIA_KINDS.has(kind) || link.querySelector("img, video") !== null) {
            continue;
        }
        link.classList.add("file-tile");
        link.dataset["fileType"] =
            extension === "" ? $t({defaultMessage: "File"}) : extension.toUpperCase();
        link.dataset["fileKind"] = kind;
    }
}
