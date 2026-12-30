// What is drawn over the field of a message, which can only show plain
// text itself: its files as chips, and a mark on what does not fit in the
// message. The layer has the same text in the same place, but unseen.

import type {JSX} from "@solidjs/web";
import {dynamic} from "@solidjs/web";
import {
    For,
    Match,
    Show,
    Switch,
    createEffect,
    createMemo,
    createSignal,
    onSettled,
} from "solid-js";

import {ProgressRing} from "../controls/progress_ring.tsx";
import {$t} from "../i18n.ts";
import {
    CircleAlertIcon,
    ClockIcon,
    CloseIcon,
    FileTextIcon,
    FolderIcon,
    ImageIcon,
    VideoCallIcon,
} from "../icons.tsx";

import {text_direction} from "./compose_textarea.ts";
import type {MessageFile, Uploads} from "./create_uploads.tsx";
import {chip_text} from "./create_uploads.tsx";
import {handle_file_tokens} from "./file_token_keys.ts";
import type {FileToken} from "./file_tokens.ts";
import "./message_layer.css";
import type {MessagePiece} from "./message_pieces.ts";
import {message_pieces, overflow_start} from "./message_pieces.ts";

const file_icons = {
    image: ImageIcon,
    video: VideoCallIcon,
    folder: FolderIcon,
    file: FileTextIcon,
} as const;

export function MessageLayer(props: {
    uploads: Uploads;
    get_textarea: () => HTMLTextAreaElement | undefined;
    hidden: boolean;
    max_message_length: number;
    is_over_limit: boolean;
    // The file whose problem the user looks at, where files can have one.
    picked?: string | undefined;
    on_pick?: (label: string) => void;
}): JSX.Element {
    let layer: HTMLDivElement | undefined;
    const [selection, set_selection] = createSignal({start: 0, end: 0});
    const text = (): string => props.uploads.snapshot().text;
    const pieces = createMemo((): MessagePiece[] => {
        const over_from = props.is_over_limit
            ? overflow_start(text(), props.max_message_length, props.uploads.markdown_of)
            : undefined;
        const all = message_pieces(text(), over_from);
        return all.some(({token, is_over}) => token !== undefined || is_over) ? all : [];
    });

    function follow_scroll(): void {
        const textarea = props.get_textarea();
        if (layer !== undefined && textarea !== undefined) {
            layer.scrollTop = textarea.scrollTop;
        }
    }

    onSettled(() => {
        const textarea = props.get_textarea();
        if (textarea === undefined) {
            return undefined;
        }
        const stop = handle_file_tokens(textarea, {
            copy: props.uploads.copy,
            pasted_text: props.uploads.pasted_text,
            on_selection: set_selection,
        });
        textarea.addEventListener("scroll", follow_scroll);
        return () => {
            stop();
            textarea.removeEventListener("scroll", follow_scroll);
        };
    });
    // The field may have scrolled to a new line already.
    createEffect(pieces, follow_scroll);

    return (
        <Show when={pieces().length > 0 && !props.hidden}>
            <div
                ref={(element) => {
                    layer = element;
                }}
                class="message-layer"
                onScroll={() => {
                    // With the pointer on a chip.
                    const textarea = props.get_textarea();
                    if (layer !== undefined && textarea !== undefined) {
                        textarea.scrollTop = layer.scrollTop;
                    }
                }}
                dir={text_direction(text())}
            >
                <For each={pieces()} keyed={false}>
                    {(piece) => (
                        <Show
                            when={piece().token}
                            fallback={
                                <span
                                    class={{"message-layer-over": piece().is_over}}
                                    aria-hidden="true"
                                >
                                    {piece().text}
                                </span>
                            }
                        >
                            {(token) => (
                                <span class="message-layer-file">
                                    <span aria-hidden="true">{piece().text}</span>
                                    <FileChip
                                        file={props.uploads.snapshot().files.get(token().label)}
                                        token={token()}
                                        is_selected={
                                            selection().start <= token().start &&
                                            selection().end >= token().end
                                        }
                                        is_picked={props.picked === token().label}
                                        on_pick={props.on_pick}
                                        on_remove={props.uploads.remove}
                                    />
                                </span>
                            )}
                        </Show>
                    )}
                </For>
                {/* A line break at the end of the text starts a line only
                    before something else. */}
                {"\u{200B}"}
            </div>
        </Show>
    );
}

function FileChip(props: {
    file: MessageFile | undefined;
    token: FileToken;
    is_selected: boolean;
    is_picked: boolean;
    on_pick: ((label: string) => void) | undefined;
    on_remove: (token: FileToken) => void;
}): JSX.Element {
    const status = (): MessageFile["status"] | undefined => props.file?.status;
    const progress = (): number => {
        const current = status();
        return current?.kind === "uploading" ? current.progress : 0;
    };
    const is_waiting = (): boolean => {
        const current = status();
        return current?.kind === "uploading" && current.is_waiting;
    };
    const has_failed = (): boolean => status()?.kind === "failed";
    const FileIcon = dynamic(() => file_icons[props.file?.kind ?? "file"]);
    return (
        <span
            class={[
                "compose-file-chip",
                {
                    "compose-file-chip-failed": has_failed(),
                    "compose-file-chip-picked": has_failed() && props.is_picked,
                    "compose-file-chip-selected": props.is_selected,
                },
            ]}
            data-tooltip={
                props.file !== undefined && props.file.filename !== props.token.label
                    ? props.file.filename
                    : undefined
            }
            onMouseDown={(event) => {
                // The focus stays in the text.
                event.preventDefault();
            }}
            onClick={() => {
                if (has_failed()) {
                    props.on_pick?.(props.token.label);
                }
            }}
        >
            <Switch fallback={<FileIcon class="compose-file-chip-icon" />}>
                <Match when={has_failed()}>
                    <CircleAlertIcon class="compose-file-chip-icon" />
                </Match>
                <Match when={is_waiting()}>
                    <ClockIcon class="compose-file-chip-icon" />
                </Match>
                <Match when={status()?.kind === "uploading"}>
                    <ProgressRing label={props.token.label} progress={progress()} done={false} />
                </Match>
            </Switch>
            <bdi class="compose-file-chip-name" aria-hidden="true">
                {props.token.label}
            </bdi>
            <Show when={props.token.has_text_room && chip_text(status())}>
                {(text) => (
                    <span class="compose-file-chip-text" aria-hidden="true">
                        {text()}
                    </span>
                )}
            </Show>
            <button
                type="button"
                class="compose-file-chip-remove"
                aria-label={$t(
                    {defaultMessage: "Remove {filename}"},
                    {filename: props.token.label},
                )}
                onClick={(event) => {
                    event.stopPropagation();
                    props.on_remove(props.token);
                }}
            >
                <CloseIcon class="compose-file-chip-remove-icon" />
            </button>
        </span>
    );
}
