// The part of a channel's "Subscribers" tab that subscribes others.

import type {JSX} from "@solidjs/web";
import {Show, createMemo, createSignal} from "solid-js";
import * as z from "zod/mini";

import {subscribe_users} from "../api/channels.ts";
import {$t} from "../i18n.ts";
import {MemberPillInput} from "../pills/member_pill_input.tsx";
import type {GroupPill} from "../settings/group_pills.ts";
import {
    channel_ids_of_pills,
    load_subscribers_of_channels,
    subscriber_suggestions,
    user_ids_of_pills,
} from "../settings/group_pills.ts";
import {error_message} from "../settings/save_status.tsx";
import {
    SettingsButton,
    SettingsCheckbox,
    SettingsSubsection,
} from "../settings/settings_controls.tsx";
import {read_setting} from "../settings/settings_data.ts";
import {get_subscriber_fetch_failure_message} from "../settings/subscriber_fetch_failure.ts";
import {use_app} from "../state/app_context.ts";
import {user_has_permission_for_group_setting} from "../state/permissions.ts";
import type {ChannelInfo} from "../state/types.ts";

import {AddSubscribersResultBanner} from "./add_subscribers_result.tsx";
import type {AddSubscribersResult} from "./add_subscribers_result.tsx";
import {can_subscribe_others} from "./channel_permissions.ts";

export function AddSubscribers(props: {
    channel: ChannelInfo;
    subscriber_ids: ReadonlySet<number>;
}): JSX.Element {
    const {state, actions, account} = use_app();
    const [pills, set_pills] = createSignal<GroupPill[]>([]);
    const [send_message, set_send_message] = createSignal(true);
    const [has_text, set_has_text] = createSignal(false);
    const [adding, set_adding] = createSignal(false);
    const [result, set_result] = createSignal<AddSubscribersResult>();

    const may_add = (): boolean => can_subscribe_others(state, props.channel);
    const cannot_add_reason = (): string | undefined => {
        if (may_add()) {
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
        return channel_name === undefined
            ? undefined
            : get_subscriber_fetch_failure_message(channel_name);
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
            const user_ids = props.subscriber_ids.has(state.current_user_id)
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

    return (
        <SettingsSubsection title={$t({defaultMessage: "Add subscribers"})}>
            <div class="channel-settings-add-subscribers" data-tooltip={cannot_add_reason()}>
                <MemberPillInput
                    class="settings-pill-field"
                    label={$t({defaultMessage: "Add subscribers"})}
                    placeholder={$t({defaultMessage: "Add subscribers"})}
                    pills={pills()}
                    suggest={(query) =>
                        subscriber_suggestions(query, state, {
                            pills: pills(),
                            subscriber_ids: props.subscriber_ids,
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
                        disabled={!may_add() || adding() || has_text() || pills().length === 0}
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
                        defaultMessage: "Send notification message to newly subscribed users",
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
            <Show when={result()}>
                {(shown) => <AddSubscribersResultBanner result={shown()} />}
            </Show>
        </SettingsSubsection>
    );
}
