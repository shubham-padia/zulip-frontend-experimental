// The "Advanced configuration" of a new channel, as the
// channel_permissions.hbs that zulip/zulip's stream_create.ts shows
// (Apache-2.0): who may subscribe to, post to, moderate and
// administer the channel, and for how long it keeps messages,
// starting from the server's defaults.

import type {JSX} from "@solidjs/web";
import {For, Show, createSignal} from "solid-js";
import * as z from "zod/mini";

import {$t} from "../i18n.ts";
import {ChevronRightIcon} from "../icons.tsx";
import {GroupSettingPicker} from "../settings/controls/group_setting_picker.tsx";
import {HelpLink} from "../settings/settings_controls.tsx";
import {read_setting} from "../settings/settings_data.ts";
import {use_app} from "../state/app_context.ts";
import {is_organization_owner} from "../state/permissions.ts";
import type {AppState, ChannelTopicsPolicy, GroupSettingValue} from "../state/types.ts";

import {can_set_realm_limited_setting} from "./channel_permissions.ts";
import {
    AdministratorsTip,
    CanSubscribeLabel,
    MessageRetentionField,
    TopicsPolicyField,
    topics_need_history_reason,
} from "./channel_setting_fields.tsx";
import type {ChannelGroupSettingName, RetentionChoice} from "./channel_settings_data.ts";
import {
    can_set_message_retention,
    channel_permission_config,
    channel_topics_policy_feature_level,
} from "./channel_settings_data.ts";

export type NewChannelGroupSettings = Record<string, GroupSettingValue>;

// The settings of "Advanced configuration".
export type NewChannelPermissions = {
    group_settings: NewChannelGroupSettings;
    topics_policy: ChannelTopicsPolicy;
    retention_choice: RetentionChoice;
    retention_days: string;
};

type GroupSettingField = {
    name: ChannelGroupSettingName;
    label: () => string;
    help_url?: string;
};

type GroupSettingSection = {
    key: "subscription" | "messaging" | "moderation" | "administrative";
    title: () => string;
    fields: GroupSettingField[];
};

// The channel group settings, by section, in the order the web app
// lists them.
export function channel_permission_sections(): GroupSettingSection[] {
    return [
        {
            key: "subscription",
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
            key: "messaging",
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
            key: "moderation",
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
            key: "administrative",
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

export function default_channel_permissions(state: AppState): NewChannelPermissions {
    return {
        group_settings: default_channel_group_settings(state),
        topics_policy: "inherit",
        retention_choice: "realm_default",
        retention_days: "",
    };
}

function NewChannelGroupSettingField(props: {
    field: GroupSettingField;
    is_private: boolean;
    // Why the setting cannot be changed, if so.
    disabled_reason: string | undefined;
    value: GroupSettingValue;
    on_text_change: (has_text: boolean) => void;
    on_change: (value: GroupSettingValue) => void;
}): JSX.Element {
    const {state} = use_app();
    const id = (): string => `id_new_${props.field.name}`;
    const waiting_period_threshold = (): number =>
        read_setting(state.settings_data, "realm_waiting_period_threshold", z.number()) ?? 0;
    return (
        <div class="create-channel-field" data-tooltip={props.disabled_reason}>
            <div class="create-channel-label-row">
                <label class="create-channel-label" for={id()}>
                    <Show
                        when={props.field.name === "can_subscribe_group"}
                        fallback={props.field.label()}
                    >
                        <CanSubscribeLabel is_private={props.is_private} />
                    </Show>
                </label>
                <Show when={props.field.help_url}>{(url) => <HelpLink url={url()} />}</Show>
            </div>
            <GroupSettingPicker
                id={id()}
                label={props.field.label()}
                value={props.value}
                config={channel_permission_config(state, props.field.name)}
                waiting_period_threshold={waiting_period_threshold()}
                disabled={props.disabled_reason !== undefined}
                placeholder={$t({defaultMessage: "Add roles, groups or users"})}
                on_change={props.on_change}
                on_text_change={props.on_text_change}
            />
        </div>
    );
}

export function CreateChannelPermissions(props: {
    permissions: NewChannelPermissions;
    is_private: boolean;
    // Whether new subscribers see messages from before they joined.
    history_public: boolean;
    // Whether a setting's input has text that is not a pill yet.
    on_text_change: (name: ChannelGroupSettingName, has_text: boolean) => void;
    on_change: (changes: Partial<NewChannelPermissions>) => void;
}): JSX.Element {
    const {state} = use_app();
    const [expanded, set_expanded] = createSignal(false);
    const group_settings = (): NewChannelGroupSettings => props.permissions.group_settings;
    const has_topics_policy = (): boolean =>
        state.realm.zulip_feature_level >= channel_topics_policy_feature_level;
    // As in the web app, only owners see the retention period.
    const has_retention = (): boolean => is_organization_owner(state);
    const is_shown = (section: GroupSettingSection): boolean =>
        section.fields.some((field) => group_settings()[field.name] !== undefined) ||
        (section.key === "messaging" && has_topics_policy()) ||
        (section.key === "administrative" && has_retention());

    // A server that lists no channel settings gets its defaults.
    return (
        <Show when={Object.keys(group_settings()).length > 0}>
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
                    <For
                        each={channel_permission_sections().filter((section) => is_shown(section))}
                    >
                        {(section) => (
                            <section class="create-channel-permission-section">
                                <h3 class="create-channel-permission-title">{section.title()}</h3>
                                <Show when={section.key === "administrative"}>
                                    <AdministratorsTip />
                                </Show>
                                <For each={section.fields}>
                                    {(field) => (
                                        <Show when={group_settings()[field.name]}>
                                            {(value) => (
                                                <NewChannelGroupSettingField
                                                    field={field}
                                                    is_private={props.is_private}
                                                    disabled_reason={
                                                        field.name === "can_create_topic_group" &&
                                                        !props.history_public
                                                            ? topics_need_history_reason()
                                                            : undefined
                                                    }
                                                    value={value()}
                                                    on_text_change={(has_text) => {
                                                        props.on_text_change(field.name, has_text);
                                                    }}
                                                    on_change={(next) => {
                                                        props.on_change({
                                                            group_settings: {
                                                                ...group_settings(),
                                                                [field.name]: next,
                                                            },
                                                        });
                                                    }}
                                                />
                                            )}
                                        </Show>
                                    )}
                                </For>
                                <Show when={section.key === "messaging" && has_topics_policy()}>
                                    <TopicsPolicyField
                                        id="id_new_topics_policy"
                                        value={props.permissions.topics_policy}
                                        disabled={
                                            !can_set_realm_limited_setting(
                                                state,
                                                undefined,
                                                "realm_can_set_topics_policy_group",
                                            )
                                        }
                                        on_change={(topics_policy) => {
                                            props.on_change({topics_policy});
                                        }}
                                    />
                                </Show>
                                <Show when={section.key === "administrative" && has_retention()}>
                                    <MessageRetentionField
                                        id="id_new_message_retention_days"
                                        choice={props.permissions.retention_choice}
                                        custom_days={props.permissions.retention_days}
                                        disabled={!can_set_message_retention(state)}
                                        on_choice_change={(retention_choice) => {
                                            props.on_change({retention_choice});
                                        }}
                                        on_custom_days_change={(retention_days) => {
                                            props.on_change({retention_days});
                                        }}
                                    />
                                </Show>
                            </section>
                        )}
                    </For>
                </Show>
            </div>
        </Show>
    );
}
