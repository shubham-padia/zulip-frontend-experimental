// The formatting toolbar of a message being edited, with the emoji
// picker it opens.

import type {JSX} from "@solidjs/web";
import type {Accessor} from "solid-js";

import {create_compose_emoji_picker} from "../compose/compose_emoji_picker.tsx";
import {insert_inline} from "../compose/compose_format.ts";
import type {ComposeRecipient} from "../compose/compose_recipient.ts";
import {apply_selection, textarea_selection} from "../compose/compose_textarea.ts";
import {ComposeToolbar} from "../compose/compose_toolbar.tsx";
import {UploadFilesButton} from "../compose/create_uploads.tsx";
import type {MessagePreview} from "../compose/message_preview.tsx";
import {PreviewButton} from "../compose/preview_button.tsx";
import type {TextareaTools} from "../compose/textarea_tools.ts";
import {use_app} from "../state/app_context.ts";

export function MessageEditToolbar(props: {
    message_id: number;
    is_mac: boolean;
    content: Accessor<string>;
    preview: MessagePreview;
    preview_button_ref: (element: HTMLButtonElement) => void;
    tools: TextareaTools;
    get_textarea: () => HTMLTextAreaElement | undefined;
    upload_files: (files: File[]) => void;
    on_error: (message: string) => void;
}): JSX.Element {
    const {state} = use_app();
    const emoji_picker = create_compose_emoji_picker();

    // The message's conversation, which names a call's room.
    function recipient(): ComposeRecipient {
        const current = state.messages[props.message_id];
        return current?.type === "stream"
            ? {kind: "channel", channel_id: current.stream_id, topic: current.topic}
            : {kind: "dm", user_ids: current?.recipient_ids ?? []};
    }

    return (
        <>
            <div class="message-edit-toolbar">
                <ComposeToolbar
                    preview_mode={props.preview.is_shown()}
                    is_mac={props.is_mac}
                    on_format={props.tools.format}
                    on_emoji={(anchor) => {
                        const field = props.get_textarea();
                        if (field === undefined) {
                            return;
                        }
                        emoji_picker.open({
                            anchor,
                            insert_emoji(emoji_name) {
                                apply_selection(
                                    field,
                                    insert_inline(textarea_selection(field), `:${emoji_name}:`),
                                );
                            },
                        });
                    }}
                    on_mention={() => {
                        props.tools.start_typeahead("@");
                    }}
                    add_options={{
                        content: props.content,
                        recipient,
                        tools: props.tools,
                        focus: () => props.get_textarea()?.focus(),
                        on_error: props.on_error,
                    }}
                    upload={
                        <UploadFilesButton
                            disabled={props.preview.is_shown()}
                            on_files={props.upload_files}
                        />
                    }
                    preview={
                        <PreviewButton
                            ref={props.preview_button_ref}
                            class="message-edit-preview-button"
                            preview={props.preview}
                        />
                    }
                />
            </div>
            {emoji_picker.view()}
        </>
    );
}
