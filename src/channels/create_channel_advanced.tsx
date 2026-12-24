// The "Advanced configuration" of a new channel, as the
// channel_permissions.hbs that zulip/zulip's stream_create.ts shows
// (Apache-2.0): who may subscribe to, post to, moderate and
// administer the channel, and for how long it keeps messages,
// starting from the server's defaults. Also what few channels need:
// mobile notifications for subscribers, and a language for code.

import type {JSX} from "@solidjs/web";
import {Show, createSignal, createUniqueId} from "solid-js";

import {$t} from "../i18n.ts";
import {ChevronRightIcon} from "../icons.tsx";
import {CodeLanguageField} from "../settings/sections/code_language_field.tsx";
import {SettingsSubsection} from "../settings/settings_controls.tsx";
import {use_app} from "../state/app_context.ts";
import {is_organization_admin, is_organization_owner} from "../state/permissions.ts";

import {ChannelPermissionGrid} from "./channel_permission_grid.tsx";
import {can_set_realm_limited_setting} from "./channel_permissions.ts";
import {
    AdministratorsTip,
    MessageRetentionField,
    TopicsPolicyField,
    everyone_can_subscribe_note,
    topics_need_history_reason,
} from "./channel_setting_fields.tsx";
import type {ChannelGroupSettingName} from "./channel_settings_data.ts";
import {
    can_set_message_retention,
    channel_code_language_feature_level,
    channel_default_push_feature_level,
    channel_topics_policy_feature_level,
} from "./channel_settings_data.ts";
import {DefaultPushNotificationsField} from "./default_push_notifications_field.tsx";
import type {NewChannelGroupSettings, NewChannelPermissions} from "./new_channel_permissions.ts";
import type {NewChannelSettings} from "./new_channel_settings.ts";

export function CreateChannelAdvanced(props: {
    settings: NewChannelSettings;
    on_change: () => void;
}): JSX.Element {
    const {state} = use_app();
    const [expanded, set_expanded] = createSignal(false);
    const code_language_id = createUniqueId();
    const permissions = (): NewChannelPermissions => props.settings.permissions();
    const group_settings = (): NewChannelGroupSettings => permissions().group_settings;
    // A server that lists no channel settings gets its defaults.
    const has_group_settings = (): boolean => Object.keys(group_settings()).length > 0;
    const has_topics_policy = (): boolean =>
        has_group_settings() &&
        state.realm.zulip_feature_level >= channel_topics_policy_feature_level;
    // As in the web app, only owners see the retention period.
    const has_retention = (): boolean => has_group_settings() && is_organization_owner(state);
    const has_default_push = (): boolean =>
        state.realm.zulip_feature_level >= channel_default_push_feature_level &&
        is_organization_admin(state);
    const has_code_language = (): boolean =>
        state.realm.zulip_feature_level >= channel_code_language_feature_level;
    const change = (changes: Partial<NewChannelPermissions>): void => {
        props.settings.change_permissions(changes);
        props.on_change();
    };
    // Why a setting cannot be changed, if so.
    const disabled_reason = (name: ChannelGroupSettingName): string | undefined =>
        name === "can_create_topic_group" && !props.settings.is_history_public()
            ? topics_need_history_reason()
            : undefined;

    return (
        <Show when={has_group_settings() || has_default_push() || has_code_language()}>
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
                    <Show when={has_group_settings()}>
                        <ChannelPermissionGrid
                            value={(name) => group_settings()[name]}
                            is_disabled={(name) => disabled_reason(name) !== undefined}
                            disabled_reason={disabled_reason}
                            note={(name) =>
                                name === "can_subscribe_group" &&
                                props.settings.privacy() !== "private"
                                    ? everyone_can_subscribe_note()
                                    : undefined
                            }
                            is_allowed={() => undefined}
                            on_change={(name, value) => {
                                change({group_settings: {...group_settings(), [name]: value}});
                            }}
                        />
                        <AdministratorsTip />
                    </Show>
                    <SettingsSubsection>
                        <Show when={has_topics_policy()}>
                            <TopicsPolicyField
                                id="id_new_topics_policy"
                                value={permissions().topics_policy}
                                disabled={
                                    !can_set_realm_limited_setting(
                                        state,
                                        undefined,
                                        "realm_can_set_topics_policy_group",
                                    )
                                }
                                on_change={(topics_policy) => {
                                    change({topics_policy});
                                }}
                            />
                        </Show>
                        <Show when={has_retention()}>
                            <MessageRetentionField
                                id="id_new_message_retention_days"
                                choice={permissions().retention_choice}
                                custom_days={permissions().retention_days}
                                disabled={!can_set_message_retention(state)}
                                on_choice_change={(retention_choice) => {
                                    change({retention_choice});
                                }}
                                on_custom_days_change={(retention_days) => {
                                    change({retention_days});
                                }}
                            />
                        </Show>
                        <Show when={has_default_push()}>
                            <DefaultPushNotificationsField
                                checked={props.settings.default_push()}
                                on_change={props.settings.set_default_push}
                            />
                        </Show>
                        <Show when={has_code_language()}>
                            <CodeLanguageField
                                id={code_language_id}
                                value={props.settings.code_language()}
                                on_change={props.settings.set_code_language}
                            />
                        </Show>
                    </SettingsSubsection>
                </Show>
            </div>
        </Show>
    );
}
