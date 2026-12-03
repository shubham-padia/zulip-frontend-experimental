// How a typeahead shows a person, a user group or a wildcard
// mention, as Zulip's typeahead_helper.render_person_or_user_group.

import type {JSX} from "@solidjs/web";
import {Match, Show, Switch} from "solid-js";

import {EmojiGlyph} from "../emoji/emoji_glyph.tsx";
import {$t} from "../i18n.ts";
import {BotIcon, UserGroupIcon} from "../icons.tsx";
import {profile_field_types} from "../popovers/user_card_data.ts";
import {use_app} from "../state/app_context.ts";
import type {AppState, User} from "../state/types.ts";
import {get_status_emoji} from "../user_status/status_emoji.ts";

import type {GroupItem, PersonItem} from "./people_ranking.ts";
import {get_display_group_name} from "./people_ranking.ts";
import {broadcast_description} from "./person_suggestions.ts";
import {TypeaheadItem} from "./typeahead_list.tsx";

// As Zulip's people.small_avatar_url_for_person: without an avatar
// URL, the server's /avatar/{user_id} redirects to the avatar.
export function user_avatar_url(user: User): string {
    return user.avatar_url ?? `/avatar/${user.user_id}`;
}

// The user's value of the organization's first pronouns field, as
// the web app's render_person.
function user_pronouns(user: User, state: AppState): string | undefined {
    const field = state.custom_profile_fields.find(
        (field) => field.type === profile_field_types.pronouns,
    );
    const value = field === undefined ? undefined : user.profile_data[field.id]?.value;
    return value === "" ? undefined : value;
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
                        pronouns={user_pronouns(user(), state)}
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
