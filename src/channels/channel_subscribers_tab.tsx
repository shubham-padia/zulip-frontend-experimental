// The "Subscribers" tab of a channel's settings, as zulip/zulip's
// web/src/stream_edit_subscribers.ts with
// web/templates/stream_settings/stream_members.hbs (Apache-2.0): an
// input to subscribe users and groups, and the list of subscribers,
// which those allowed may unsubscribe. The list is fetched once,
// then kept current by peer_add and peer_remove events.

import type {JSX} from "@solidjs/web";
import {Match, Show, Switch, createMemo, createSignal, onSettled} from "solid-js";

import {unsubscribe_users} from "../api/channels.ts";
import {$t} from "../i18n.ts";
import {MemberTable} from "../member_table/member_table.tsx";
import {
    SettingsBanner,
    SettingsFilterInput,
    SettingsSubsection,
    error_message,
} from "../settings/settings_controls.tsx";
import {use_app} from "../state/app_context.ts";
import {is_current_user_guest} from "../state/permissions.ts";
import type {ChannelInfo, ChannelSubscribers, User} from "../state/types.ts";

import {AddSubscribers} from "./add_subscribers.tsx";
import {
    can_unsubscribe_others,
    organization_would_lose_access,
    would_lose_access,
} from "./channel_permissions.ts";
import {UnsubscribeDialog} from "./unsubscribe_dialog.tsx";

export function ChannelSubscribersTab(props: {channel: ChannelInfo}): JSX.Element {
    const {state, actions, account} = use_app();
    const [filter, set_filter] = createSignal("");
    const [removing, set_removing] = createSignal<ReadonlySet<number>>(new Set());
    const [remove_error, set_remove_error] = createSignal<string>();
    const [confirming_removal, set_confirming_removal] = createSignal<User>();

    onSettled(() => {
        void (async () => {
            try {
                await actions.load_channel_subscribers(props.channel.stream_id);
            } catch {
                // The list shows that it failed.
            }
        })();
    });

    const subscribers = (): ChannelSubscribers | undefined =>
        state.channel_subscribers[props.channel.stream_id];
    const subscriber_ids = createMemo(
        (): ReadonlySet<number> =>
            new Set(
                Object.entries(subscribers()?.subscribed ?? {}).flatMap(([user_id, subscribed]) =>
                    subscribed ? Number(user_id) : [],
                ),
            ),
    );
    const may_remove = (user_id: number): boolean =>
        user_id === state.current_user_id || can_unsubscribe_others(state, props.channel);

    async function send_removal(user_id: number): Promise<void> {
        await (user_id === state.current_user_id
            ? actions.unsubscribe_from_channel(props.channel.stream_id)
            : unsubscribe_users(account, props.channel.name, [user_id]));
    }

    async function remove(user_id: number): Promise<void> {
        set_remove_error(undefined);
        set_removing((ids) => new Set([...ids, user_id]));
        try {
            await send_removal(user_id);
        } catch (error) {
            set_remove_error(error_message(error));
        } finally {
            set_removing((ids) => new Set([...ids].filter((id) => id !== user_id)));
        }
    }

    // As the web app, asks first when unsubscribing would lose the
    // user, or everyone, access to the channel.
    function on_remove(user: User): void {
        if (
            user.user_id === state.current_user_id
                ? would_lose_access(state, props.channel)
                : organization_would_lose_access(state, props.channel)
        ) {
            set_confirming_removal(user);
            return;
        }
        void remove(user.user_id);
    }

    return (
        <>
            <Show when={!props.channel.is_archived && !is_current_user_guest(state)}>
                <AddSubscribers channel={props.channel} subscriber_ids={subscriber_ids()} />
            </Show>
            <SettingsSubsection
                plain
                title={$t({defaultMessage: "Subscribers"})}
                status={
                    <SettingsFilterInput
                        value={filter()}
                        on_input={set_filter}
                        label={$t({defaultMessage: "Filter subscribers"})}
                    />
                }
            >
                <Show when={remove_error()}>
                    {(message) => <SettingsBanner variant="danger">{message()}</SettingsBanner>}
                </Show>
                <Switch>
                    <Match when={subscribers()?.status === "failed"}>
                        <SettingsBanner variant="danger">
                            {$t({defaultMessage: "Could not load the subscribers."})}
                        </SettingsBanner>
                    </Match>
                    <Match when={subscribers()?.status !== "loaded"}>
                        <p class="channel-settings-hint">{$t({defaultMessage: "Loading…"})}</p>
                    </Match>
                    <Match when={true}>
                        <MemberTable
                            label={$t({defaultMessage: "Subscribers"})}
                            user_ids={[...subscriber_ids()]}
                            filter={filter()}
                            empty_message={$t({defaultMessage: "This channel has no subscribers."})}
                            no_match_message={$t({
                                defaultMessage: "No channel subscribers match your current filter.",
                            })}
                            remove_label={$t({defaultMessage: "Unsubscribe"})}
                            can_remove={(member) => may_remove(member.id)}
                            is_removing={(member) => removing().has(member.id)}
                            on_remove={(member) => {
                                if (member.type === "user" && member.user !== undefined) {
                                    on_remove(member.user);
                                }
                            }}
                        />
                    </Match>
                </Switch>
            </SettingsSubsection>
            <Show when={confirming_removal()}>
                {(user) => (
                    <UnsubscribeDialog
                        channel={props.channel}
                        other_user={user().user_id === state.current_user_id ? undefined : user()}
                        on_submit={async () => send_removal(user().user_id)}
                        on_close={() => {
                            set_confirming_removal(undefined);
                        }}
                    />
                )}
            </Show>
        </>
    );
}
