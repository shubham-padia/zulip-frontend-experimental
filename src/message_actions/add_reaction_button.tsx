// The button after a message's reactions that adds one, as Zulip's
// message_reactions.hbs offers. It shows with the message's
// controls, or always on a touch screen, and only once the message has
// reactions.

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
    const picker_open = (): boolean =>
        props.message_actions.reaction_picker()?.message_id === props.message.id;
    return (
        <button
            type="button"
            class="message-add-reaction"
            aria-label={$t({defaultMessage: "Add emoji reaction (:)"})}
            data-tooltip={$t({defaultMessage: "Add emoji reaction"})}
            data-tooltip-hotkey=":"
            aria-haspopup="dialog"
            aria-expanded={picker_open() ? "true" : "false"}
            onClick={(event) => {
                props.message_actions.toggle_reaction_picker(props.message.id, event.currentTarget);
            }}
        >
            <SmilePlusIcon class="message-add-reaction-icon" />
        </button>
    );
}
