import type {JSX} from "@solidjs/web";
import {For, Show, createMemo, createSignal} from "solid-js";

import {image_emojiset, unicode_emoji_url} from "../emoji/emoji_images.ts";
import {$t} from "../i18n.ts";
import {use_app} from "../state/app_context.ts";
import type {Message} from "../state/types.ts";

import {group_reactions, reaction_title} from "./reaction_groups.ts";
import type {ReactionGroup} from "./reaction_groups.ts";
import "./message_reactions.css";

// As Zulip's message_reaction.hbs: the emoji's image in the user's
// emoji set, or its name with the "text" emoji set.
function ReactionEmoji(props: {group: ReactionGroup}): JSX.Element {
    const {state} = use_app();
    const [failed_url, set_failed_url] = createSignal<string>();
    const url = createMemo(() => {
        const emojiset = state.user_settings.emojiset;
        // Realm emoji need the organization's emoji list for their
        // image, which the reactions do not read yet.
        if (emojiset === "text" || props.group.reaction_type === "realm_emoji") {
            return undefined;
        }
        return unicode_emoji_url(props.group.emoji_code, image_emojiset(emojiset));
    });
    return (
        <Show
            when={url() === failed_url() ? undefined : url()}
            fallback={<span class="message-reaction-emoji-name">:{props.group.emoji_name}:</span>}
        >
            {(src) => (
                <img
                    class="message-reaction-emoji-image"
                    src={src()}
                    alt=""
                    onError={() => set_failed_url(src())}
                />
            )}
        </Show>
    );
}

export function MessageReactions(props: {message: Message}): JSX.Element {
    const {state, actions} = use_app();
    const groups = createMemo(() => group_reactions(props.message.reactions));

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
                    const title = createMemo(() =>
                        reaction_title(
                            group(),
                            state.current_user_id,
                            (user_id) => state.users[user_id]?.full_name,
                        ),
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
                            <span class="message-reaction-count">{group().user_ids.length}</span>
                        </button>
                    );
                }}
            </For>
        </div>
    );
}
