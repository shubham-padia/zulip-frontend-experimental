// What a key and a paste do in the field that a message is written or
// edited in, as zulip/zulip's composebox_typeahead.ts,
// compose_ui.handle_keydown and compose_paste.ts (Apache-2.0) do for
// both.

import type {AppState} from "../state/types.ts";

import type {FormatType} from "./compose_format.ts";
import {format_shortcut} from "./compose_format.ts";
import {handle_list_indent_key, handle_newline_key} from "./compose_lists.ts";
import {paste_context, paste_handler} from "./compose_paste.ts";
import {handle_page_key} from "./compose_textarea.ts";
import type {Uploads} from "./create_uploads.tsx";
import {should_enter_send} from "./enter_sends.ts";
import {handle_tab_to_submit} from "./tab_to_submit.ts";

type FieldEvent<E extends Event> = E & {currentTarget: HTMLTextAreaElement};

// For the keys that the field's suggestions did not take.
export function handle_message_field_key(
    event: FieldEvent<KeyboardEvent>,
    options: {
        is_mac: boolean;
        enter_sends: boolean;
        submit_button: HTMLButtonElement | undefined;
        format: (type: FormatType) => void;
        submit: () => void;
        // Whether a key is for the page instead, such as Page Down in
        // an empty message.
        leaves_field?: (key: string) => boolean;
    },
): void {
    const format_type = format_shortcut(event, options.is_mac);
    if (format_type !== undefined) {
        event.preventDefault();
        options.format(format_type);
        return;
    }
    if (
        handle_tab_to_submit(event, options.submit_button) ||
        handle_list_indent_key(event, options.is_mac) ||
        options.leaves_field?.(event.key) === true ||
        handle_page_key(event) ||
        event.key !== "Enter"
    ) {
        return;
    }
    if (should_enter_send(event, options.enter_sends)) {
        event.preventDefault();
        options.submit();
        return;
    }
    handle_newline_key(event);
}

export function handle_message_field_paste(
    event: FieldEvent<ClipboardEvent>,
    options: {
        state: AppState;
        // The banner about long pastes, which may keep the text for the
        // user to decide on.
        banner: {on_paste: (event: ClipboardEvent, textarea: HTMLTextAreaElement) => void};
        uploads: Uploads;
    },
): void {
    const textarea = event.currentTarget;
    options.banner.on_paste(event, textarea);
    if (event.defaultPrevented) {
        return;
    }
    paste_handler(event, textarea, paste_context(options.state));
    const files = event.clipboardData?.files;
    if (!textarea.readOnly && files !== undefined && files.length > 0) {
        event.preventDefault();
        options.uploads.upload_files([...files]);
    }
}
