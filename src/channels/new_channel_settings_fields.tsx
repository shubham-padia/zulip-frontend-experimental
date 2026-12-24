// The fields of the create channel form's first step, after the name.

import type {JSX} from "@solidjs/web";
import {Show, createUniqueId} from "solid-js";

import {$t} from "../i18n.ts";
import {channel_folders_feature_level} from "../settings/api/channel_folders.ts";
import {CodeLanguageField} from "../settings/sections/code_language_field.tsx";
import {SettingsCheckbox} from "../settings/settings_controls.tsx";
import {use_app} from "../state/app_context.ts";
import {is_organization_admin} from "../state/permissions.ts";

import {ChannelFolderField} from "./channel_folder_field.tsx";
import {ChannelPrivacyField} from "./channel_privacy_field.tsx";
import {history_needs_topics_reason} from "./channel_setting_fields.tsx";
import {
    channel_code_language_feature_level,
    channel_default_push_feature_level,
    everyone_can_create_topics,
} from "./channel_settings_data.ts";
import {CreateChannelPermissions} from "./create_channel_permissions.tsx";
import {DefaultPushNotificationsField} from "./default_push_notifications_field.tsx";
import type {NewChannelSettings} from "./new_channel_settings.ts";

export function NewChannelSettingsFields(props: {
    settings: NewChannelSettings;
    on_text_change: (name: string) => (has_text: boolean) => void;
    on_permissions_change: () => void;
}): JSX.Element {
    const {state} = use_app();
    const description_id = createUniqueId();
    const folder_field_id = createUniqueId();
    const code_language_id = createUniqueId();
    const has_folders = (): boolean =>
        state.realm.zulip_feature_level >= channel_folders_feature_level;
    const has_default_push = (): boolean =>
        state.realm.zulip_feature_level >= channel_default_push_feature_level;
    const has_code_language = (): boolean =>
        state.realm.zulip_feature_level >= channel_code_language_feature_level;
    // The setting is missing on servers that do not have it.
    const history_needs_topics_permission = (): boolean => {
        const value = props.settings.permissions().group_settings["can_create_topic_group"];
        return value !== undefined && !everyone_can_create_topics(state, value);
    };
    return (
        <>
            <div class="create-channel-field">
                <label class="create-channel-label" for={description_id}>
                    {$t({defaultMessage: "Channel description"})}
                </label>
                <input
                    id={description_id}
                    class="field-input"
                    type="text"
                    autocomplete="off"
                    maxlength={state.realm.max_stream_description_length}
                    onInput={(event) => {
                        props.settings.set_description(event.currentTarget.value);
                    }}
                />
            </div>
            <ChannelPrivacyField
                privacies={props.settings.privacies()}
                value={props.settings.privacy()}
                on_change={props.settings.choose_privacy}
            />
            <Show when={props.settings.known_announcements()}>
                {(channel) => (
                    <SettingsCheckbox
                        label={$t(
                            {defaultMessage: "Announce new channel in #{channel_name}"},
                            {channel_name: channel().name},
                        )}
                        help_url="/help/configure-automated-notices#new-channel-announcements"
                        checked={props.settings.announce()}
                        disabled={props.settings.privacy() === "private"}
                        on_change={props.settings.set_announce_chosen}
                    />
                )}
            </Show>
            <Show when={props.settings.privacy() === "private"}>
                <SettingsCheckbox
                    label={$t({
                        defaultMessage: "Subscribers can view messages sent before they joined",
                    })}
                    help_url="/help/channel-permissions#private-channels"
                    checked={props.settings.history_public()}
                    disabled={history_needs_topics_permission()}
                    disabled_reason={history_needs_topics_reason()}
                    on_change={props.settings.set_history_public}
                />
            </Show>
            <Show when={is_organization_admin(state)}>
                <SettingsCheckbox
                    label={$t({defaultMessage: "Default channel for new users"})}
                    help_url="/help/set-default-channels-for-new-users"
                    checked={props.settings.is_default()}
                    disabled={props.settings.privacy() === "private"}
                    disabled_reason={$t({
                        defaultMessage:
                            "Private channels cannot be default channels for new users.",
                    })}
                    on_change={props.settings.set_default_chosen}
                />
            </Show>
            <Show when={has_default_push() && is_organization_admin(state)}>
                <DefaultPushNotificationsField
                    checked={props.settings.default_push()}
                    on_change={props.settings.set_default_push}
                />
            </Show>
            <Show when={has_folders()}>
                <ChannelFolderField
                    id={folder_field_id}
                    folder_id={props.settings.folder_id()}
                    saved_folder_id={null}
                    on_change={props.settings.set_folder_id}
                />
            </Show>
            <Show when={has_code_language()}>
                <CodeLanguageField
                    id={code_language_id}
                    value={props.settings.code_language()}
                    on_change={props.settings.set_code_language}
                />
            </Show>
            <CreateChannelPermissions
                permissions={props.settings.permissions()}
                on_text_change={(name, has_text) => {
                    props.on_text_change(name)(has_text);
                }}
                is_private={props.settings.privacy() === "private"}
                history_public={props.settings.is_history_public()}
                on_change={(changes) => {
                    props.settings.change_permissions(changes);
                    props.on_permissions_change();
                }}
            />
        </>
    );
}
