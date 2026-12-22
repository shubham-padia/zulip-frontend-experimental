// Messages from muted users, as zulip/zulip's message_list_view.ts,
// message_hidden_dialog.hbs and revealed_message_hide_button.hbs
// (Apache-2.0): hidden behind a notice, until the user reveals one
// for as long as the feed is open.

import type {JSX} from "@solidjs/web";
import {createEffect, createSignal} from "solid-js";

import {$t} from "../i18n.ts";
import {EyeIcon, EyeOffIcon, UserIcon} from "../icons.tsx";
import type {AppState} from "../state/types.ts";
import "./muted_messages.css";

export type RevealedMessages = {
    is_revealed: (message_id: number) => boolean;
    reveal: (message_id: number) => void;
    hide: (message_id: number) => void;
};

// Each feed keeps the messages the user revealed. As in Zulip, a
// change to the muted users hides them all again.
export function create_revealed_messages(
    state: Pick<AppState, "muted_user_ids">,
): RevealedMessages {
    const [revealed, set_revealed] = createSignal<ReadonlySet<number>>(new Set());
    createEffect(
        () => Object.keys(state.muted_user_ids).join(","),
        () => {
            set_revealed(new Set<number>());
        },
    );
    return {
        is_revealed: (message_id) => revealed().has(message_id),
        reveal(message_id) {
            set_revealed(new Set([...revealed(), message_id]));
        },
        hide(message_id) {
            set_revealed(new Set([...revealed()].filter((id) => id !== message_id)));
        },
    };
}

// As people.get_muted_user_avatar_url: a generic picture in place of
// the muted sender's.
export function MutedSenderAvatar(props: {
    class: string;
    // Where the picture stands alone, its label and tooltip.
    label?: string;
    on_click?: (event: MouseEvent & {currentTarget: HTMLElement}) => void;
}): JSX.Element {
    return (
        <span
            class={[props.class, "muted-sender-avatar"]}
            role={props.label === undefined ? undefined : "img"}
            aria-label={props.label}
            data-tooltip={props.label}
            aria-hidden={props.label === undefined ? "true" : undefined}
            onClick={(event) => props.on_click?.(event)}
        >
            <UserIcon class="muted-sender-avatar-icon" />
        </span>
    );
}

export function HiddenMessageNotice(props: {on_reveal: () => void}): JSX.Element {
    return (
        <p class="muted-message-notice-container">
            <span class="muted-message-notice">
                {$t({defaultMessage: "Message from a muted user."})}
            </span>
            <button
                type="button"
                class="muted-message-button reveal-hidden-message"
                aria-label={$t({defaultMessage: "Reveal message from muted user"})}
                onClick={() => {
                    props.on_reveal();
                }}
            >
                <EyeIcon class="muted-message-button-icon" />
                {$t({defaultMessage: "Reveal"})}
            </button>
        </p>
    );
}

export function RehideMessageButton(props: {on_hide: () => void}): JSX.Element {
    return (
        <button
            type="button"
            class="muted-message-button rehide-muted-user-message"
            aria-label={$t({defaultMessage: "Hide message from muted user"})}
            onClick={() => {
                props.on_hide();
            }}
        >
            <EyeOffIcon class="muted-message-button-icon" />
            {$t({defaultMessage: "Hide"})}
        </button>
    );
}
