// The files in a message being written or edited, following zulip/zulip's
// web/src/upload.ts (Apache-2.0). Each is a chip in the text, from when it
// is added: the field has a token for it (file_tokens.ts), and the message
// a placeholder while the file uploads and then a Markdown link to it. A
// file that did not upload stays a chip, but is not in the message.

import type {JSX} from "@solidjs/web";
import {Show, createEffect, createMemo, createSignal, flush, onSettled} from "solid-js";

import {$t} from "../i18n.ts";
import {AttachmentIcon} from "../icons.tsx";
import {scaled_px, user_font_size_px} from "../layout/information_density.ts";
import {use_app} from "../state/app_context.ts";

import {insert_block} from "./compose_format.ts";
import {
    apply_selection,
    changed_range,
    exec_command,
    replace_in_textarea,
    textarea_selection,
} from "./compose_textarea.ts";
import type {UploadKind, UploadProblem} from "./compose_upload.ts";
import {
    dropped_files,
    failed_upload_problem,
    folder_problem,
    format_progress,
    replace_upload_links,
    upload_kind,
    upload_markdown,
    upload_placeholder,
    upload_problem,
} from "./compose_upload.ts";
import type {FileToken} from "./file_tokens.ts";
import {
    MAX_EDITED_LABEL_WIDTH,
    MAX_LABEL_WIDTH,
    breaks_token,
    expand_file_tokens,
    file_label,
    file_token,
    find_file_tokens,
    label_width_for_line,
    replace_file_tokens,
    text_padding,
    without_broken_tokens,
    without_file,
} from "./file_tokens.ts";

export type UploadStatus =
    // Not uploading, as its chip is not in the text. It starts once the
    // chip is there, also when the user undoes removing it.
    | {kind: "stopped"}
    // Progress goes from 0 to 1. Without a connection, it waits.
    | {kind: "uploading"; progress: number; is_waiting: boolean}
    | {kind: "failed"; problem: UploadProblem}
    | {kind: "done"; markdown: string};

export type MessageFile = {
    // What its chip calls it, unique in the message.
    label: string;
    filename: string;
    kind: UploadKind;
    // Undefined for a folder, and for a link that was in the text.
    file: File | undefined;
    status: UploadStatus;
    controller: AbortController | undefined;
};

const history_commands = new Map<string, "undo" | "redo">([
    ["historyUndo", "undo"],
    ["historyRedo", "redo"],
]);

// The field's text on the clipboard, after the id of its message.
const CLIPBOARD_TYPE = "application/x-zulip-message-text";

function new_message_id(): string {
    return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}:`;
}

// What a phone held upright has beside the lines of the field, and the
// field's font size. An edited message is in the feed, whose text is
// larger, and has the sender's picture beside it.
type FieldSize = {sides_px: number; font_size_px: number};

function field_size(is_new_message: boolean, scale: number): FieldSize {
    return is_new_message
        ? {sides_px: 54, font_size_px: 15 * scale}
        : {sides_px: 75 + 68 * scale, font_size_px: 16 * scale};
}

// How wide the lines of the field are, in px, also once a phone that lies
// on its side is turned: a file keeps its label for as long as it is in
// the text.
function line_width_px(textarea: HTMLTextAreaElement | undefined, sides_px: number): number {
    const upright_width =
        Math.min(window.innerWidth, window.screen.width, window.screen.height) - sides_px;
    // A hidden field has no width, nor has one that is still to open.
    if (textarea === undefined || textarea.clientWidth === 0) {
        return upright_width;
    }
    const padding = Number.parseFloat(getComputedStyle(textarea).paddingInline) * 2;
    return Math.min(textarea.clientWidth - padding, upright_width);
}

// What the field shows, for the chips drawn over it.
type FieldSnapshot = {text: string; files: ReadonlyMap<string, MessageFile>};

export type Uploads = {
    // The text for the field, whose message content this is.
    field_text: (content: string) => string;
    // The message's content, for the text that the field now has.
    read_field: (text: string) => string;
    // What the message has for a file, "" for one that did not upload.
    markdown_of: (label: string) => string;
    // Text with links to files as chips.
    with_chips: (text: string) => string;
    // Reactive.
    snapshot: () => FieldSnapshot;
    // Reactive: the files whose chips are in the text, in its order.
    files: () => MessageFile[];
    is_uploading: () => boolean;
    // Whether the field's input event is about what a chip says, rather
    // than an edit of the user.
    is_updating_chips: () => boolean;
    // Of all files that are uploading, from 0 to 1.
    progress: () => number;
    upload_files: (files: File[]) => void;
    // Files dropped into the message.
    upload_dropped: (transfer: DataTransfer) => void;
    try_again: (label: string) => void;
    // Puts other files in the place of one that did not upload.
    replace_file: (label: string, files: File[]) => void;
    remove: (token: FileToken) => void;
    // Errors that are not about a file, such as of starting a call.
    errors: () => {id: number; message: string}[];
    add_error: (message: string) => void;
    dismiss_error: (id: number) => void;
    // Replaces text in the message, such as a quote's placeholder,
    // wherever the user moved it, without moving the focus.
    replace: (text: string, replacement: string) => boolean;
    // Copies a part of the field's text, as Markdown for elsewhere, and
    // returns what to paste when it comes back to the same message.
    copy: (text: string, clipboard: Pick<DataTransfer, "setData">) => void;
    pasted_text: (clipboard: Pick<DataTransfer, "getData">) => string | undefined;
    // The content without what is still uploading, or undefined where
    // nothing is.
    finished_content: () => string | undefined;
    // Stops the uploads as the message leaves the field, as Zulip's
    // compose_upload_cancel. Returns finished_content.
    finish: () => string | undefined;
};

export function create_uploads(options: {
    get_textarea: () => HTMLTextAreaElement | undefined;
    content: () => string;
    // For changes while the field is disabled, which has no events then.
    set_content: (content: string) => void;
    // Called before a file goes into the text, so that the textarea
    // shows, as Zulip ends preview mode for an upload.
    before_upload?: () => void;
    // Whether it is a new message rather than one in the feed, which has the
    // font of messages.
    is_new_message: boolean;
    // Whether links to files that are in the text already are chips, too.
    // Those of a message that is edited stay Markdown, as in Zulip.
    has_chips_for_links: boolean;
}): Uploads {
    const {state, actions} = use_app();
    // Plain data, so that the code reads its own writes at once; the
    // signal tells the UI.
    let files = new Map<string, MessageFile>();
    let field = "";
    // While the browser takes back an edit, or takes that back.
    let history_command: "undo" | "redo" | undefined;
    let is_updating_chips = false;
    const [snapshot, set_snapshot] = createSignal<FieldSnapshot>({text: "", files});
    const [errors, set_errors] = createSignal<{id: number; message: string}[]>([]);
    let error_count = 0;
    // Tells this message's files from others with the same names.
    let message_id = new_message_id();

    function publish(): void {
        set_snapshot({text: field, files: new Map(files)});
    }

    // In em.
    function field_line_width(): number {
        const {sides_px, font_size_px} = field_size(
            options.is_new_message,
            scaled_px(user_font_size_px(state.settings_data)),
        );
        return line_width_px(options.get_textarea(), sides_px) / font_size_px;
    }

    // The file in the text, with room for what its chip says.
    function token_for(file: MessageFile): string {
        return file_token(file.label, {
            line_width: field_line_width(),
            extra_padding: chip_text_padding(file.status),
            has_narrow_spaces: !options.is_new_message,
        });
    }

    function add_file(filename: string, rest: Partial<MessageFile>): MessageFile {
        const label = file_label(
            filename,
            Math.min(
                options.is_new_message ? MAX_LABEL_WIDTH : MAX_EDITED_LABEL_WIDTH,
                label_width_for_line(field_line_width()),
            ),
            (taken) => files.has(taken),
        );
        const added: MessageFile = {
            label,
            filename,
            kind: upload_kind(filename),
            file: undefined,
            status: {kind: "stopped"},
            controller: undefined,
            ...rest,
        };
        files.set(label, added);
        return added;
    }

    function change_file(label: string, change: Partial<MessageFile>): void {
        const file = files.get(label);
        if (file !== undefined) {
            files.set(label, {...file, ...change});
            publish();
        }
    }

    // Changes a file's status in the field, too, whose tokens have room for
    // what the chips say.
    function set_status(label: string, status: UploadStatus): void {
        change_file(label, {status});
        const textarea = options.get_textarea();
        if (textarea !== undefined) {
            update_tokens(textarea);
        }
    }

    function update_tokens(textarea: HTMLTextAreaElement): void {
        const current = textarea_selection(textarea);
        const result = replace_file_tokens(current, (token) => {
            const file = files.get(token.label);
            return file === undefined
                ? current.text.slice(token.start, token.end)
                : token_for(file);
        });
        // The user goes on writing elsewhere in the text, with undo.
        const {scrollTop} = textarea;
        is_updating_chips = true;
        apply_selection(textarea, result, {focus: document.activeElement === textarea});
        is_updating_chips = false;
        textarea.scrollTop = scrollTop;
        if (textarea.disabled) {
            options.set_content(read_field(textarea.value));
        }
    }

    function markdown_of(label: string): string {
        const file = files.get(label);
        if (file === undefined) {
            return label;
        }
        const {status} = file;
        if (status.kind === "failed") {
            return "";
        }
        return status.kind === "done" ? status.markdown : upload_placeholder(label);
    }

    const read = (text: string): string => expand_file_tokens(text, markdown_of);

    // A file that is in the message no more keeps its name, for undo, so
    // that a link that comes back is the same file.
    function with_chips(text: string): string {
        const labels = new Set(find_file_tokens(field).map(({label}) => label));
        return replace_upload_links(text, ({markdown, filename}) => {
            const earlier = [...files.values()].find(
                ({label, status}) =>
                    status.kind === "done" && status.markdown === markdown && !labels.has(label),
            );
            const file = earlier ?? add_file(filename, {status: {kind: "done", markdown}});
            labels.add(file.label);
            return token_for(file);
        });
    }

    async function start_upload(label: string, file: File): Promise<void> {
        const controller = new AbortController();
        const is_current = (): boolean => files.get(label)?.controller === controller;
        change_file(label, {controller});
        set_status(label, {kind: "uploading", progress: 0, is_waiting: !navigator.onLine});
        let progress = 0;
        try {
            const result = await actions.upload_file(file, {
                signal: controller.signal,
                on_progress(new_progress) {
                    const status = files.get(label)?.status;
                    if (is_current() && status?.kind === "uploading") {
                        progress = new_progress;
                        change_file(label, {status: {...status, progress}});
                    }
                },
            });
            if (is_current()) {
                set_status(label, {
                    kind: "done",
                    markdown: upload_markdown(file.type, result, state.realm.zulip_feature_level),
                });
            }
        } catch (error) {
            if (is_current() && !controller.signal.aborted) {
                set_status(label, {
                    kind: "failed",
                    problem: failed_upload_problem(error, progress),
                });
            }
        }
    }

    function stop(file: MessageFile): void {
        file.controller?.abort();
        change_file(file.label, {status: {kind: "stopped"}, controller: undefined});
    }

    // A file uploads while its chip is in the text.
    function follow_text(): void {
        const labels = new Set(find_file_tokens(field).map(({label}) => label));
        for (const file of files.values()) {
            const is_in_text = labels.has(file.label);
            if (file.status.kind === "uploading" && !is_in_text) {
                stop(file);
            } else if (file.status.kind === "stopped" && is_in_text && file.file !== undefined) {
                void start_upload(file.label, file.file);
            }
        }
    }

    function read_field(text: string): string {
        const textarea = options.get_textarea();
        const is_file = (label: string): boolean => files.has(label);
        const repaired =
            history_command === undefined
                ? without_broken_tokens(field, text, {edit: changed_range(field, text), is_file})
                : undefined;
        if (history_command !== undefined && breaks_token(field, text, is_file)) {
            // Between the edit that damaged a token and the one that took
            // the rest of it, so go on to a text that the user has seen.
            const command = history_command;
            queueMicrotask(() => {
                exec_command(command);
            });
        }
        history_command = undefined;
        field = text;
        if (repaired !== undefined && textarea !== undefined) {
            // Reads the field again, in the event of this edit.
            apply_selection(textarea, repaired);
            return read(field);
        }
        follow_text();
        publish();
        return read(field);
    }

    function field_text(content: string): string {
        const current = options.get_textarea()?.value;
        if (current !== undefined && read(current) === content) {
            return current;
        }
        // Another message. An upload stops once the field has it.
        files = new Map([...files].filter(([, file]) => file.status.kind === "uploading"));
        message_id = new_message_id();
        return options.has_chips_for_links ? with_chips(content) : content;
    }

    createEffect(options.content, () => {
        field = options.get_textarea()?.value ?? "";
        follow_text();
        publish();
    });

    onSettled(() => {
        const on_connection_change = (): void => {
            for (const {label, status} of files.values()) {
                if (status.kind === "uploading") {
                    set_status(label, {...status, is_waiting: !navigator.onLine});
                }
            }
        };
        const on_beforeinput = ({target, inputType}: InputEvent): void => {
            if (target === options.get_textarea()) {
                history_command = history_commands.get(inputType);
            }
        };
        window.addEventListener("online", on_connection_change);
        window.addEventListener("offline", on_connection_change);
        document.addEventListener("beforeinput", on_beforeinput);
        return () => {
            window.removeEventListener("online", on_connection_change);
            window.removeEventListener("offline", on_connection_change);
            document.removeEventListener("beforeinput", on_beforeinput);
        };
    });

    function insert(added: MessageFile): void {
        const textarea = options.get_textarea();
        if (textarea !== undefined) {
            const current = textarea_selection(textarea);
            apply_selection(textarea, insert_block(current, token_for(added), 1));
        }
    }

    function add_upload(file: File): MessageFile {
        const problem = upload_problem(file, state.realm);
        return add_file(file.name, {
            file,
            status: problem === undefined ? {kind: "stopped"} : {kind: "failed", problem},
        });
    }

    function upload_files(new_files: File[]): void {
        if (new_files.length === 0) {
            return;
        }
        set_errors([]);
        options.before_upload?.();
        for (const file of new_files) {
            insert(add_upload(file));
        }
    }

    function finished_content(): string | undefined {
        const is_uploading = (label: string): boolean =>
            files.get(label)?.status.kind === "uploading";
        return [...files.keys()].some((label) => is_uploading(label))
            ? expand_file_tokens(field, (label) => (is_uploading(label) ? "" : markdown_of(label)))
            : undefined;
    }

    const files_in_text = createMemo((): MessageFile[] => {
        const {text, files: shown} = snapshot();
        const labels = new Set(find_file_tokens(text).map(({label}) => label));
        return [...labels].flatMap((label) => shown.get(label) ?? []);
    });
    const uploading = createMemo(() =>
        files_in_text().flatMap(({file, status}) =>
            status.kind === "uploading" ? {size: file?.size ?? 0, progress: status.progress} : [],
        ),
    );

    return {
        field_text,
        read_field,
        markdown_of,
        with_chips,
        snapshot,
        files: files_in_text,
        is_uploading: () => uploading().length > 0,
        is_updating_chips: () => is_updating_chips,
        progress() {
            // An empty file counts, too.
            const total = uploading().reduce((sum, {size}) => sum + size + 1, 0);
            const uploaded = uploading().reduce(
                (sum, {size, progress}) => sum + (size + 1) * progress,
                0,
            );
            return total === 0 ? 0 : uploaded / total;
        },
        upload_files,
        upload_dropped(transfer) {
            const {files: dropped, folders} = dropped_files(transfer);
            upload_files(dropped);
            if (folders.length > 0) {
                options.before_upload?.();
            }
            for (const name of folders) {
                insert(
                    add_file(name, {
                        kind: "folder",
                        status: {kind: "failed", problem: folder_problem()},
                    }),
                );
            }
        },
        try_again(label) {
            const file = files.get(label)?.file;
            if (file !== undefined) {
                void start_upload(label, file);
                options.get_textarea()?.focus();
            }
        },
        replace_file(label, new_files) {
            const textarea = options.get_textarea();
            if (textarea === undefined || new_files.length === 0) {
                return;
            }
            // A file with the same name takes its place, also for undo.
            const replaced = files.get(label);
            files.delete(label);
            const tokens = new_files.map((file) => token_for(add_upload(file))).join("\n");
            if (replaced !== undefined && !files.has(label)) {
                files.set(label, replaced);
            }
            const current = textarea_selection(textarea);
            apply_selection(
                textarea,
                replace_file_tokens(current, (token) =>
                    token.label === label ? tokens : current.text.slice(token.start, token.end),
                ),
            );
        },
        remove(token) {
            const textarea = options.get_textarea();
            if (textarea !== undefined) {
                apply_selection(textarea, without_file(textarea.value, token));
            }
        },
        errors,
        add_error(message) {
            error_count += 1;
            const id = error_count;
            set_errors((current) => [...current, {id, message}]);
        },
        dismiss_error(id) {
            set_errors((current) => current.filter((error) => error.id !== id));
            options.get_textarea()?.focus();
        },
        replace(text, replacement) {
            const textarea = options.get_textarea();
            if (textarea === undefined || !replace_in_textarea(textarea, text, replacement)) {
                return false;
            }
            // A quote can be taller than the box. Someone writing at the
            // end goes on seeing it, once the box has grown.
            if (
                textarea.selectionStart === textarea.value.length &&
                document.activeElement === textarea
            ) {
                flush();
                textarea.scrollTop = textarea.scrollHeight;
            }
            return true;
        },
        copy(text, clipboard) {
            // Elsewhere, a file that is not there yet is only a name.
            const markdown = expand_file_tokens(text, (label) =>
                files.get(label)?.status.kind === "done" ? markdown_of(label) : label,
            );
            clipboard.setData("text/plain", markdown);
            clipboard.setData(CLIPBOARD_TYPE, message_id + text);
        },
        pasted_text(clipboard) {
            const copied = clipboard.getData(CLIPBOARD_TYPE);
            return copied.startsWith(message_id) ? copied.slice(message_id.length) : undefined;
        },
        finished_content,
        finish() {
            const content = finished_content();
            for (const file of files.values()) {
                file.controller?.abort();
            }
            files = new Map();
            message_id = new_message_id();
            set_errors([]);
            publish();
            return content;
        },
    };
}

// What the chip says behind the file's name.
export function chip_text(status: UploadStatus | undefined): string {
    if (status?.kind !== "uploading") {
        return "";
    }
    return status.is_waiting
        ? $t({defaultMessage: "offline, waiting"})
        : format_progress(status.progress);
}

function chip_text_padding(status: UploadStatus): number {
    if (status.kind === "done" || status.kind === "failed") {
        return 0;
    }
    // The same room all the time, as each change of the text ends what the
    // user can undo.
    return text_padding(
        chip_text({
            kind: "uploading",
            progress: 1,
            is_waiting: status.kind === "uploading" ? status.is_waiting : !navigator.onLine,
        }),
    );
}

// The toolbar's button to choose files, where the organization allows
// uploads.
export function UploadFilesButton(props: {
    disabled: boolean;
    // For other ways to open its file chooser.
    input_ref: (input: HTMLInputElement) => void;
    on_files: (files: File[]) => void;
}): JSX.Element {
    const {state} = use_app();
    let file_input: HTMLInputElement | undefined;
    return (
        <Show when={state.realm.max_file_upload_size_mib > 0}>
            <button
                type="button"
                class="compose-toolbar-button compose-upload-files-button"
                aria-label={$t({defaultMessage: "Upload files"})}
                data-tooltip={$t({defaultMessage: "Upload files"})}
                disabled={props.disabled}
                onClick={() => {
                    file_input?.click();
                }}
            >
                <AttachmentIcon class="compose-toolbar-icon" />
            </button>
            <input
                ref={(element) => {
                    file_input = element;
                    props.input_ref(element);
                }}
                type="file"
                multiple
                hidden
                class="compose-file-input"
                onChange={(event) => {
                    const files = [...(event.currentTarget.files ?? [])];
                    // Choosing the same file again uploads it again.
                    event.currentTarget.value = "";
                    props.on_files(files);
                }}
            />
        </Show>
    );
}
