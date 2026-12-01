// How a typeahead shows a person, a user group or a wildcard
// mention, as Zulip's typeahead_helper.render_person_or_user_group.

import type {JSX} from "@solidjs/web";
import {Match, Show, Switch} from "solid-js";

import type {EmojiDict} from "../emoji/emoji_data.ts";
import {zulip_emoji} from "../emoji/emoji_data.ts";
import {EmojiGlyph} from "../emoji/emoji_glyph.tsx";
import {$t} from "../i18n.ts";
import {BotIcon, UserGroupIcon} from "../icons.tsx";
import {use_app} from "../state/app_context.ts";
import type {AppState, User} from "../state/types.ts";

import type {GroupItem, PersonItem} from "./people_ranking.ts";
import {get_display_group_name} from "./people_ranking.ts";
import {broadcast_description} from "./person_suggestions.ts";
import {TypeaheadItem} from "./typeahead_list.tsx";

// As Zulip's people.small_avatar_url_for_person: without an avatar
// URL, the server's /avatar/{user_id} redirects to the avatar.
export function user_avatar_url(user: User): string {
    return user.avatar_url ?? `/avatar/${user.user_id}`;
}

// The emoji of a user's status, which the web app shows after the
// name.
export function get_status_emoji(
    state: Pick<AppState, "user_status_emoji" | "realm_emoji">,
    user_id: number,
): EmojiDict | undefined {
    const status = state.user_status_emoji[user_id];
    if (status === undefined) {
        return undefined;
    }
    switch (status.reaction_type) {
        case "unicode_emoji":
            return {
                is_realm_emoji: false,
                name: status.emoji_name,
                aliases: [status.emoji_name],
                emoji_code: status.emoji_code,
            };
        case "zulip_extra_emoji":
            return zulip_emoji;
        case "realm_emoji": {
            const emoji = state.realm_emoji[status.emoji_code];
            return emoji === undefined
                ? undefined
                : {
                      is_realm_emoji: true,
                      name: emoji.name,
                      aliases: [emoji.name],
                      emoji_code: emoji.id,
                      reaction_type: "realm_emoji",
                      url: emoji.source_url,
                      still_url: emoji.still_url,
                  };
        }
    }
    return undefined;
}

export function PersonTypeaheadItem(props: {
    item: PersonItem | GroupItem;
    // Whether the message is a direct message, for the hint of a
    // wildcard mention.
    is_dm: boolean;
}): JSX.Element {
    const {state} = use_app();
    return (
        <Switch>
            <Match when={props.item.type === "user" ? props.item.user : undefined}>
                {(user) => (
                    <TypeaheadItem
                        image={
                            <img
                                class="typeahead-item-image"
                                src={user_avatar_url(user())}
                                alt=""
                                loading="lazy"
                            />
                        }
                        primary={
                            <>
                                {user().full_name}
                                <Show
                                    when={
                                        user().is_guest &&
                                        state.realm.realm_enable_guest_user_indicator
                                    }
                                >
                                    {" "}
                                    <i class="typeahead-item-guest">
                                        {$t({defaultMessage: "(guest)"})}
                                    </i>
                                </Show>
                                <Show when={get_status_emoji(state, user().user_id)}>
                                    {(emoji) => (
                                        <EmojiGlyph
                                            emoji={emoji()}
                                            class="typeahead-item-status-emoji"
                                        />
                                    )}
                                </Show>
                                <Show when={user().is_bot}>
                                    <span
                                        class="typeahead-item-bot"
                                        role="img"
                                        aria-label={$t({defaultMessage: "Bot"})}
                                    >
                                        <BotIcon class="typeahead-item-bot-icon" />
                                    </span>
                                </Show>
                            </>
                        }
                        // The email the user can see, as the web app.
                        secondary={user().delivery_email ?? undefined}
                    />
                )}
            </Match>
            <Match when={props.item.type === "user_group" ? props.item.group : undefined}>
                {(group) => (
                    <TypeaheadItem
                        image={<UserGroupIcon class="typeahead-item-icon" />}
                        primary={get_display_group_name(group().name)}
                        secondary={group().description}
                    />
                )}
            </Match>
            <Match when={props.item.type === "broadcast" ? props.item : undefined}>
                {(broadcast) => (
                    <TypeaheadItem
                        image={<UserGroupIcon class="typeahead-item-icon" />}
                        primary={broadcast().name}
                        secondary={broadcast_description(broadcast(), props.is_dm)}
                    />
                )}
            </Match>
        </Switch>
    );
}
