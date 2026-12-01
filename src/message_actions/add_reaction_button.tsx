// The button after a message's reactions that adds one, as Zulip's
// message_reactions.hbs offers. It shows with the message's
// controls, and only once the message has reactions.

import "./message_actions.css";

import type {JSX} from "@solidjs/web";

import {$t} from "../i18n.ts";
import {SmilePlusIcon} from "../icons.tsx";
import type {Message} from "../state/types.ts";

import type {MessageActions} from "./message_actions.ts";

export function AddReactionButton(props: {
    message: Message;
    message_actions: MessageActions;
}): JSX.Element {
    return (
        <button
            type="button"
            class="message-add-reaction"
            aria-label={$t({defaultMessage: "Add emoji reaction"})}
            title={$t({defaultMessage: "Add emoji reaction"})}
            aria-haspopup="dialog"
            onClick={(event) => {
                props.message_actions.toggle_reaction_picker(props.message.id, event.currentTarget);
            }}
        >
            <SmilePlusIcon class="message-add-reaction-icon" />
        </button>
    );
}
