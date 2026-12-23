// Links to uploaded files that stand on a line of their own show as
// tiles with the file's type. Only their style changes, so that
// copying gives the same text.

import {$t} from "../i18n.ts";

// Files that have a preview or a player of their own.
const MEDIA_EXTENSIONS = new Set(
    "png jpg jpeg jfif gif webp bmp tif tiff heic heif avif ico mp4 webm mov mp3 wav ogg oga flac aac m4a".split(
        " ",
    ),
);

const KIND_OF_EXTENSION: ReadonlyMap<string, string> = new Map(
    Object.entries({
        document: "doc docx odt rtf txt md pages",
        pdf: "pdf",
        sheet: "csv tsv xls xlsx ods numbers",
        slides: "ppt pptx odp key",
        archive: "zip gz tar tgz rar 7z xz bz2",
    }).flatMap(([kind, extensions]) =>
        extensions.split(" ").map((extension): [string, string] => [extension, kind]),
    ),
);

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

export function process_file_links(
    content: DocumentFragment,
    // The path of an uploaded file that a URL leads to, if it does.
    upload_path: (href: string) => string | undefined,
): void {
    for (const link of content.querySelectorAll<HTMLElement>("a[href]")) {
        const path = upload_path(link.getAttribute("href") ?? "");
        if (
            path === undefined ||
            link.parentElement?.tagName !== "P" ||
            !starts_line(link) ||
            !ends_line(link)
        ) {
            continue;
        }
        const extension = /\.([\da-z]{1,5})$/i.exec(path)?.[1]?.toLowerCase() ?? "";
        if (MEDIA_EXTENSIONS.has(extension) || link.querySelector("img, video") !== null) {
            continue;
        }
        link.classList.add("file-tile");
        link.dataset["fileType"] =
            extension === "" ? $t({defaultMessage: "File"}) : extension.toUpperCase();
        link.dataset["fileKind"] = KIND_OF_EXTENSION.get(extension) ?? "other";
    }
}
