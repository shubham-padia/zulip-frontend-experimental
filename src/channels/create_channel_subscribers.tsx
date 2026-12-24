// The subscribers of a new channel, as zulip/zulip's
// stream_create_subscribers.ts (Apache-2.0): an input of users, groups
// and channels to add, with the creator to start with. Where a pill
// stands for several users, the list of who will be subscribed is under
// it. Removing a user from the list crosses them out, whichever pills
// stand for them, until they are added back.

import type {JSX} from "@solidjs/web";
import {Show, createEffect, createMemo, createSignal, createUniqueId} from "solid-js";

import {$t} from "../i18n.ts";
import {MemberTable} from "../member_table/member_table.tsx";
import {MemberPillInput} from "../pills/member_pill_input.tsx";
import type {GroupPill} from "../settings/group_pills.ts";
import {
    channel_ids_of_pills,
    load_subscribers_of_channels,
    subscriber_suggestions,
    user_ids_of_pills,
} from "../settings/group_pills.ts";
import {SettingsFilterInput} from "../settings/settings_controls.tsx";
import {use_app} from "../state/app_context.ts";
import type {AppState} from "../state/types.ts";

export type ChosenSubscribers = {
    pills: GroupPill[];
    // Users whom the pills stand for, but who are left out.
    removed_ids: number[];
};

export function chosen_subscriber_ids(
    {pills, removed_ids}: ChosenSubscribers,
    state: Pick<AppState, "users" | "user_groups" | "channels" | "channel_subscribers">,
): number[] {
    return user_ids_of_pills(pills, state).active.filter(
        (user_id) => !removed_ids.includes(user_id),
    );
}

// Whether a pill is a group or a channel.
function stands_for_several(pills: readonly GroupPill[]): boolean {
    return pills.some((pill) => pill.type !== "user");
}

export function CreateChannelSubscribers(props: {
    chosen: ChosenSubscribers;
    on_change: (chosen: ChosenSubscribers) => void;
    // Whether the input has text that is not a pill yet.
    on_text_change: (has_text: boolean) => void;
    // For an Enter in the empty input.
    on_submit: () => void;
    // While the channel is created, so that the list stays as sent.
    disabled: boolean;
}): JSX.Element {
    const {state, actions} = use_app();
    const input_id = createUniqueId();
    const [filter, set_filter] = createSignal("");
    const has_list = (): boolean => stands_for_several(props.chosen.pills);
    const user_ids = createMemo(() => user_ids_of_pills(props.chosen.pills, state).active);
    // A channel's subscribers join the list once fetched.
    createEffect(
        () => channel_ids_of_pills(props.chosen.pills),
        (channel_ids) => {
            void load_subscribers_of_channels(channel_ids, state, actions);
        },
    );

    return (
        <div class="create-channel-subscribers">
            <div class="create-channel-field">
                <label class="create-channel-label" for={input_id}>
                    {$t({defaultMessage: "Subscribers"})}
                </label>
                <MemberPillInput
                    class="settings-pill-field"
                    id={input_id}
                    label={$t({defaultMessage: "Add subscribers"})}
                    placeholder={$t({defaultMessage: "Add subscribers"})}
                    pills={props.chosen.pills}
                    suggest={(query) =>
                        subscriber_suggestions(query, state, {
                            pills: props.chosen.pills,
                            subscriber_ids: new Set(user_ids()),
                            include_channels: true,
                        })
                    }
                    on_change={(pills) => {
                        props.on_change({
                            pills,
                            // Without the list, each has a pill to remove.
                            removed_ids: stands_for_several(pills) ? props.chosen.removed_ids : [],
                        });
                    }}
                    on_text_change={props.on_text_change}
                    on_submit={props.on_submit}
                    disabled={props.disabled}
                />
                <p class="create-channel-hint">
                    {$t({
                        defaultMessage:
                            "Enter a user role, user group, or #channel to add multiple users at once.",
                    })}
                </p>
            </div>
            <Show when={has_list()}>
                <div class="create-channel-preview-header">
                    <h4 class="create-channel-label">
                        {$t({defaultMessage: "Subscribers preview"})}
                    </h4>
                    <SettingsFilterInput
                        value={filter()}
                        label={$t({defaultMessage: "Filter subscribers"})}
                        on_input={set_filter}
                    />
                </div>
                <MemberTable
                    label={$t({defaultMessage: "Subscribers preview"})}
                    user_ids={user_ids()}
                    filter={filter()}
                    empty_message={$t({defaultMessage: "This channel has no subscribers."})}
                    no_match_message={$t({
                        defaultMessage: "No channel subscribers match your current filter.",
                    })}
                    remove_label={$t({defaultMessage: "Remove"})}
                    can_remove={() => !props.disabled}
                    on_remove={(member) => {
                        props.on_change({
                            ...props.chosen,
                            removed_ids: [...props.chosen.removed_ids, member.id],
                        });
                    }}
                    is_removed={(member) => props.chosen.removed_ids.includes(member.id)}
                    on_restore={(member) => {
                        props.on_change({
                            ...props.chosen,
                            removed_ids: props.chosen.removed_ids.filter((id) => id !== member.id),
                        });
                    }}
                />
            </Show>
        </div>
    );
}
