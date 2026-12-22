// The second step of creating a channel, choosing its subscribers,
// as zulip/zulip's stream_create_subscribers.ts (Apache-2.0): the
// creator to start with, an input of users, groups and channels to
// add, and the list of who will be subscribed.

import type {JSX} from "@solidjs/web";
import {Show, createMemo, createSignal, createUniqueId, onSettled} from "solid-js";

import {$t} from "../i18n.ts";
import {MemberTable} from "../member_table/member_table.tsx";
import {SettingsGroupPillInput} from "../settings/controls/settings_group_pill_input.tsx";
import type {GroupPill} from "../settings/group_pills.ts";
import {
    channel_ids_of_pills,
    load_subscribers_of_channels,
    subscriber_suggestions,
    user_ids_of_pills,
} from "../settings/group_pills.ts";
import {SettingsFilterInput} from "../settings/settings_controls.tsx";
import {use_app} from "../state/app_context.ts";

export function CreateChannelSubscribers(props: {
    subscriber_ids: readonly number[];
    on_change: (subscriber_ids: number[]) => void;
    // Whether the input has text that is not a pill yet.
    on_text_change: (has_text: boolean) => void;
    // While the channel is created, so that the list stays as sent.
    disabled: boolean;
}): JSX.Element {
    const {state, actions} = use_app();
    const input_id = createUniqueId();
    const [filter, set_filter] = createSignal("");
    const [failure, set_failure] = createSignal<string>();
    let root: HTMLDivElement | undefined;
    onSettled(() => {
        root?.querySelector<HTMLInputElement>(`#${CSS.escape(input_id)}`)?.focus();
    });
    const chosen = createMemo((): ReadonlySet<number> => new Set(props.subscriber_ids));
    // As in the web app, a pill adds its users to the list at once,
    // so the input holds only what is being typed. A channel's
    // subscribers are added once fetched.
    function add_users(pills: GroupPill[]): void {
        const added = user_ids_of_pills(pills, state).active.filter(
            (user_id) => !chosen().has(user_id),
        );
        props.on_change([...props.subscriber_ids, ...added]);
    }

    async function add_channels(pills: GroupPill[], channel_ids: number[]): Promise<void> {
        const channel_name = await load_subscribers_of_channels(channel_ids, state, actions);
        if (channel_name !== undefined) {
            set_failure(
                $t(
                    {defaultMessage: "Failed to fetch subscribers of #{channel_name}."},
                    {channel_name},
                ),
            );
        }
        add_users(pills);
    }

    function add_pills(pills: GroupPill[]): void {
        set_failure(undefined);
        const channel_ids = channel_ids_of_pills(pills);
        if (channel_ids.length === 0) {
            add_users(pills);
        } else {
            void add_channels(pills, channel_ids);
        }
    }

    return (
        <div
            ref={(element) => {
                root = element;
            }}
            class="create-channel-subscribers"
        >
            <div class="create-channel-field">
                <label class="create-channel-label" for={input_id}>
                    {$t({defaultMessage: "Choose subscribers"})}
                </label>
                <SettingsGroupPillInput
                    id={input_id}
                    label={$t({defaultMessage: "Add subscribers"})}
                    placeholder={$t({defaultMessage: "Add subscribers"})}
                    pills={[]}
                    suggest={(query) =>
                        subscriber_suggestions(query, state, {
                            pills: [],
                            subscriber_ids: chosen(),
                            include_channels: true,
                        })
                    }
                    on_change={add_pills}
                    on_text_change={props.on_text_change}
                    disabled={props.disabled}
                />
                <p class="create-channel-hint">
                    {$t({
                        defaultMessage:
                            "Enter a user role, user group, or #channel to add multiple users at once.",
                    })}
                </p>
                <Show when={failure()}>
                    {(message) => (
                        <p class="create-channel-error" role="alert">
                            {message()}
                        </p>
                    )}
                </Show>
            </div>
            <div class="create-channel-preview-header">
                <h4 class="create-channel-label">{$t({defaultMessage: "Subscribers preview"})}</h4>
                <SettingsFilterInput
                    value={filter()}
                    label={$t({defaultMessage: "Filter subscribers"})}
                    on_input={set_filter}
                />
            </div>
            <MemberTable
                label={$t({defaultMessage: "Subscribers preview"})}
                user_ids={props.subscriber_ids}
                filter={filter()}
                empty_message={$t({defaultMessage: "This channel has no subscribers."})}
                no_match_message={$t({
                    defaultMessage: "No channel subscribers match your current filter.",
                })}
                remove_label={$t({defaultMessage: "Remove"})}
                remove_member_label={(name) => $t({defaultMessage: "Remove {name}"}, {name})}
                can_remove={() => !props.disabled}
                on_remove={(member) => {
                    props.on_change(
                        props.subscriber_ids.filter((user_id) => user_id !== member.id),
                    );
                }}
            />
        </div>
    );
}
