// The "Subscribers" tab of a channel's settings, as zulip/zulip's
// web/src/stream_edit_subscribers.ts with
// web/templates/stream_settings/stream_members.hbs (Apache-2.0): an
// input to subscribe users and groups, and the list of subscribers,
// which those allowed may unsubscribe. The list is fetched once,
// then kept current by peer_add and peer_remove events.

import type {JSX} from "@solidjs/web";
import {For, Match, Show, Switch, createMemo, createSignal, onSettled} from "solid-js";

import {subscribe_users, unsubscribe_users} from "../api/channels.ts";
import {$t, intl} from "../i18n.ts";
import {CloseIcon} from "../icons.tsx";
import {SettingsGroupPillInput} from "../settings/controls/settings_group_pill_input.tsx";
import type {GroupPill} from "../settings/group_pills.ts";
import {
    channel_ids_of_pills,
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
import {SettingsTable} from "../settings/settings_table.tsx";
import {use_app} from "../state/app_context.ts";
import type {ChannelInfo, ChannelSubscribers, User} from "../state/types.ts";
import {user_avatar_url} from "../typeahead/person_typeahead_item.tsx";
import {strcmp} from "../typeahead/typeahead.ts";

import {
    can_subscribe_others,
    can_unsubscribe_others,
    organization_would_lose_access,
    would_lose_access,
} from "./channel_permissions.ts";
import {UnsubscribeDialog} from "./unsubscribe_dialog.tsx";

type AddResult =
    | {kind: "added"; subscribed: number[]; already_subscribed: number[]}
    | {kind: "failed"; message: string};

// The email the user may see: the real one where the organization
// shows it.
function visible_email(user: User): string {
    return user.delivery_email ?? user.email;
}

export function ChannelSubscribersTab(props: {channel: ChannelInfo}): JSX.Element {
    const {state, actions, account} = use_app();
    const [pills, set_pills] = createSignal<GroupPill[]>([]);
    const [send_message, set_send_message] = createSignal(true);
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
    // The current user first, then by name, as the web app sorts.
    const rows = createMemo((): User[] => {
        const query = filter().trim().toLowerCase();
        return [...subscriber_ids()]
            .flatMap((user_id) => {
                const user = state.users[user_id];
                return user === undefined ? [] : [user];
            })
            .filter(
                (user) =>
                    query === "" ||
                    user.full_name.toLowerCase().includes(query) ||
                    visible_email(user).toLowerCase().includes(query),
            )
            .toSorted((a, b) => {
                if (a.user_id === state.current_user_id || b.user_id === state.current_user_id) {
                    return a.user_id === state.current_user_id ? -1 : 1;
                }
                return strcmp(a.full_name, b.full_name);
            });
    });

    const may_add = (): boolean =>
        !props.channel.is_archived && can_subscribe_others(state, props.channel);
    const may_remove = (user_id: number): boolean =>
        user_id === state.current_user_id || can_unsubscribe_others(state, props.channel);

    // As stream_pill.get_user_ids: the subscribers of channel pills
    // are fetched first, and a failure names the channel.
    async function load_pill_channels(): Promise<string | undefined> {
        const channel_ids = channel_ids_of_pills(pills());
        await Promise.all(
            channel_ids.map(async (channel_id) => {
                await actions.load_channel_subscribers(channel_id);
            }),
        );
        const failed_id = channel_ids.find(
            (channel_id) => state.channel_subscribers[channel_id]?.status !== "loaded",
        );
        return failed_id === undefined
            ? undefined
            : $t(
                  {
                      defaultMessage:
                          "Failed to fetch subscribers of #{channel_name}. Remove the channel and try again.",
                  },
                  {channel_name: state.channels[failed_id]?.name ?? ""},
              );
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
            const user_ids = user_ids_of_pills(pills(), state);
            if (user_ids.length === 0) {
                return;
            }
            const response = await subscribe_users(account, props.channel.name, user_ids, {
                ...(state.realm.zulip_feature_level >= 397 && {
                    send_new_subscription_messages: send_message(),
                }),
            });
            set_result({kind: "added", ...response});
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
    }: Extract<AddResult, {kind: "added"}>): string[] => {
        if (subscribed.length === 0) {
            return [$t({defaultMessage: "All users were already subscribed."})];
        }
        const by_name = subscribed.length + already_subscribed.length <= 5;
        return [
            by_name
                ? $t({defaultMessage: "Subscribed: {names}."}, {names: names(subscribed)})
                : $t(
                      {
                          defaultMessage:
                              "{count, plural, one {Subscribed: # user.} other {Subscribed: # users.}}",
                      },
                      {count: subscribed.length},
                  ),
            ...(already_subscribed.length === 0
                ? []
                : [
                      by_name
                          ? $t(
                                {defaultMessage: "Already subscribed: {names}."},
                                {names: names(already_subscribed)},
                            )
                          : $t(
                                {
                                    defaultMessage:
                                        "{count, plural, one {Already subscribed: # user.} other {Already subscribed: # users.}}",
                                },
                                {count: already_subscribed.length},
                            ),
                  ]),
        ];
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
            <Show when={may_add()}>
                <SettingsSubsection title={$t({defaultMessage: "Add subscribers"})}>
                    <div class="channel-settings-add-subscribers">
                        <SettingsGroupPillInput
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
                        />
                        <SettingsButton
                            variant="quiet"
                            disabled={adding() || pills().length === 0}
                            on_click={() => {
                                void add();
                            }}
                        >
                            {$t({defaultMessage: "Add"})}
                        </SettingsButton>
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
                            checked={send_message()}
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
                        placeholder={$t({defaultMessage: "Filter"})}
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
                        <SettingsTable
                            label={$t({defaultMessage: "Subscribers"})}
                            columns={[
                                {label: $t({defaultMessage: "Name"})},
                                {
                                    label: $t({defaultMessage: "Email"}),
                                    class: "channel-settings-subscriber-email",
                                },
                                {label: "", class: "channel-settings-subscriber-actions-header"},
                            ]}
                            has_rows={rows().length > 0}
                            empty_message={
                                filter().trim() === ""
                                    ? $t({defaultMessage: "This channel has no subscribers."})
                                    : $t({defaultMessage: "No matching subscribers."})
                            }
                        >
                            <For each={rows()}>
                                {(user) => (
                                    <tr class="settings-table-row">
                                        <td class="settings-table-cell settings-table-cell-wrap">
                                            <span class="channel-settings-subscriber">
                                                <img
                                                    class="channel-settings-subscriber-avatar"
                                                    src={user_avatar_url(user)}
                                                    alt=""
                                                />
                                                <span>{user.full_name}</span>
                                                <Show when={user.user_id === state.current_user_id}>
                                                    <span class="settings-table-cell-muted">
                                                        {$t({defaultMessage: "(you)"})}
                                                    </span>
                                                </Show>
                                            </span>
                                        </td>
                                        <td class="settings-table-cell settings-table-cell-muted channel-settings-subscriber-email">
                                            {visible_email(user)}
                                        </td>
                                        <td class="settings-table-cell">
                                            <div class="settings-table-actions">
                                                <Show when={may_remove(user.user_id)}>
                                                    <button
                                                        type="button"
                                                        class="settings-icon-button settings-icon-button-danger"
                                                        disabled={removing().has(user.user_id)}
                                                        aria-label={$t(
                                                            {
                                                                defaultMessage:
                                                                    "Unsubscribe {name}",
                                                            },
                                                            {name: user.full_name},
                                                        )}
                                                        data-tooltip={$t({
                                                            defaultMessage: "Unsubscribe",
                                                        })}
                                                        onClick={() => {
                                                            on_remove(user);
                                                        }}
                                                    >
                                                        <CloseIcon class="settings-icon-button-icon" />
                                                    </button>
                                                </Show>
                                            </div>
                                        </td>
                                    </tr>
                                )}
                            </For>
                        </SettingsTable>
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
