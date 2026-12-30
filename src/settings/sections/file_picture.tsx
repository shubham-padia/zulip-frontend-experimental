// The picture before a file's name in a list: a small one of an image,
// or the sign and color of the file's kind.

import "../../file_kind.css";
import "./file_picture.css";

import type {JSX} from "@solidjs/web";
import {Show, createSignal} from "solid-js";

import type {FileKind} from "../../file_kind.ts";
import {file_kind} from "../../file_kind.ts";
import type {IconComponent} from "../../icons.tsx";
import {
    FileArchiveIcon,
    FileIcon,
    FileSpreadsheetIcon,
    FileTextIcon,
    FilmIcon,
    ImageIcon,
    MusicIcon,
} from "../../icons.tsx";
import {image_preview_settings} from "../../rendered_markdown/thumbnail.ts";
import {use_app} from "../../state/app_context.ts";

const icon_of_kind: Record<FileKind, IconComponent> = {
    image: ImageIcon,
    video: FilmIcon,
    audio: MusicIcon,
    document: FileTextIcon,
    pdf: FileTextIcon,
    sheet: FileSpreadsheetIcon,
    slides: FileTextIcon,
    archive: FileArchiveIcon,
    other: FileIcon,
};

export function FilePicture(props: {name: string; path_id: string}): JSX.Element {
    const {state} = use_app();
    const kind = (): FileKind => file_kind(props.name);
    // The path whose picture the server does not have, such as of an
    // image it can't read.
    const [missing_path_id, set_missing_path_id] = createSignal<string>();
    const thumbnail_url = (): string | undefined => {
        const format = image_preview_settings(state.settings_data).formats?.preferred;
        return kind() === "image" && format !== undefined && missing_path_id() !== props.path_id
            ? `/user_uploads/thumbnail/${props.path_id}/${format}`
            : undefined;
    };
    return (
        <span class="file-picture" data-file-kind={kind()} aria-hidden="true">
            <Show
                when={thumbnail_url()}
                fallback={icon_of_kind[kind()]({class: "file-picture-icon"})}
            >
                {(url) => (
                    <img
                        class="file-picture-image"
                        src={url()}
                        alt=""
                        loading="lazy"
                        onError={() => {
                            set_missing_path_id(props.path_id);
                        }}
                    />
                )}
            </Show>
        </span>
    );
}
