// An input for people, user groups and channels: a pill for each, and
// suggestions for more, as the web app's add_subscribers_pill.ts,
// add_group_members_pill.ts and group_setting_pill.ts. A group's pill
// tells how many users it has.

import type {JSX} from "@solidjs/web";
import {Show, createMemo, onSettled} from "solid-js";

import {ChannelTile} from "../channels/channel_tile.tsx";
import {$t} from "../i18n.ts";
import {UserGroupIcon} from "../icons.tsx";
import type {GroupPill, GroupPillSuggestion} from "../settings/group_pills.ts";
import {group_pill_card, pill_of_suggestion} from "../settings/group_pills.ts";
import {group_member_count} from "../settings/realm_settings_data.ts";
import {use_app} from "../state/app_context.ts";
import {get_channel_info} from "../state/channel_info.ts";
import type {AppState} from "../state/types.ts";
import {get_display_group_name} from "../state/user_groups.ts";
import {ChannelTypeaheadItem} from "../typeahead/channel_typeahead_item.tsx";
import {PersonTypeaheadItem} from "../typeahead/person_typeahead_item.tsx";

import type {Pill} from "./pill_input.tsx";
import {PillInput} from "./pill_input.tsx";
import {UserPillImage, UserPillMarks} from "./pill_list.tsx";
import {items_from_text} from "./pill_text.ts";

function display_pill(member: GroupPill, state: AppState, allow_expand: boolean): Pill {
    const card = group_pill_card(member);
    if (member.type === "user") {
        const {user_id} = member;
        const user = state.users[user_id];
        return {
            key: `user:${user_id}`,
            name: user?.full_name ?? $t({defaultMessage: "Unknown user"}),
            is_person: user !== undefined,
            deactivated: user?.is_active === false,
            data: {"data-user-id": String(user_id)},
            card,
            image: () => <UserPillImage user_id={user_id} />,
            marks: () => <UserPillMarks user_id={user_id} />,
        };
    }
    if (member.type === "channel") {
        const {channel_id} = member;
        const channel = get_channel_info(state, channel_id);
        const name = channel?.name ?? $t({defaultMessage: "Unknown channel"});
        return {
            key: `channel:${channel_id}`,
            name,
            // Pasted, it names the channel rather than a person.
            text: `#${name}`,
            data: {"data-channel-id": String(channel_id)},
            card,
            image: () => (
                <Show when={get_channel_info(state, channel_id)}>
                    {(shown) => <ChannelTile class="pill-channel-tile" channel={shown()} />}
                </Show>
            ),
        };
    }
    const {group_id} = member;
    const group = state.user_groups[group_id];
    return {
        key: `group:${group_id}`,
        name:
            group === undefined
                ? $t({defaultMessage: "Unknown group"})
                : get_display_group_name(group.name),
        ...(group !== undefined && {count: group_member_count(group, state)}),
        data: {"data-group-id": String(group_id)},
        card,
        image: () => <UserGroupIcon class="pill-icon" />,
        expandable:
            allow_expand &&
            group !== undefined &&
            group.members.length + group.direct_subgroup_ids.length > 0,
    };
}

export function MemberPillInput(props: {
    pills: readonly GroupPill[];
    on_change: (pills: GroupPill[]) => void;
    // What the typeahead offers for a query, given the pills.
    suggest: (query: string) => GroupPillSuggestion[];
    // Lets a group be replaced by its members, to add those rather
    // than the group.
    on_expand?: ((group_id: number) => void) | undefined;
    // Whether the input has text that is not a pill yet, which keeps
    // the form from being submitted.
    on_text_change?: ((has_text: boolean) => void) | undefined;
    // What Enter does once something is chosen.
    on_submit?: (() => void) | undefined;
    // For screen readers.
    label: string;
    placeholder: string;
    disabled?: boolean | undefined;
    id?: string | undefined;
    placement?: "above" | "below" | undefined;
    class?: string | undefined;
}): JSX.Element {
    const {state} = use_app();
    const pills = createMemo(() =>
        props.pills.map((member) => display_pill(member, state, props.on_expand !== undefined)),
    );

    onSettled(() => () => {
        props.on_text_change?.(false);
    });

    return (
        <PillInput
            pills={pills()}
            on_remove={(index) => {
                props.on_change(props.pills.filter((_pill, other) => other !== index));
            }}
            on_expand={(index) => {
                const member = props.pills[index];
                if (member?.type === "user_group") {
                    props.on_expand?.(member.group_id);
                }
            }}
            get_suggestions={(query) => props.suggest(query)}
            create_pills_from_text={(text) => {
                const {items, rest} = items_from_text(
                    text,
                    props.suggest,
                    (user_id) => state.users[user_id]?.full_name,
                );
                if (items.length > 0) {
                    props.on_change([
                        ...props.pills,
                        ...items.map((item) => pill_of_suggestion(item)),
                    ]);
                }
                return rest;
            }}
            on_choose={(item) => {
                props.on_change([...props.pills, pill_of_suggestion(item)]);
            }}
            on_text_change={(text) => {
                props.on_text_change?.(text.trim() !== "");
            }}
            on_submit={props.on_submit}
            render_suggestion={(item) =>
                item.type === "channel" ? (
                    <ChannelTypeaheadItem channel={item.channel} />
                ) : (
                    <PersonTypeaheadItem item={item} is_dm={false} />
                )
            }
            suggestions_label={$t({defaultMessage: "Users and groups"})}
            placeholder={props.placeholder}
            label={props.label}
            input_label={props.label}
            disabled={props.disabled}
            id={props.id}
            placement={props.placement}
            class={props.class}
        />
    );
}
