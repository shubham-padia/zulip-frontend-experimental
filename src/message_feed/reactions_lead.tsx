// In the Reactions view, what others think of a message comes first:
// their emoji in the picture's place, and who they are in the
// sender's.

import type {JSX} from "@solidjs/web";
import {For, Show, createMemo} from "solid-js";

import {$t} from "../i18n.ts";
import {use_app} from "../state/app_context.ts";
import type {Message} from "../state/types.ts";

import {ReactionEmoji} from "./message_reactions.tsx";
import {group_reactions, reaction_title, reactors_parts} from "./reaction_groups.ts";

import "./reactions_lead.css";

// As many as fit in the picture's place.
const MAX_LEAD_EMOJI = 2;

export function ReactionsLeadEmoji(props: {message: Message}): JSX.Element {
    const {state} = use_app();
    const groups = createMemo(() =>
        group_reactions(props.message.reactions).slice(0, MAX_LEAD_EMOJI),
    );
    return (
        <span
            class="reactions-lead-emoji"
            role="group"
            aria-label={$t({defaultMessage: "Reactions"})}
        >
            <For each={groups()} keyed={(group) => group.key}>
                {(group) => (
                    <span
                        class="reactions-lead-emoji-item"
                        role="img"
                        aria-label={reaction_title(group(), state)}
                        data-tooltip={reaction_title(group(), state)}
                    >
                        <ReactionEmoji group={group()} />
                    </span>
                )}
            </For>
        </span>
    );
}

export function ReactionsLeadText(props: {message: Message}): JSX.Element {
    const {state} = use_app();
    const parts = createMemo(() => reactors_parts(props.message.reactions, state));
    return (
        <span dir="auto" class="reactions-lead-text">
            <For each={parts()}>
                {(part) => (
                    <Show when={part.is_name} fallback={part.text}>
                        <span class="reactions-lead-name">{part.text}</span>
                    </Show>
                )}
            </For>
        </span>
    );
}
