// File uploads into the message of the compose box or of the edit form,
// as zulip/zulip's web/src/upload.ts (Apache-2.0): each file gets a
// placeholder in the message while it uploads, which becomes a Markdown
// link to the file.

import type {JSX} from "@solidjs/web";
import {For, Show, createSignal, flush, untrack} from "solid-js";

import {error_text} from "../api/error_text.ts";
import {Button} from "../controls/button.tsx";
import {IconButton} from "../controls/icon_button.tsx";
import {ProgressRing} from "../controls/progress_ring.tsx";
import {$t, intl} from "../i18n.ts";
import {AttachmentIcon, CloseIcon} from "../icons.tsx";
import {use_app} from "../state/app_context.ts";

import {insert_block, insert_inline} from "./compose_format.ts";
import {apply_selection, replace_in_textarea, textarea_selection} from "./compose_textarea.ts";
import {
    contains_folder,
    folder_upload_error,
    replace_text,
    upload_error,
    upload_markdown,
    upload_placeholder,
} from "./compose_upload.ts";

// A file uploading into the message.
type Upload = {
    id: number;
    filename: string;
    // From 0 to 1.
    progress: number;
    placeholder: string;
    controller: AbortController;
    // Whether the file is in the message, while its check stays
    // for a moment.
    done: boolean;
};

// As the full progress bar of Zulip's upload.ts, a finished upload
// stays for a moment, so that the user sees it finish.
const UPLOAD_DONE_DELAY_MS = 1100;

export type Uploads = {
    is_uploading: () => boolean;
    upload_files: (files: File[]) => void;
    // Shows an error of its own, such as for a dropped folder.
    add_error: (message: string) => void;
    // Files dropped into the message. Folders are not uploaded.
    upload_dropped: (transfer: DataTransfer) => void;
    // Replaces text in the message, such as a placeholder, wherever the
    // user moved it, without moving the focus.
    replace: (text: string, replacement: string) => boolean;
    // As Zulip's compose_upload_cancel, when the box closes.
    abort: () => void;
    // The same for a form that is going away, which shows no uploads
    // any more.
    cancel_requests: () => void;
    // A message without the placeholders of the current uploads.
    without_placeholders: (message_content: string) => string;
    // The uploads with their progress, and the errors.
    view: () => JSX.Element;
};

export function create_uploads(options: {
    get_textarea: () => HTMLTextAreaElement | undefined;
    // Called before an upload inserts its placeholder, so that the
    // textarea shows, as Zulip ends preview mode for an upload.
    before_upload: () => void;
}): Uploads {
    const {state, actions} = use_app();
    const [uploads, set_uploads] = createSignal<Upload[]>([]);
    const [errors, set_errors] = createSignal<{id: number; message: string}[]>([]);
    let upload_count = 0;

    function add_error(message: string): void {
        upload_count += 1;
        const error_id = upload_count;
        set_errors((current) => [...current, {id: error_id, message}]);
    }

    function replace(text: string, replacement: string): boolean {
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
    }

    function change_upload(id: number, change: Partial<Upload>): void {
        set_uploads((current) =>
            current.map((upload) => (upload.id === id ? {...upload, ...change} : upload)),
        );
    }

    async function upload_file(file: File): Promise<void> {
        upload_count += 1;
        const id = upload_count;
        const placeholder = upload_placeholder(file.name);
        const textarea = options.get_textarea();
        if (textarea !== undefined) {
            apply_selection(textarea, insert_block(textarea_selection(textarea), placeholder, 1));
        }
        const controller = new AbortController();
        set_uploads((current) => [
            ...current,
            {id, filename: file.name, progress: 0, placeholder, controller, done: false},
        ]);
        try {
            const result = await actions.upload_file(file, {
                signal: controller.signal,
                on_progress(progress) {
                    change_upload(id, {progress});
                },
            });
            const markdown = upload_markdown(file.type, result, state.realm.zulip_feature_level);
            // As Zulip, insert the link where the placeholder went
            // missing.
            const field = options.get_textarea();
            if (!replace(placeholder, markdown) && field?.isConnected === true) {
                apply_selection(field, insert_inline(textarea_selection(field), markdown));
            }
            change_upload(id, {progress: 1, done: true});
            await new Promise((resolve) => {
                window.setTimeout(resolve, UPLOAD_DONE_DELAY_MS);
            });
        } catch (request_error) {
            if (!controller.signal.aborted) {
                replace(placeholder, "");
                add_error(
                    error_text(request_error, $t({defaultMessage: "An unknown error occurred."})),
                );
            }
        } finally {
            set_uploads((current) => current.filter((upload) => upload.id !== id));
        }
    }

    function upload_files(files: File[]): void {
        if (files.length === 0) {
            return;
        }
        // A new attempt supersedes the errors of earlier ones.
        set_errors([]);
        if (state.realm.max_file_upload_size_mib === 0) {
            add_error(upload_error(files[0]!, state.realm) ?? "");
            return;
        }
        options.before_upload();
        for (const file of files) {
            const error_message = upload_error(file, state.realm);
            if (error_message === undefined) {
                void upload_file(file);
            } else {
                add_error(error_message);
            }
        }
    }

    function cancel_requests(): void {
        for (const upload of untrack(uploads)) {
            upload.controller.abort();
        }
    }

    return {
        is_uploading: () => uploads().some((upload) => !upload.done),
        upload_files,
        add_error,
        upload_dropped(transfer) {
            if (contains_folder(transfer.items)) {
                set_errors([]);
                add_error(folder_upload_error());
                return;
            }
            upload_files([...transfer.files]);
        },
        replace,
        cancel_requests,
        abort() {
            cancel_requests();
            set_uploads([]);
            set_errors([]);
        },
        without_placeholders(message_content) {
            let text = message_content;
            for (const {placeholder} of uploads()) {
                text = replace_text({text, start: 0, end: 0}, placeholder, "")?.text ?? text;
            }
            return text;
        },
        view: () => (
            <Show when={uploads().length > 0 || errors().length > 0}>
                <ul class="compose-uploads">
                    <For each={uploads()}>
                        {(upload) => (
                            <UploadItem
                                upload={upload}
                                on_cancel={() => {
                                    upload.controller.abort();
                                    replace(upload.placeholder, "");
                                    options.get_textarea()?.focus();
                                }}
                            />
                        )}
                    </For>
                    <For each={errors()}>
                        {(error) => (
                            <UploadErrorItem
                                message={error.message}
                                on_dismiss={() => {
                                    set_errors((current) =>
                                        current.filter((other) => other.id !== error.id),
                                    );
                                    options.get_textarea()?.focus();
                                }}
                            />
                        )}
                    </For>
                </ul>
            </Show>
        ),
    };
}

function UploadItem(props: {upload: Upload; on_cancel: () => void}): JSX.Element {
    return (
        <li class="compose-upload">
            <ProgressRing
                label={props.upload.filename}
                progress={props.upload.progress}
                done={props.upload.done}
            />
            <span class="compose-upload-text">
                {$t({defaultMessage: "Uploading {filename}…"}, {filename: props.upload.filename})}
            </span>
            <Show when={!props.upload.done}>
                <span class="compose-upload-percent" aria-hidden="true">
                    {intl.formatNumber(props.upload.progress, {style: "percent"})}
                </span>
                <Button
                    variant="secondary"
                    size="small"
                    onClick={() => {
                        props.on_cancel();
                    }}
                >
                    {$t({defaultMessage: "Cancel"})}
                </Button>
            </Show>
        </li>
    );
}

function UploadErrorItem(props: {message: string; on_dismiss: () => void}): JSX.Element {
    return (
        <li class="compose-upload compose-upload-error" role="alert">
            <span class="compose-upload-text">{props.message}</span>
            <IconButton
                class="compose-upload-dismiss"
                label={$t({defaultMessage: "Dismiss"})}
                icon={CloseIcon}
                size="small"
                tone="inherit"
                onClick={() => {
                    props.on_dismiss();
                }}
            />
        </li>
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
