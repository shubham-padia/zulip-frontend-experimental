// File uploads into the message edit form, as the compose box's and
// zulip/zulip's upload.ts (Apache-2.0) for the edit box: each file
// gets a placeholder in the message while it uploads, which becomes
// a Markdown link to the file.

import type {Accessor} from "solid-js";
import {createSignal, onCleanup, untrack} from "solid-js";

import {ApiError} from "../api/client.ts";
import {insert_block, insert_inline} from "../compose/compose_format.ts";
import {apply_selection, textarea_selection} from "../compose/compose_textarea.ts";
import {
    replace_text,
    upload_error,
    upload_markdown,
    upload_placeholder,
} from "../compose/compose_upload.ts";
import {$t} from "../i18n.ts";
import type {AppActions, AppState} from "../state/types.ts";

export type EditUpload = {
    id: number;
    filename: string;
    // From 0 to 1.
    progress: number;
    placeholder: string;
    controller: AbortController;
};

export type EditUploads = {
    uploads: Accessor<EditUpload[]>;
    errors: Accessor<{id: number; message: string}[]>;
    upload_files: (files: File[]) => void;
    cancel: (upload: EditUpload) => void;
    dismiss_error: (id: number) => void;
};

export function create_edit_uploads(options: {
    state: AppState;
    actions: AppActions;
    get_textarea: () => HTMLTextAreaElement | undefined;
    // Called before an upload inserts its placeholder, so that the
    // textarea shows, as Zulip ends preview mode for an upload.
    before_upload: () => void;
}): EditUploads {
    const {state, actions} = options;
    const [uploads, set_uploads] = createSignal<EditUpload[]>([]);
    const [errors, set_errors] = createSignal<{id: number; message: string}[]>([]);
    let upload_count = 0;

    function add_error(message: string): void {
        upload_count += 1;
        const error_id = upload_count;
        set_errors((current) => [...current, {id: error_id, message}]);
    }

    // Replaces an upload's placeholder in the message, wherever the
    // user moved it, without moving the focus.
    function replace_placeholder(placeholder: string, replacement: string): boolean {
        const textarea = options.get_textarea();
        if (textarea === undefined || !textarea.isConnected) {
            return false;
        }
        const result = replace_text(textarea_selection(textarea), placeholder, replacement);
        if (result === undefined) {
            return false;
        }
        apply_selection(textarea, result, {focus: false});
        return true;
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
            {id, filename: file.name, progress: 0, placeholder, controller},
        ]);
        try {
            const result = await actions.upload_file(file, {
                signal: controller.signal,
                on_progress(progress) {
                    set_uploads((current) =>
                        current.map((upload) =>
                            upload.id === id ? {...upload, progress} : upload,
                        ),
                    );
                },
            });
            const markdown = upload_markdown(file.type, result, state.realm.zulip_feature_level);
            const field = options.get_textarea();
            if (!replace_placeholder(placeholder, markdown) && field?.isConnected === true) {
                apply_selection(field, insert_inline(textarea_selection(field), markdown));
            }
        } catch (request_error) {
            if (!controller.signal.aborted) {
                replace_placeholder(placeholder, "");
                add_error(
                    request_error instanceof ApiError
                        ? request_error.message
                        : $t({defaultMessage: "An unknown error occurred."}),
                );
            }
        } finally {
            set_uploads((current) => current.filter((upload) => upload.id !== id));
        }
    }

    // As in the compose box, uploads end with the form.
    onCleanup(() => {
        for (const upload of untrack(uploads)) {
            upload.controller.abort();
        }
    });

    return {
        uploads,
        errors,
        upload_files(files) {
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
        },
        cancel(upload) {
            upload.controller.abort();
            replace_placeholder(upload.placeholder, "");
            options.get_textarea()?.focus();
        },
        dismiss_error(id) {
            set_errors((current) => current.filter((other) => other.id !== id));
        },
    };
}
