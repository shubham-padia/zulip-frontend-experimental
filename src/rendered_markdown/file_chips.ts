// Links to uploaded files on a line without other text show as chips,
// side by side, with an icon for the file's kind. The text and its line
// breaks stay, so that copying gives the same.

import type {FileKind} from "../file_kind.ts";
import {file_kind} from "../file_kind.ts";

import {
    download_icon,
    file_archive_icon,
    file_icon,
    file_slides_icon,
    file_spreadsheet_icon,
    file_text_icon,
} from "./dom_icons.ts";

// Images, videos and recordings have a preview or a player of their
// own.
const icon_of_kind: Partial<Record<FileKind, () => SVGSVGElement>> = {
    pdf: file_text_icon,
    document: file_text_icon,
    sheet: file_spreadsheet_icon,
    slides: file_slides_icon,
    archive: file_archive_icon,
    other: file_icon,
};

// What comes before or after the link, but for spaces, which do not
// show there.
function neighbor(link: Node, side: "previousSibling" | "nextSibling"): Node | null {
    let node = link[side];
    while (node?.nodeType === Node.TEXT_NODE && node.textContent?.trim() === "") {
        node = node[side];
    }
    return node;
}

function is_line_end(node: Node | null): boolean {
    return node === null || node.nodeName === "BR";
}

// Whether a link is all that its line has, but for those that may stand
// beside it.
export function is_on_own_line(
    link: Element,
    may_stand_beside: (node: Node) => boolean = () => false,
): boolean {
    return (["previousSibling", "nextSibling"] as const).every((side) => {
        let node = neighbor(link, side);
        while (node !== null && may_stand_beside(node)) {
            node = neighbor(node, side);
        }
        return is_line_end(node);
    });
}

function make_chip(link: HTMLElement, icon: () => SVGSVGElement): void {
    link.classList.add("file-chip");
    link.dir = "auto";
    link.prepend(icon());
    link.append(download_icon());
}

// Chips share a line where they fit. The break between two of them
// goes into a box without a size, where it breaks no line but is still
// copied.
function join_lines(chip: Element): void {
    const line_break = neighbor(chip, "nextSibling");
    if (!(line_break instanceof HTMLBRElement)) {
        return;
    }
    const next = neighbor(line_break, "nextSibling");
    if (next instanceof Element && next.classList.contains("file-chip")) {
        const box = document.createElement("span");
        box.className = "file-chip-break";
        chip.after(box);
        while (box.nextSibling !== next) {
            box.append(box.nextSibling!);
        }
    }
}

export function process_file_links(
    content: DocumentFragment,
    // The path of an uploaded file that a URL leads to, if it does.
    upload_path: (href: string) => string | undefined,
): void {
    const chips: HTMLElement[] = [];
    const path_of = (node: Node): string | undefined =>
        node instanceof HTMLAnchorElement
            ? upload_path(node.getAttribute("href") ?? "")
            : undefined;
    for (const link of content.querySelectorAll<HTMLElement>("a[href]")) {
        const path = path_of(link);
        if (
            path === undefined ||
            link.parentElement?.tagName !== "P" ||
            !is_on_own_line(link, (node) => path_of(node) !== undefined)
        ) {
            continue;
        }
        const icon = icon_of_kind[file_kind(path)];
        if (icon === undefined || link.querySelector("img, video") !== null) {
            continue;
        }
        make_chip(link, icon);
        chips.push(link);
    }
    for (const chip of chips) {
        join_lines(chip);
    }
}
