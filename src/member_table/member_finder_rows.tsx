// A row of the list that finds and adds members: a picture, the name,
// which opens a card, a second line, and the row's buttons.

import type {JSX} from "@solidjs/web";
import {For, Match, Show, Switch} from "solid-js";

import {ChannelTile} from "../channels/channel_tile.tsx";
import {KeyboardKey} from "../controls/keyboard_key.tsx";
import {PersonLabel} from "../controls/person_label.tsx";
import {GroupTile} from "../groups/group_tile.tsx";
import {$t} from "../i18n.ts";
import {count_people, people_count_text} from "../people.ts";
import {CardButton} from "../popovers/card_button.tsx";
import type {CardTarget} from "../popovers/popover_state.ts";
import {UserEmail} from "../settings/controls/user_email.tsx";
import type {GroupPillSuggestion} from "../settings/group_pills.ts";
import {loaded_subscriber_ids} from "../settings/group_pills.ts";
import {use_app} from "../state/app_context.ts";
import type {AppState, ChannelInfo} from "../state/types.ts";
import {get_recursive_group_members} from "../state/user_groups.ts";
import {MatchedText} from "../typeahead/matched_text.tsx";
import {UserPicture} from "../user_picture/user_picture.tsx";

import type {Member} from "./members.ts";
import {member_name} from "./members.ts";

// A member, or a channel whose subscribers can be added.
export type FinderEntry = Member | {type: "channel"; id: number; channel: ChannelInfo};

export function finder_entry(item: GroupPillSuggestion): FinderEntry {
    if (item.type === "user") {
        return {type: "user", id: item.user.user_id, user: item.user};
    }
    return item.type === "user_group"
        ? {type: "group", id: item.group.id, group: item.group}
        : {type: "channel", id: item.channel.stream_id, channel: item.channel};
}

export function finder_entry_name(entry: FinderEntry): string {
    return entry.type === "channel" ? `#${entry.channel.name}` : member_name(entry);
}

function entry_card(entry: FinderEntry): CardTarget {
    if (entry.type === "user") {
        return {kind: "user_card", user_id: entry.id};
    }
    return entry.type === "group"
        ? {kind: "user_group", group_id: entry.id}
        : {kind: "channel_card", channel_id: entry.id};
}

// Everyone whom a group or channel stands for, as far as known.
export function finder_entry_user_ids(
    entry: FinderEntry,
    state: Pick<AppState, "user_groups" | "channel_subscribers">,
): number[] {
    if (entry.type === "group") {
        return [...get_recursive_group_members(entry.group, state)];
    }
    return entry.type === "channel" ? loaded_subscriber_ids(entry.id, state) : [entry.id];
}

// How many people a group or channel stands for, if known. A group is
// counted without its bots, as where it has a permission.
function entry_count_text(
    entry: FinderEntry,
    state: Pick<AppState, "user_groups" | "channel_subscribers" | "users">,
): string | undefined {
    if (entry.type === "group") {
        const user_ids = finder_entry_user_ids(entry, state);
        return user_ids.length === 0
            ? $t({defaultMessage: "No members"})
            : people_count_text(count_people(user_ids, state));
    }
    if (entry.type === "channel" && state.channel_subscribers[entry.id]?.status === "loaded") {
        return $t(
            {
                defaultMessage:
                    "{count, plural, =0 {No subscribers} =1 {1 subscriber} other {# subscribers}}",
            },
            {count: finder_entry_user_ids(entry, state).length},
        );
    }
    return undefined;
}

function EntryPicture(props: {entry: FinderEntry}): JSX.Element {
    return (
        <Switch
            fallback={
                <UserPicture
                    class="member-finder-picture"
                    user_id={props.entry.id}
                    loading="lazy"
                />
            }
        >
            <Match when={props.entry.type === "group"}>
                <GroupTile class="member-finder-picture" />
            </Match>
            <Match when={props.entry.type === "channel" && props.entry}>
                {(entry) => <ChannelTile class="member-finder-picture" channel={entry().channel} />}
            </Match>
        </Switch>
    );
}

export function FinderRow(props: {
    entry: FinderEntry;
    // Instead of the usual second line.
    details?: readonly string[] | undefined;
    is_manager?: boolean;
    is_removed?: boolean;
    // Whether Enter in the field adds it.
    is_chosen?: boolean;
    name_id?: string;
    children?: JSX.Element;
}): JSX.Element {
    const {state} = use_app();
    const user = (): (typeof state.users)[number] | undefined =>
        props.entry.type === "user" ? props.entry.user : undefined;
    const is_deactivated = (): boolean => user()?.is_active === false;
    const details = (): readonly string[] | undefined => {
        if (props.is_removed === true) {
            return [$t({defaultMessage: "Removed"})];
        }
        if (is_deactivated()) {
            return [$t({defaultMessage: "Deactivated"})];
        }
        return props.details;
    };
    return (
        <li
            class={[
                "member-finder-row",
                {
                    "member-finder-row-removed": props.is_removed === true,
                    "member-finder-row-chosen": props.is_chosen === true,
                },
            ]}
            data-user-id={props.entry.type === "user" ? props.entry.id : undefined}
            data-group-id={props.entry.type === "group" ? props.entry.id : undefined}
        >
            <CardButton card={entry_card(props.entry)} class="member-finder-person">
                <EntryPicture entry={props.entry} />
                <span class="member-finder-text">
                    <span class="member-finder-name-line">
                        <span
                            id={props.name_id}
                            dir="auto"
                            class={[
                                "member-finder-name",
                                {"deactivated-person-name": is_deactivated()},
                            ]}
                        >
                            <MatchedText text={finder_entry_name(props.entry)} />
                        </span>
                        <Show
                            when={
                                props.entry.type === "user" &&
                                props.entry.id === state.current_user_id
                            }
                        >
                            <span class="member-finder-you">{$t({defaultMessage: "(you)"})}</span>
                        </Show>
                        <Show when={user()}>{(person) => <PersonLabel person={person()} />}</Show>
                    </span>
                    <Show
                        when={details()}
                        fallback={
                            <span class="member-finder-details">
                                <Show
                                    when={props.entry.type === "user"}
                                    fallback={entry_count_text(props.entry, state)}
                                >
                                    <Show when={user()}>
                                        {(person) => (
                                            <UserEmail delivery_email={person().delivery_email} />
                                        )}
                                    </Show>
                                </Show>
                            </span>
                        }
                    >
                        {(lines) => (
                            <For each={lines()}>
                                {(line) => <span class="member-finder-details">{line}</span>}
                            </For>
                        )}
                    </Show>
                </span>
            </CardButton>
            <Show when={props.is_manager === true && props.is_removed !== true}>
                <span class="member-finder-manager">{$t({defaultMessage: "Can manage"})}</span>
            </Show>
            <Show when={props.is_chosen === true}>
                <span class="member-finder-enter" aria-hidden="true">
                    <KeyboardKey>{$t({defaultMessage: "Enter"})}</KeyboardKey>
                </span>
            </Show>
            {props.children}
        </li>
    );
}
