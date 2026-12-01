import type {JSX} from "@solidjs/web";
import {For, Match, Switch, createMemo} from "solid-js";

import {$t} from "../i18n.ts";
import {emoji_code_to_text} from "../rendered_markdown/emoji.ts";
import {use_app} from "../state/app_context.ts";
import type {Message} from "../state/types.ts";

import {
    group_reactions,
    reaction_title,
    reaction_vote_list,
    should_display_reactors,
} from "./reaction_groups.ts";
import type {ReactionGroup} from "./reaction_groups.ts";
import "./message_reactions.css";

const ZULIP_EMOJI_URL = "/static/generated/emoji/images/emoji/unicode/zulip.png";

function ReactionEmoji(props: {group: ReactionGroup}): JSX.Element {
    const unicode = createMemo(() =>
        props.group.reaction_type === "unicode_emoji"
            ? emoji_code_to_text(props.group.emoji_code)
            : undefined,
    );
    return (
        <Switch
            fallback={
                // Realm emoji need the organization's emoji list for
                // their image, which the client does not keep yet.
                <span class="message-reaction-emoji-name">:{props.group.emoji_name}:</span>
            }
        >
            <Match when={unicode()}>
                {(text) => (
                    <span class="message-reaction-emoji" aria-hidden="true">
                        {text()}
                    </span>
                )}
            </Match>
            <Match when={props.group.reaction_type === "zulip_extra_emoji"}>
                <img class="message-reaction-emoji-image" src={ZULIP_EMOJI_URL} alt="" />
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
                    return (
                        <button
                            type="button"
                            class={[
                                "message-reaction",
                                {
                                    "message-reaction-reacted": reacted(),
                                    "message-reaction-new": new_keys().has(group().key),
                                },
                            ]}
                            aria-pressed={reacted() ? "true" : "false"}
                            title={title()}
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
                        </button>
                    );
                }}
            </For>
        </div>
    );
}
