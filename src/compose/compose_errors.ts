// Why the message in the compose box can't be sent, and where the box
// shows it, as zulip/zulip's compose_validate.ts (Apache-2.0).

import {createMemo, createSignal, createUniqueId, flush} from "solid-js";

import {use_app} from "../state/app_context.ts";
import type {MessageRecipient} from "../state/types.ts";

import type {ComposeRecipient} from "./compose_recipient.ts";
import type {ComposeError, ComposeField} from "./compose_validate.ts";
import {
    check_dm_permissions_and_get_error_string,
    dm_recipient_error,
    topic_to_send,
    validate_compose,
} from "./compose_validate.ts";

export type ComposeErrors = {
    error: () => ComposeError | undefined;
    // The error of one of these fields.
    field_error: (...fields: ComposeField[]) => string | undefined;
    // The same, where no banner shows it.
    hint: (...fields: ComposeField[]) => string | undefined;
    // The id of the hint, to describe the field with.
    hint_id: (field: ComposeField) => string;
    // Without fields, whatever the error is about.
    clear: (...fields: ComposeField[]) => void;
    // Why the direct message can't be sent to these people.
    dm_error: () => string | undefined;
    // Whether the error is about who may send direct messages.
    is_dm_permission_error: () => boolean;
    recipient_error: () => string | undefined;
    send_disabled_reason: () => string | undefined;
    // Where the message goes, once the box passes Zulip's checks, or
    // undefined after showing what is wrong. With
    // wildcard_acknowledged, the user confirmed the warning about a
    // wildcard mention in a large channel.
    validated_recipient: (wildcard_acknowledged?: boolean) => MessageRecipient | undefined;
    is_shaking: () => boolean;
    stop_shaking: () => void;
};

export function create_compose_errors(options: {
    recipient: () => ComposeRecipient;
    topic: () => string;
    content: () => string;
    is_uploading: () => boolean;
    get_compose_element: () => HTMLElement | undefined;
    focus_field: (field: ComposeField) => void;
}): ComposeErrors {
    const {state} = use_app();
    const recipient_hint_id = createUniqueId();
    const content_hint_id = createUniqueId();
    const [error, set_error] = createSignal<ComposeError | undefined>(undefined);
    const [is_shaking, set_shaking] = createSignal(false);

    const field_error = (...fields: ComposeField[]): string | undefined => {
        const current = error();
        return current !== undefined && fields.includes(current.field)
            ? current.message
            : undefined;
    };
    const hint = (...fields: ComposeField[]): string | undefined =>
        error()?.banner === undefined ? field_error(...fields) : undefined;
    // As in the web app, invalid direct message recipients show their
    // error at once, not only on sending, and disable the message
    // field until they change.
    const dm_error = createMemo((): string | undefined => {
        const current = options.recipient();
        return current.kind === "dm" ? dm_recipient_error(current.user_ids, state) : undefined;
    });
    const dm_permission = (): string | undefined => {
        const current = options.recipient();
        return current.kind === "dm"
            ? check_dm_permissions_and_get_error_string(current.user_ids, state)
            : undefined;
    };
    const recipient_error = (): string | undefined => hint("channel", "dm", "topic") ?? dm_error();

    function shake(): void {
        // Restart the animation when the field is still shaking from
        // an earlier failed send.
        set_shaking(false);
        flush();
        options.get_compose_element()?.getBoundingClientRect();
        set_shaking(true);
    }

    function find_error(wildcard_acknowledged: boolean): ComposeError | undefined {
        const current = options.recipient();
        const channel_id = current.kind === "channel" ? current.channel_id : undefined;
        return validate_compose({
            kind: current.kind,
            channel_id,
            channel: channel_id === undefined ? undefined : state.channels[channel_id],
            unsubscribed_channel:
                channel_id === undefined ? undefined : state.unsubscribed_channels[channel_id],
            topic: options.topic(),
            user_ids: current.kind === "dm" ? current.user_ids : [],
            users: state.users,
            dm_permission_error: dm_permission(),
            content: options.content(),
            state,
            upload_in_progress: options.is_uploading(),
            mention_state: state,
            wildcard_acknowledged,
        });
    }

    return {
        error,
        field_error,
        hint,
        hint_id: (field) => (field === "content" ? content_hint_id : recipient_hint_id),
        clear(...fields) {
            if (fields.length === 0 || field_error(...fields) !== undefined) {
                set_error(undefined);
            }
        },
        dm_error,
        is_dm_permission_error: () => recipient_error() === dm_permission(),
        recipient_error,
        // Why Send looks disabled, which its tooltip says instead of
        // the key that sends, as the web app's
        // validate_and_update_send_button_status. A click still shows
        // the error.
        send_disabled_reason: createMemo((): string | undefined => {
            // The user can only confirm a wildcard mention once sending
            // has shown the warning about it.
            const wildcard_warning_shown = error()?.banner?.kind === "wildcard_warning";
            return find_error(!wildcard_warning_shown)?.message;
        }),
        validated_recipient(wildcard_acknowledged = false) {
            const invalid = find_error(wildcard_acknowledged);
            if (invalid !== undefined) {
                set_error(invalid);
                if (invalid.banner?.kind === "wildcard_warning") {
                    return undefined;
                }
                if (invalid.field !== "content") {
                    shake();
                }
                options.focus_field(invalid.field);
                return undefined;
            }
            const current = options.recipient();
            if (current.kind === "dm") {
                return {kind: "dm", user_ids: current.user_ids};
            }
            return current.channel_id === undefined
                ? undefined
                : {
                      kind: "channel",
                      channel_id: current.channel_id,
                      topic: topic_to_send(options.topic()),
                  };
        },
        is_shaking,
        stop_shaking() {
            set_shaking(false);
        },
    };
}
