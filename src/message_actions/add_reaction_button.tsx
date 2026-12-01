// The button after a message's reactions that adds one, as Zulip's
// message_reactions.hbs offers. It shows with the message's
// controls, and only once the message has reactions.

import "./message_actions.css";

import type {JSX} from "@solidjs/web";
import {Show} from "solid-js";

import {$t} from "../i18n.ts";
import {SmilePlusIcon} from "../icons.tsx";
import type {Message} from "../state/types.ts";
import {FEED_HOVER_DELAY_MS, create_tooltip} from "../tooltips/tooltip.tsx";

import type {MessageActions} from "./message_actions.ts";

export function AddReactionButton(props: {
    message: Message;
    message_actions: MessageActions;
}): JSX.Element {
    const tooltip = create_tooltip({placement: "bottom", delay_ms: FEED_HOVER_DELAY_MS});
    const picker_open = (): boolean =>
        props.message_actions.reaction_picker()?.message_id === props.message.id;
    return (
        <button
            {...tooltip.anchor_props}
            type="button"
            class="message-add-reaction"
            aria-label={$t({defaultMessage: "Add emoji reaction (:)"})}
            aria-haspopup="dialog"
            aria-expanded={picker_open() ? "true" : "false"}
            onClick={(event) => {
                props.message_actions.toggle_reaction_picker(props.message.id, event.currentTarget);
            }}
        >
            <SmilePlusIcon class="message-add-reaction-icon" />
            {/* As the web app, no tooltip while the picker is open. */}
            <Show when={!picker_open()}>
                <tooltip.Tooltip>
                    {() => (
                        <>
                            {$t({defaultMessage: "Add emoji reaction"})}
                            <kbd class="tooltip-hotkey">:</kbd>
                        </>
                    )}
                </tooltip.Tooltip>
            </Show>
        </button>
    );
}
