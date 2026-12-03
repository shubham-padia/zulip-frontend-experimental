import type {JSX} from "@solidjs/web";
import {For, Match, Switch, createEffect, createMemo, createSignal} from "solid-js";

import {image_emojiset, unicode_emoji_url} from "../emoji/emoji_images.ts";
import {$t} from "../i18n.ts";
import {use_message_actions} from "../message_actions/message_actions.ts";
import {emoji_code_to_text} from "../rendered_markdown/emoji.ts";
import {use_app} from "../state/app_context.ts";
import {is_in_archived_channel} from "../state/message_permissions.ts";
import type {Message} from "../state/types.ts";
import {FEED_HOVER_DELAY_MS, create_tooltip} from "../tooltips/tooltip.tsx";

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
// deactivated custom emoji keeps, or else the emoji's image in the
// user's emoji set, as Zulip's sprite sheets. An image that fails to
// load falls back to the name.
function ReactionEmoji(props: {group: ReactionGroup}): JSX.Element {
    const {state} = use_app();
    const [failed_url, set_failed_url] = createSignal<string>();
    const as_text = (): boolean => state.user_settings.emojiset === "text";
    const image_url = createMemo((): string | undefined => {
        if (as_text()) {
            return undefined;
        }
        if (props.group.reaction_type === "realm_emoji") {
            return state.realm_emoji[props.group.emoji_code]?.source_url;
        }
        return unicode_emoji_url(
            props.group.emoji_code,
            image_emojiset(state.user_settings.emojiset),
        );
    });
    const failed = (): boolean => image_url() !== undefined && image_url() === failed_url();
    const unicode = (): string | undefined =>
        !as_text() && !failed() && props.group.reaction_type === "unicode_emoji"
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
            <Match when={failed() ? undefined : image_url()}>
                {(url) => (
                    <img
                        class="message-reaction-emoji-image"
                        src={url()}
                        alt=""
                        onError={() => set_failed_url(url())}
                    />
                )}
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

    const message_actions = use_message_actions();
    // As Zulip's message_reaction.hbs, the reactions of a message in
    // an archived channel can no longer change.
    const disabled = (): boolean => is_in_archived_channel(state, props.message);

    // As the web app's click handler, a click closes the emoji
    // picker. In the feed, a failed toggle tells the user, and the
    // reaction goes back to what the server has.
    function toggle(group: ReactionGroup): void {
        const reaction = {
            emoji_name: group.emoji_name,
            emoji_code: group.emoji_code,
            reaction_type: group.reaction_type,
        };
        if (message_actions === undefined) {
            void (async () => {
                try {
                    await actions.toggle_reaction(props.message.id, reaction);
                } catch {
                    // Nowhere to tell the user; the change was undone.
                }
            })();
            return;
        }
        message_actions.close_reaction_picker();
        message_actions.toggle_reaction(props.message.id, reaction);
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
                    const tooltip = create_tooltip({
                        placement: "bottom",
                        delay_ms: FEED_HOVER_DELAY_MS,
                    });
                    // A pill the user toggles while it stays bumps,
                    // as Frosted's.
                    const [bumping, set_bumping] = createSignal(false);
                    createEffect(reacted, (is_reacted, was_reacted) => {
                        if (was_reacted !== undefined && is_reacted !== was_reacted) {
                            set_bumping(true);
                        }
                    });
                    return (
                        <button
                            {...tooltip.anchor_props}
                            type="button"
                            class={[
                                "message-reaction",
                                {
                                    "message-reaction-reacted": reacted(),
                                    "message-reaction-new": new_keys().has(group().key),
                                    "message-reaction-bump": bumping(),
                                },
                            ]}
                            aria-pressed={reacted() ? "true" : "false"}
                            aria-label={title()}
                            disabled={disabled()}
                            onClick={() => {
                                toggle(group());
                            }}
                            onAnimationEnd={() => {
                                set_bumping(false);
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
                            <tooltip.Tooltip>{() => title()}</tooltip.Tooltip>
                        </button>
                    );
                }}
            </For>
        </div>
    );
}
