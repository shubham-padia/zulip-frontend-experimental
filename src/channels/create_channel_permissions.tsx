// The "Advanced configuration" of a new channel, as the
// channel_permissions.hbs that zulip/zulip's stream_create.ts shows
// (Apache-2.0): who may subscribe to, post to, moderate and
// administer the channel, starting from the server's defaults.

import type {JSX} from "@solidjs/web";
import {For, Show, createSignal} from "solid-js";
import * as z from "zod/mini";

import {$t} from "../i18n.ts";
import {ChevronRightIcon} from "../icons.tsx";
import {GroupSettingPicker} from "../settings/controls/group_setting_picker.tsx";
import {HelpLink} from "../settings/settings_controls.tsx";
import {read_setting} from "../settings/settings_data.ts";
import {use_app} from "../state/app_context.ts";
import type {AppState, GroupSettingValue} from "../state/types.ts";

import {can_set_realm_limited_setting} from "./channel_permissions.ts";
import type {ChannelGroupSettingName} from "./channel_settings_data.ts";
import {channel_permission_config} from "./channel_settings_data.ts";

export type NewChannelGroupSettings = Record<string, GroupSettingValue>;

type GroupSettingField = {
    name: ChannelGroupSettingName;
    label: () => string;
    help_url?: string;
};

type GroupSettingSection = {title: () => string; fields: GroupSettingField[]};

// The channel group settings, by section, in the order the web app
// lists them.
export function channel_permission_sections(): GroupSettingSection[] {
    return [
        {
            title: () => $t({defaultMessage: "Subscription management"}),
            fields: [
                {
                    name: "can_subscribe_group",
                    label: () => $t({defaultMessage: "Who can subscribe to this channel"}),
                },
                {
                    name: "can_add_subscribers_group",
                    label: () => $t({defaultMessage: "Who can subscribe anyone to this channel"}),
                },
                {
                    name: "can_remove_subscribers_group",
                    label: () =>
                        $t({defaultMessage: "Who can unsubscribe anyone from this channel"}),
                },
            ],
        },
        {
            title: () => $t({defaultMessage: "Messaging permissions"}),
            fields: [
                {
                    name: "can_send_message_group",
                    label: () => $t({defaultMessage: "Who can post to this channel"}),
                    help_url: "/help/channel-posting-policy",
                },
                {
                    name: "can_create_topic_group",
                    label: () => $t({defaultMessage: "Who can start new topics"}),
                    help_url: "/help/configure-who-can-start-new-topics",
                },
            ],
        },
        {
            title: () => $t({defaultMessage: "Moderation permissions"}),
            fields: [
                {
                    name: "can_move_messages_within_channel_group",
                    label: () => $t({defaultMessage: "Who can move messages inside this channel"}),
                },
                {
                    name: "can_move_messages_out_of_channel_group",
                    label: () => $t({defaultMessage: "Who can move messages out of this channel"}),
                },
                {
                    name: "can_resolve_topics_group",
                    label: () => $t({defaultMessage: "Who can resolve topics in this channel"}),
                },
                {
                    name: "can_delete_any_message_group",
                    label: () => $t({defaultMessage: "Who can delete any message in this channel"}),
                },
                {
                    name: "can_delete_own_message_group",
                    label: () =>
                        $t({defaultMessage: "Who can delete their own messages in this channel"}),
                },
            ],
        },
        {
            title: () => $t({defaultMessage: "Administrative permissions"}),
            fields: [
                {
                    name: "can_administer_channel_group",
                    label: () => $t({defaultMessage: "Who can administer this channel"}),
                    help_url: "/help/configure-who-can-administer-a-channel",
                },
            ],
        },
    ];
}

// The message deletion settings also need the organization's
// permission. Users without it create the channel with the server's
// defaults for them.
const realm_limited_settings: ReadonlySet<ChannelGroupSettingName> = new Set([
    "can_delete_any_message_group",
    "can_delete_own_message_group",
]);

const defaults_schema = z.object({
    stream: z.record(z.string(), z.object({default_group_name: z.string()})),
});

// Each channel group setting the server supports that the user may
// set, at its default, as the web app's
// create_stream_group_setting_widget: a system group, or for
// "channel_creator", the creator alone.
export function default_channel_group_settings(state: AppState): NewChannelGroupSettings {
    const supported =
        read_setting(state.settings_data, "server_supported_permission_settings", defaults_schema)
            ?.stream ?? {};
    const groups = Object.values(state.user_groups);
    const may_set_delete_policy = can_set_realm_limited_setting(
        state,
        undefined,
        "realm_can_set_delete_message_policy_group",
    );
    const settings: NewChannelGroupSettings = {};
    for (const section of channel_permission_sections()) {
        for (const {name} of section.fields) {
            if (realm_limited_settings.has(name) && !may_set_delete_policy) {
                continue;
            }
            const default_group_name = supported[name]?.default_group_name;
            if (default_group_name === "channel_creator") {
                settings[name] = {direct_members: [state.current_user_id], direct_subgroups: []};
                continue;
            }
            const group = groups.find(
                (candidate) => candidate.is_system_group && candidate.name === default_group_name,
            );
            if (group !== undefined) {
                settings[name] = group.id;
            }
        }
    }
    return settings;
}

export function CreateChannelPermissions(props: {
    settings: NewChannelGroupSettings;
    on_change: (settings: NewChannelGroupSettings) => void;
}): JSX.Element {
    const {state} = use_app();
    const [expanded, set_expanded] = createSignal(false);
    const shown = (name: string): boolean => props.settings[name] !== undefined;
    const waiting_period_threshold = (): number =>
        read_setting(state.settings_data, "realm_waiting_period_threshold", z.number()) ?? 0;

    // A server that lists no channel settings gets its defaults.
    return (
        <Show when={Object.keys(props.settings).length > 0}>
            <div class="create-channel-advanced">
                <button
                    type="button"
                    class="create-channel-advanced-toggle"
                    aria-expanded={expanded() ? "true" : "false"}
                    onClick={() => {
                        set_expanded(!expanded());
                    }}
                >
                    <ChevronRightIcon class="create-channel-advanced-icon" />
                    {$t({defaultMessage: "Advanced configuration"})}
                </button>
                <Show when={expanded()}>
                    <For each={channel_permission_sections()}>
                        {(section) => (
                            <Show when={section.fields.some((field) => shown(field.name))}>
                                <section class="create-channel-permission-section">
                                    <h3 class="create-channel-permission-title">
                                        {section.title()}
                                    </h3>
                                    <For each={section.fields}>
                                        {(field) => (
                                            <Show when={props.settings[field.name]}>
                                                {(value) => (
                                                    <div class="create-channel-field">
                                                        <div class="create-channel-label-row">
                                                            <label
                                                                class="create-channel-label"
                                                                for={`id_new_${field.name}`}
                                                            >
                                                                {field.label()}
                                                            </label>
                                                            <Show when={field.help_url}>
                                                                {(url) => <HelpLink url={url()} />}
                                                            </Show>
                                                        </div>
                                                        <GroupSettingPicker
                                                            id={`id_new_${field.name}`}
                                                            label={field.label()}
                                                            value={value()}
                                                            config={channel_permission_config(
                                                                state,
                                                                field.name,
                                                            )}
                                                            waiting_period_threshold={waiting_period_threshold()}
                                                            placeholder={$t({
                                                                defaultMessage:
                                                                    "Add roles, groups or users",
                                                            })}
                                                            on_change={(next) => {
                                                                props.on_change({
                                                                    ...props.settings,
                                                                    [field.name]: next,
                                                                });
                                                            }}
                                                        />
                                                    </div>
                                                )}
                                            </Show>
                                        )}
                                    </For>
                                </section>
                            </Show>
                        )}
                    </For>
                </Show>
            </div>
        </Show>
    );
}
