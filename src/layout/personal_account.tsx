// What the personal menu and a phone's You tab show of the current
// user, and do with their account.

import "./personal_account.css";

import type {JSX} from "@solidjs/web";
import {Show, createMemo} from "solid-js";

import {PresenceDot} from "../controls/presence_dot.tsx";
import {report_failure} from "../hotkeys/report_failure.ts";
import {$t} from "../i18n.ts";
import {narrow_to_hash} from "../narrow_url.ts";
import {user_last_seen_time_status} from "../popovers/user_card_data.ts";
import {use_app} from "../state/app_context.ts";
import {make_narrow_url_context} from "../state/narrow_url_context.ts";
import {presence_status} from "../state/presence.ts";
import {UserPicture} from "../user_picture/user_picture.tsx";
import {cleared_status} from "../user_status/user_status_data.ts";
import {UserStatusEmoji} from "../user_status/user_status_emoji.tsx";

// The user's avatar, with a presence dot.
export function PersonalAvatar(props: {
    class: string;
    // Whether the dot's tooltip says what it means.
    explains_presence?: boolean;
}): JSX.Element {
    const {state} = use_app();
    const status = createMemo(() => presence_status(state, state.current_user_id));
    return (
        <span class={["personal-avatar presence-holder", props.class]}>
            <UserPicture class="personal-avatar-image" user_id={state.current_user_id} />
            <PresenceDot
                status={status()}
                tooltip={
                    props.explains_presence === true
                        ? user_last_seen_time_status(state, state.current_user_id, new Date())
                        : undefined
                }
            />
        </span>
    );
}

// The user's status: its emoji and text.
export function PersonalStatus(): JSX.Element {
    const {state} = use_app();
    return (
        <span class="personal-status">
            <UserStatusEmoji user_id={state.current_user_id} />
            <Show
                when={state.user_status_texts[state.current_user_id]}
                fallback={
                    <i class="personal-status-placeholder">
                        {$t({defaultMessage: "No status text"})}
                    </i>
                }
            >
                {(text) => <span class="personal-status-text">{text()}</span>}
            </Show>
        </span>
    );
}

export function use_personal_account(): {
    has_status: () => boolean;
    clear_status: () => Promise<void>;
    invisible: () => boolean;
    toggle_invisible: () => Promise<void>;
    // The hashes of the user's direct messages with themself, and of
    // all messages they sent.
    own_messages_hash: () => string;
    sent_messages_hash: () => string;
} {
    const {state, actions} = use_app();
    const url_context = make_narrow_url_context(state);
    const invisible = (): boolean => !state.user_settings.presence_enabled;
    return {
        has_status: () =>
            state.user_status_texts[state.current_user_id] !== undefined ||
            state.user_status_emoji[state.current_user_id] !== undefined,
        async clear_status() {
            await report_failure(state, actions.update_user_status(cleared_status));
        },
        invisible,
        async toggle_invisible() {
            await report_failure(state, actions.change_settings({presence_enabled: invisible()}));
        },
        own_messages_hash: () =>
            narrow_to_hash({kind: "dm", user_ids: [state.current_user_id]}, url_context),
        sent_messages_hash: () =>
            narrow_to_hash(
                {
                    kind: "filter",
                    terms: [{operator: "sender", operand: state.current_user_id, negated: false}],
                },
                url_context,
            ),
    };
}
