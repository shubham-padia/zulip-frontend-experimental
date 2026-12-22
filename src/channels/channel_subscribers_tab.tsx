// The "Subscribers" tab of a channel's settings, as zulip/zulip's
// web/src/stream_edit_subscribers.ts with
// web/templates/stream_settings/stream_members.hbs (Apache-2.0): an
// input to subscribe users and groups, and the list of subscribers,
// which those allowed may unsubscribe. The list is fetched once,
// then kept current by peer_add and peer_remove events.

import type {JSX} from "@solidjs/web";
import {For, Match, Show, Switch, createMemo, createSignal, onSettled} from "solid-js";
import * as z from "zod/mini";

import {subscribe_users, unsubscribe_users} from "../api/channels.ts";
import {$t, intl} from "../i18n.ts";
import {MemberTable} from "../member_table/member_table.tsx";
import {MemberPillInput} from "../pills/member_pill_input.tsx";
import type {GroupPill} from "../settings/group_pills.ts";
import {
    channel_ids_of_pills,
    load_subscribers_of_channels,
    subscriber_suggestions,
    user_ids_of_pills,
} from "../settings/group_pills.ts";
import {
    SettingsBanner,
    SettingsButton,
    SettingsCheckbox,
    SettingsFilterInput,
    SettingsSubsection,
    error_message,
} from "../settings/settings_controls.tsx";
import {read_setting} from "../settings/settings_data.ts";
import {subscriber_fetch_failure} from "../settings/subscriber_fetch_failure.ts";
import {use_app} from "../state/app_context.ts";
import {has_group_permission, is_current_user_guest} from "../state/permissions.ts";
import type {ChannelInfo, ChannelSubscribers, User} from "../state/types.ts";

import {
    can_subscribe_others,
    can_unsubscribe_others,
    organization_would_lose_access,
    would_lose_access,
} from "./channel_permissions.ts";
import {UnsubscribeDialog} from "./unsubscribe_dialog.tsx";

type AddResult =
    | {
          kind: "added";
          subscribed: number[];
          already_subscribed: number[];
          // The deactivated users of a group or channel.
          ignored: number[];
      }
    | {kind: "failed"; message: string};

export function ChannelSubscribersTab(props: {channel: ChannelInfo}): JSX.Element {
    const {state, actions, account} = use_app();
    const [pills, set_pills] = createSignal<GroupPill[]>([]);
    const [send_message, set_send_message] = createSignal(true);
    const [has_text, set_has_text] = createSignal(false);
    const [adding, set_adding] = createSignal(false);
    const [result, set_result] = createSignal<AddResult>();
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
    const may_add = (): boolean => can_subscribe_others(state, props.channel);
    const cannot_add_reason = (): string | undefined => {
        if (may_add()) {
            return undefined;
        }
        return has_group_permission(state, state.realm.realm_can_add_subscribers_group)
            ? $t({
                  defaultMessage: "You do not have permission to add other users to this channel.",
              })
            : $t({
                  defaultMessage:
                      "You do not have permission to add other users to channels in this organization.",
              });
    };
    const may_remove = (user_id: number): boolean =>
        user_id === state.current_user_id || can_unsubscribe_others(state, props.channel);

    // The server does not message that many people at once.
    const max_messaged = (): number =>
        read_setting(state.settings_data, "max_bulk_subscription_messages", z.number()) ?? Infinity;
    const too_many_to_message = createMemo(
        () => user_ids_of_pills(pills(), state).active.length > max_messaged(),
    );

    // As stream_pill.get_user_ids: the subscribers of channel pills
    // are fetched first, and a failure names the channel.
    async function load_pill_channels(): Promise<string | undefined> {
        const channel_name = await load_subscribers_of_channels(
            channel_ids_of_pills(pills()),
            state,
            actions,
        );
        return channel_name === undefined ? undefined : subscriber_fetch_failure(channel_name);
    }

    async function add(): Promise<void> {
        set_adding(true);
        set_result(undefined);
        try {
            const failure = await load_pill_channels();
            if (failure !== undefined) {
                set_result({kind: "failed", message: failure});
                return;
            }
            const {active, deactivated} = user_ids_of_pills(pills(), state);
            // The pill of a channel or group may hold the user, who is
            // not worth asking the server about.
            const user_ids = subscriber_ids().has(state.current_user_id)
                ? active.filter((id) => id !== state.current_user_id)
                : active;
            if (user_ids.length === 0) {
                set_result({
                    kind: "added",
                    subscribed: [],
                    already_subscribed: [],
                    ignored: deactivated,
                });
                set_pills([]);
                return;
            }
            const response = await subscribe_users(account, props.channel.name, user_ids, {
                ...(state.realm.zulip_feature_level >= 397 && {
                    send_new_subscription_messages:
                        send_message() && user_ids.length <= max_messaged(),
                }),
            });
            set_result({kind: "added", ...response, ignored: deactivated});
            set_pills([]);
        } catch (error) {
            set_result({kind: "failed", message: error_message(error)});
        } finally {
            set_adding(false);
        }
    }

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

    const failed_result = (): Extract<AddResult, {kind: "failed"}> | undefined => {
        const shown = result();
        return shown?.kind === "failed" ? shown : undefined;
    };
    const added_result = (): Extract<AddResult, {kind: "added"}> | undefined => {
        const shown = result();
        return shown?.kind === "added" ? shown : undefined;
    };

    // As the web app's stream_subscription_request_result.hbs, names
    // the users only when they are few.
    const added_text = ({
        subscribed,
        already_subscribed,
        ignored,
    }: Extract<AddResult, {kind: "added"}>): string[] => {
        if (subscribed.length + ignored.length === 0) {
            return [$t({defaultMessage: "All users were already subscribed."})];
        }
        const by_name = subscribed.length + already_subscribed.length + ignored.length <= 5;
        const lines: string[] = [];
        if (subscribed.length > 0) {
            lines.push(
                by_name
                    ? $t({defaultMessage: "Subscribed: {names}."}, {names: names(subscribed)})
                    : $t(
                          {
                              defaultMessage:
                                  "Subscribed: {count, plural, one {# user.} other {# users.}}",
                          },
                          {count: subscribed.length},
                      ),
            );
        }
        if (already_subscribed.length > 0) {
            lines.push(
                by_name
                    ? $t(
                          {defaultMessage: "Already subscribed: {names}."},
                          {names: names(already_subscribed)},
                      )
                    : $t(
                          {
                              defaultMessage:
                                  "Already subscribed: {count, plural, one {# user.} other {# users.}}",
                          },
                          {count: already_subscribed.length},
                      ),
            );
        }
        if (ignored.length > 0) {
            lines.push(
                by_name
                    ? $t(
                          {defaultMessage: "Ignored deactivated users: {names}."},
                          {names: names(ignored)},
                      )
                    : $t(
                          {
                              defaultMessage:
                                  "Ignored deactivated: {count, plural, one {# user.} other {# users.}}",
                          },
                          {count: ignored.length},
                      ),
            );
        }
        return lines;
    };

    const names = (user_ids: number[]): string =>
        intl.formatList(
            user_ids.map(
                (user_id) =>
                    state.users[user_id]?.full_name ?? $t({defaultMessage: "Unknown user"}),
            ),
        );

    return (
        <>
            <Show when={!props.channel.is_archived && !is_current_user_guest(state)}>
                <SettingsSubsection title={$t({defaultMessage: "Add subscribers"})}>
                    <div
                        class="channel-settings-add-subscribers"
                        data-tooltip={cannot_add_reason()}
                    >
                        <MemberPillInput
                            class="settings-pill-field"
                            label={$t({defaultMessage: "Add subscribers"})}
                            placeholder={$t({defaultMessage: "Add subscribers"})}
                            pills={pills()}
                            suggest={(query) =>
                                subscriber_suggestions(query, state, {
                                    pills: pills(),
                                    subscriber_ids: subscriber_ids(),
                                    include_channels: true,
                                })
                            }
                            on_change={set_pills}
                            on_text_change={(typing) => {
                                set_has_text(typing);
                                if (typing) {
                                    set_result(undefined);
                                }
                            }}
                            on_submit={() => {
                                void add();
                            }}
                            disabled={!may_add() || adding()}
                        />
                        <span
                            data-tooltip={
                                may_add() && !adding() && pills().length === 0
                                    ? $t({defaultMessage: "Enter who should be added."})
                                    : undefined
                            }
                        >
                            <SettingsButton
                                variant="quiet"
                                disabled={
                                    !may_add() || adding() || has_text() || pills().length === 0
                                }
                                on_click={() => {
                                    void add();
                                }}
                            >
                                {$t({defaultMessage: "Add"})}
                            </SettingsButton>
                        </span>
                    </div>
                    <p class="channel-settings-hint">
                        {$t({
                            defaultMessage:
                                "Enter a user role, user group, or #channel to add multiple users at once.",
                        })}
                    </p>
                    <Show when={state.realm.zulip_feature_level >= 397}>
                        <SettingsCheckbox
                            label={$t({
                                defaultMessage:
                                    "Send notification message to newly subscribed users",
                            })}
                            checked={send_message() && !too_many_to_message()}
                            disabled={!may_add() || too_many_to_message()}
                            disabled_reason={
                                too_many_to_message()
                                    ? $t(
                                          {
                                              defaultMessage:
                                                  "Notification message cannot be sent when subscribing more than {max_users} users.",
                                          },
                                          {max_users: max_messaged()},
                                      )
                                    : undefined
                            }
                            on_change={set_send_message}
                        />
                    </Show>
                    <Switch>
                        <Match when={failed_result()}>
                            {(failed) => (
                                <SettingsBanner variant="danger">{failed().message}</SettingsBanner>
                            )}
                        </Match>
                        <Match when={added_result()}>
                            {(added) => (
                                <SettingsBanner variant="success">
                                    <For each={added_text(added())}>{(line) => <p>{line}</p>}</For>
                                </SettingsBanner>
                            )}
                        </Match>
                    </Switch>
                </SettingsSubsection>
            </Show>
            <SettingsSubsection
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
                            remove_member_label={(name) =>
                                $t({defaultMessage: "Unsubscribe {name}"}, {name})
                            }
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
