// The "Subscribers" tab of a channel's settings, as zulip/zulip's
// web/src/stream_edit_subscribers.ts with
// web/templates/stream_settings/stream_members.hbs (Apache-2.0): who
// is subscribed, whom those allowed may unsubscribe, and a field to find
// them and to subscribe others. The list is fetched once,
// then kept current by peer_add and peer_remove events.

import type {JSX} from "@solidjs/web";
import {Match, Show, Switch, createMemo, createSignal} from "solid-js";
import * as z from "zod/mini";

import {subscribe_users, unsubscribe_users} from "../api/channels.ts";
import {UserError} from "../api/error_text.ts";
import {$t} from "../i18n.ts";
import type {AddMembersResult} from "../member_table/member_finder.tsx";
import {MemberFinder} from "../member_table/member_finder.tsx";
import {create_pending_ids} from "../pending_ids.ts";
import type {GroupPillSuggestion} from "../settings/group_pills.ts";
import {
    channel_ids_of_pills,
    load_subscribers_of_channels,
    pill_of_suggestion,
    subscriber_suggestions,
    user_ids_of_pills,
} from "../settings/group_pills.ts";
import {error_message} from "../settings/save_status.tsx";
import {
    SettingsBanner,
    SettingsCheckbox,
    SettingsSubsection,
} from "../settings/settings_controls.tsx";
import {read_setting} from "../settings/settings_data.ts";
import {get_subscriber_fetch_failure_message} from "../settings/subscriber_fetch_failure.ts";
import {use_app} from "../state/app_context.ts";
import {
    is_current_user_guest,
    user_has_permission_for_group_setting,
} from "../state/permissions.ts";
import type {ChannelInfo, ChannelSubscribers, User} from "../state/types.ts";
import {use_channel_subscribers} from "../state/use_channel_subscribers.ts";
import {get_user_ids_in_setting_group} from "../state/user_groups.ts";

import {added_subscribers_text} from "./added_subscribers_text.ts";
import {
    can_subscribe_others,
    can_toggle_subscription,
    can_unsubscribe_others,
    organization_would_lose_access,
    would_lose_access,
} from "./channel_permissions.ts";
import {UnsubscribeDialog} from "./unsubscribe_dialog.tsx";

export function ChannelSubscribersTab(props: {channel: ChannelInfo}): JSX.Element {
    const {state, actions, account} = use_app();
    const [send_message, set_send_message] = createSignal(true);
    const removals = create_pending_ids();
    const [remove_error, set_remove_error] = createSignal<string>();
    const [confirming_removal, set_confirming_removal] = createSignal<User>();

    use_channel_subscribers(() => [props.channel.stream_id]);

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

    // Guests are not told what they may not do.
    const offers_adding = (): boolean =>
        !props.channel.is_archived && !is_current_user_guest(state);
    const can_add = (): boolean => offers_adding() && can_subscribe_others(state, props.channel);
    const cannot_add_reason = (): string | undefined => {
        if (can_add()) {
            return undefined;
        }
        return user_has_permission_for_group_setting(
            state.realm.realm_can_add_subscribers_group,
            "can_add_subscribers_group",
            "realm",
            state,
        )
            ? $t({
                  defaultMessage: "You do not have permission to add other users to this channel.",
              })
            : $t({
                  defaultMessage:
                      "You do not have permission to add other users to channels in this organization.",
              });
    };

    const manager_ids = createMemo(() =>
        get_user_ids_in_setting_group(props.channel.can_administer_channel_group, state),
    );

    // The server does not message that many people at once.
    const max_messaged = (): number =>
        read_setting(state.settings_data, "max_bulk_subscription_messages", z.number()) ?? Infinity;

    async function subscribe(
        channel: ChannelInfo,
        user_ids: readonly number[],
        send_messages: boolean,
    ): ReturnType<typeof subscribe_users> {
        return subscribe_users(account, channel.name, user_ids, {
            ...(state.realm.zulip_feature_level >= 397 && {
                send_new_subscription_messages: send_messages,
            }),
        });
    }

    async function add(items: readonly GroupPillSuggestion[]): Promise<AddMembersResult> {
        // The user may open another channel meanwhile.
        const {channel} = props;
        const pills = items.map((item) => pill_of_suggestion(item));
        // As stream_pill.get_user_ids: the subscribers of channels are
        // fetched first, and a failure names the channel.
        const failed_channel = await load_subscribers_of_channels(
            channel_ids_of_pills(pills),
            state,
            actions,
        );
        if (failed_channel !== undefined) {
            throw new UserError(get_subscriber_fetch_failure_message(failed_channel));
        }
        const {active, deactivated} = user_ids_of_pills(pills, state);
        // A channel or group may hold the user, who is not worth asking
        // the server about.
        const user_ids = subscriber_ids().has(state.current_user_id)
            ? active.filter((id) => id !== state.current_user_id)
            : active;
        const is_too_many = user_ids.length > max_messaged();
        const {subscribed, already_subscribed} =
            user_ids.length === 0
                ? {subscribed: [], already_subscribed: []}
                : await subscribe(channel, user_ids, send_message() && !is_too_many);
        const lines = added_subscribers_text(
            {subscribed, already_subscribed, ignored: deactivated},
            state,
        );
        const is_unannounced =
            is_too_many && send_message() && state.realm.zulip_feature_level >= 397;
        return {
            user_ids: subscribed,
            group_ids: [],
            lines,
            ...(is_unannounced && {
                notice: $t(
                    {
                        defaultMessage:
                            "Notification message cannot be sent when subscribing more than {max_users} users.",
                    },
                    {max_users: max_messaged()},
                ),
            }),
        };
    }

    async function send_removal(user_id: number): Promise<void> {
        await (user_id === state.current_user_id
            ? actions.unsubscribe_from_channel(props.channel.stream_id)
            : unsubscribe_users(account, props.channel.name, [user_id]));
    }

    async function remove(user_id: number): Promise<void> {
        set_remove_error(undefined);
        await removals.run(user_id, async () => {
            try {
                await send_removal(user_id);
            } catch (error) {
                set_remove_error(error_message(error));
            }
        });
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
            <SettingsSubsection plain title={$t({defaultMessage: "Subscribers"})}>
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
                        <MemberFinder
                            label={$t({defaultMessage: "Subscribers"})}
                            user_ids={subscriber_ids()}
                            manager_ids={manager_ids()}
                            can_add={can_add()}
                            suggest={(query) =>
                                subscriber_suggestions(query, state, {
                                    pills: [],
                                    subscriber_ids: subscriber_ids(),
                                    include_channels: true,
                                })
                            }
                            on_add={add}
                            can_undo_add={({user_ids}) =>
                                user_ids.every((user_id) => may_remove(user_id))
                            }
                            on_undo_add={async ({user_ids}) =>
                                unsubscribe_users(account, props.channel.name, user_ids)
                            }
                            remove_label={$t({defaultMessage: "Unsubscribe"})}
                            can_remove={(member) => may_remove(member.id)}
                            is_removing={(member) => removals.is_pending(member.id)}
                            on_remove={(member) => {
                                if (member.type === "user" && member.user !== undefined) {
                                    on_remove(member.user);
                                }
                            }}
                            can_restore={(member) =>
                                can_add() ||
                                (member.id === state.current_user_id &&
                                    can_toggle_subscription(state, props.channel))
                            }
                            on_restore={async (member) => {
                                // They need not hear of it.
                                await subscribe(props.channel, [member.id], false);
                            }}
                            not_in_text={$t({defaultMessage: "Not in the channel"})}
                            in_text={$t({defaultMessage: "In the channel"})}
                            nobody_called_text={(query) =>
                                $t(
                                    {defaultMessage: "Nobody in the channel is called “{query}”."},
                                    {query},
                                )
                            }
                            empty_text={$t({defaultMessage: "This channel has no subscribers."})}
                        >
                            <Show when={offers_adding()}>
                                <p class="channel-settings-hint member-finder-hint">
                                    {cannot_add_reason() ??
                                        $t({
                                            defaultMessage:
                                                "Enter a user role, user group, or #channel to add multiple users at once.",
                                        })}
                                </p>
                                <Show when={can_add() && state.realm.zulip_feature_level >= 397}>
                                    <SettingsCheckbox
                                        label={$t({
                                            defaultMessage:
                                                "Send notification message to newly subscribed users",
                                        })}
                                        checked={send_message()}
                                        on_change={set_send_message}
                                    />
                                </Show>
                            </Show>
                        </MemberFinder>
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
