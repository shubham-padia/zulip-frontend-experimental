import type {JSX} from "@solidjs/web";
import {For, Match, Switch, createMemo} from "solid-js";

import {zulip_emoji} from "../emoji/emoji_data.ts";
import {$t} from "../i18n.ts";
import {emoji_code_to_text} from "../rendered_markdown/emoji.ts";
import {use_app} from "../state/app_context.ts";
import type {Message} from "../state/types.ts";

import {create_hover_tooltip} from "./hover_tooltip.tsx";
import {
    group_reactions,
    reaction_title,
    reaction_vote_list,
    should_display_reactors,
} from "./reaction_groups.ts";
import type {ReactionGroup} from "./reaction_groups.ts";
import "./message_reactions.css";

// The emoji of a pill, as the web app's message_reaction.hbs: its
// name with the "text" emoji set, a custom emoji's image, which a
// deactivated custom emoji keeps, or else the Unicode emoji.
function ReactionEmoji(props: {group: ReactionGroup}): JSX.Element {
    const {state} = use_app();
    const as_text = (): boolean => state.user_settings.emojiset === "text";
    const image_url = (): string | undefined => {
        if (as_text()) {
            return undefined;
        }
        if (props.group.reaction_type === "zulip_extra_emoji") {
            return zulip_emoji.is_realm_emoji ? zulip_emoji.url : undefined;
        }
        return props.group.reaction_type === "realm_emoji"
            ? state.realm_emoji[props.group.emoji_code]?.source_url
            : undefined;
    };
    const unicode = (): string | undefined =>
        !as_text() && props.group.reaction_type === "unicode_emoji"
            ? emoji_code_to_text(props.group.emoji_code)
            : undefined;
    return (
        <Switch
            fallback={
                <span class="message-reaction-emoji-name" aria-hidden="true">
                    :{props.group.emoji_name}:
                </span>
            }
        >
            <Match when={image_url()}>
                {(url) => <img class="message-reaction-emoji-image" src={url()} alt="" />}
            </Match>
            <Match when={unicode()}>
                {(text) => (
                    <span class="message-reaction-emoji" aria-hidden="true">
                        {text()}
                    </span>
                )}
            </Match>
        </Switch>
    );
}

export function MessageReactions(props: {message: Message}): JSX.Element {
    const {state, actions} = use_app();
    const groups = createMemo(() => group_reactions(props.message.reactions));
    const display_reactors = createMemo(() => should_display_reactors(groups(), state));

    // Reactions added while the message is shown pop in; those it
    // had when it was first shown do not.
    let seen_keys: Set<string> | undefined;
    const new_keys = createMemo(() => {
        const keys = groups().map((group) => group.key);
        const previous = seen_keys;
        seen_keys = new Set(keys);
        return new Set(previous === undefined ? [] : keys.filter((key) => !previous.has(key)));
    });

    async function toggle(group: ReactionGroup): Promise<void> {
        try {
            await actions.toggle_reaction(props.message.id, {
                emoji_name: group.emoji_name,
                emoji_code: group.emoji_code,
                reaction_type: group.reaction_type,
            });
        } catch {
            // The server's reaction events are the source of truth,
            // so a failed toggle leaves nothing to undo.
        }
    }

    return (
        <div class="message-reactions" role="group" aria-label={$t({defaultMessage: "Reactions"})}>
            <For each={groups()} keyed={(group) => group.key}>
                {(group) => {
                    const reacted = createMemo(() =>
                        group().user_ids.includes(state.current_user_id),
                    );
                    const title = createMemo(() => reaction_title(group(), state));
                    const vote_list = createMemo(() =>
                        reaction_vote_list(group(), display_reactors(), state),
                    );
                    const tooltip = create_hover_tooltip();
                    return (
                        <button
                            {...tooltip.anchor_props}
                            type="button"
                            class={[
                                "message-reaction",
                                {
                                    "message-reaction-reacted": reacted(),
                                    "message-reaction-new": new_keys().has(group().key),
                                },
                            ]}
                            aria-pressed={reacted() ? "true" : "false"}
                            aria-label={title()}
                            onClick={() => {
                                void toggle(group());
                            }}
                        >
                            <ReactionEmoji group={group()} />
                            <span class="message-reaction-count">
                                {vote_list().map((vote, index, votes) => (
                                    <span class="message-reaction-vote">
                                        {vote}
                                        {index < votes.length - 1 ? ", " : ""}
                                    </span>
                                ))}
                            </span>
                            <tooltip.Tooltip>{title()}</tooltip.Tooltip>
                        </button>
                    );
                }}
            </For>
        </div>
    );
}
