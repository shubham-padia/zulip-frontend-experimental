// Uploading a file into a message textarea other than the compose
// box's, as zulip/zulip's upload.ts (Apache-2.0) does for the
// message edit form: a placeholder holds the file's place while it
// uploads, and becomes a Markdown link to the file.

import {createSignal, onCleanup} from "solid-js";

import {ApiError} from "../api/client.ts";
import {$t} from "../i18n.ts";
import {use_app} from "../state/app_context.ts";

import {insert_block, insert_inline} from "./compose_format.ts";
import {apply_selection, textarea_selection} from "./compose_textarea.ts";
import {replace_text, upload_error, upload_markdown, upload_placeholder} from "./compose_upload.ts";

export type TextareaUploads = {
    upload_file: (file: File) => void;
    // Whether a file is uploading, which the message must wait for.
    uploading: () => boolean;
};

export function create_textarea_uploads(options: {
    get_textarea: () => HTMLTextAreaElement | undefined;
    // Why an upload cannot start, or failed.
    on_error: (message: string) => void;
}): TextareaUploads {
    const {state, actions} = use_app();
    const [upload_count, set_upload_count] = createSignal(0);
    const controllers = new Set<AbortController>();
    onCleanup(() => {
        for (const controller of controllers) {
            controller.abort();
        }
    });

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
        const error_message = upload_error(file, state.realm);
        if (error_message !== undefined) {
            options.on_error(error_message);
            return;
        }
        const placeholder = upload_placeholder(file.name);
        const textarea = options.get_textarea();
        if (textarea !== undefined) {
            apply_selection(textarea, insert_block(textarea_selection(textarea), placeholder, 1));
        }
        const controller = new AbortController();
        controllers.add(controller);
        set_upload_count((count) => count + 1);
        try {
            const result = await actions.upload_file(file, {signal: controller.signal});
            const markdown = upload_markdown(file.type, result, state.realm.zulip_feature_level);
            // As Zulip, insert the link where the placeholder went
            // missing.
            const current = options.get_textarea();
            if (!replace_placeholder(placeholder, markdown) && current?.isConnected === true) {
                apply_selection(current, insert_inline(textarea_selection(current), markdown));
            }
        } catch (error) {
            if (!controller.signal.aborted) {
                replace_placeholder(placeholder, "");
                options.on_error(
                    error instanceof ApiError
                        ? error.message
                        : $t({defaultMessage: "An unknown error occurred."}),
                );
            }
        } finally {
            controllers.delete(controller);
            set_upload_count((count) => count - 1);
        }
    }

    return {
        upload_file(file) {
            void upload_file(file);
        },
        uploading: () => upload_count() > 0,
    };
}
