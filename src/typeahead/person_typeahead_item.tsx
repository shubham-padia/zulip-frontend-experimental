// How a typeahead shows a person, a user group or a wildcard
// mention, as Zulip's typeahead_helper.render_person_or_user_group.

import type {JSX} from "@solidjs/web";
import {Match, Show, Switch} from "solid-js";

import {profile_field_types} from "../custom_profile_fields.ts";
import {EmojiGlyph} from "../emoji/emoji_glyph.tsx";
import {$t} from "../i18n.ts";
import {BotIcon, UserGroupIcon} from "../icons.tsx";
import {use_app} from "../state/app_context.ts";
import type {AppState, User} from "../state/types.ts";
import {get_display_group_name} from "../state/user_groups.ts";
import {UserPicture} from "../user_picture/user_picture.tsx";
import {get_status_emoji} from "../user_status/status_emoji.ts";

import {MatchedText} from "./matched_text.tsx";
import type {GroupItem, PersonItem} from "./people_ranking.ts";
import {broadcast_description, person_secondary_text} from "./person_suggestions.ts";
import {TypeaheadItem} from "./typeahead_list.tsx";

// The user's value of the organization's first pronouns field, as
// the web app's render_person.
function user_pronouns(user: User, state: AppState): string | undefined {
    const field = state.custom_profile_fields.find(
        (field) => field.type === profile_field_types.pronouns,
    );
    const value = field === undefined ? undefined : user.profile_data[field.id]?.value;
    return value === "" ? undefined : value;
}

// What follows a person's name where the user picks people: whether
// they are a guest, and their status emoji.
export function PersonNameMarks(props: {user: User}): JSX.Element {
    const {state} = use_app();
    return (
        <>
            <Show when={props.user.is_guest && state.realm.realm_enable_guest_user_indicator}>
                {" "}
                <i>{$t({defaultMessage: "(guest)"})}</i>
            </Show>
            <Show when={get_status_emoji(state, props.user.user_id)}>
                {(emoji) => (
                    <EmojiGlyph emoji={emoji()} class="typeahead-item-status-emoji" still />
                )}
            </Show>
        </>
    );
}

export function PersonTypeaheadItem(props: {
    item: PersonItem | GroupItem;
    // Whether the message is a direct message, for the hint of a
    // wildcard mention.
    is_dm: boolean;
    // What was typed, where it can match a person's profile fields.
    query?: string | undefined;
}): JSX.Element {
    const {state} = use_app();
    return (
        <Switch>
            <Match when={props.item.type === "user" ? props.item.user : undefined}>
                {(user) => (
                    <TypeaheadItem
                        image={
                            <UserPicture
                                class="typeahead-item-image"
                                user_id={user().user_id}
                                loading="lazy"
                            />
                        }
                        primary={
                            <>
                                <MatchedText text={user().full_name} />
                                <PersonNameMarks user={user()} />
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
                        secondary={person_secondary_text(
                            user(),
                            props.query,
                            state.custom_profile_fields,
                        )}
                    />
                )}
            </Match>
            <Match when={props.item.type === "user_group" ? props.item.group : undefined}>
                {(group) => (
                    <TypeaheadItem
                        image={<UserGroupIcon class="typeahead-item-icon" />}
                        primary={<MatchedText text={get_display_group_name(group().name)} />}
                        secondary={group().description}
                    />
                )}
            </Match>
            <Match when={props.item.type === "broadcast" ? props.item : undefined}>
                {(broadcast) => (
                    <TypeaheadItem
                        image={<UserGroupIcon class="typeahead-item-icon" />}
                        primary={<MatchedText text={broadcast().name} />}
                        secondary={broadcast_description(broadcast(), props.is_dm)}
                    />
                )}
            </Match>
        </Switch>
    );
}
