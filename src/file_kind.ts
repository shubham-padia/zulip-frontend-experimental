// What kind of file one is, by the extension of its name.

export type FileKind =
    "image" | "video" | "audio" | "document" | "pdf" | "sheet" | "slides" | "archive" | "other";

const extensions_of_kinds: readonly [FileKind, string][] = [
    ["image", "png jpg jpeg jfif gif webp bmp tif tiff heic heif avif ico"],
    ["video", "mp4 webm mov"],
    ["audio", "mp3 wav ogg oga flac aac m4a"],
    ["document", "doc docx odt rtf txt md pages"],
    ["pdf", "pdf"],
    ["sheet", "csv tsv xls xlsx ods numbers"],
    ["slides", "ppt pptx odp key"],
    ["archive", "zip gz tar tgz rar 7z xz bz2"],
];

const kind_of_extension: ReadonlyMap<string, FileKind> = new Map(
    extensions_of_kinds.flatMap(([kind, extensions]) =>
        extensions.split(" ").map((extension) => [extension, kind]),
    ),
);

// In lower case, and "" for a name without one.
export function file_extension(name: string): string {
    return /\.([\da-z]{1,5})$/i.exec(name)?.[1]?.toLowerCase() ?? "";
}

export function file_kind(name: string): FileKind {
    return kind_of_extension.get(file_extension(name)) ?? "other";
}
