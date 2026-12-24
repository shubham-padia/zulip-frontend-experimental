// The settings of a new channel in the form that creates it, apart from
// its name and subscribers.

import type {JSX} from "@solidjs/web";
import {Show, createMemo, createUniqueId} from "solid-js";

import {TextArea, one_line_formats} from "../controls/text_area.tsx";
import {$t} from "../i18n.ts";
import {channel_folders_feature_level} from "../settings/api/channel_folders.ts";
import {SettingsCheckbox, SettingsField, SettingsSelect} from "../settings/settings_controls.tsx";
import {use_app} from "../state/app_context.ts";
import {is_organization_admin} from "../state/permissions.ts";

import {ChannelFolderField} from "./channel_folder_field.tsx";
import type {ChannelPrivacy} from "./channel_permissions.ts";
import {privacy_description, privacy_label} from "./channel_privacy_names.ts";
import {history_needs_topics_reason} from "./channel_setting_fields.tsx";
import {everyone_can_create_topics} from "./channel_settings_data.ts";
import type {NewChannelSettings} from "./new_channel_settings.ts";

export function NewChannelAccessFields(props: {settings: NewChannelSettings}): JSX.Element {
    const {state} = use_app();
    const privacy_id = createUniqueId();
    const options = createMemo(() =>
        props.settings.privacies().map((value) => ({value, label: privacy_label(value)})),
    );
    // The setting is missing on servers that do not have it.
    const history_needs_topics_permission = (): boolean => {
        const value = props.settings.permissions().group_settings["can_create_topic_group"];
        return value !== undefined && !everyone_can_create_topics(state, value);
    };
    return (
        <>
            <Show when={props.settings.privacy()}>
                {(privacy) => (
                    <SettingsField
                        class="create-channel-access"
                        label={$t({defaultMessage: "Who can access this channel"})}
                        for_id={privacy_id}
                        description={privacy_description(privacy())}
                        help_url="/help/channel-permissions"
                    >
                        <SettingsSelect
                            id={privacy_id}
                            value={privacy()}
                            options={options()}
                            on_change={(value) => {
                                const chosen = props.settings
                                    .privacies()
                                    .find((option: ChannelPrivacy) => option === value);
                                if (chosen !== undefined) {
                                    props.settings.choose_privacy(chosen);
                                }
                            }}
                        />
                    </SettingsField>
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
        </>
    );
}

export function NewChannelDescriptionField(props: {
    ref: (element: HTMLTextAreaElement) => void;
    settings: NewChannelSettings;
}): JSX.Element {
    const {state} = use_app();
    const id = createUniqueId();
    return (
        <div class="create-channel-field">
            <label class="create-channel-label" for={id}>
                {$t({defaultMessage: "Channel description"})}
            </label>
            <TextArea
                ref={(element) => {
                    props.ref(element);
                }}
                id={id}
                formats={one_line_formats}
                rows={2}
                maxlength={state.realm.max_stream_description_length}
                value={props.settings.description()}
                on_input={(value) => {
                    props.settings.set_description(value);
                }}
                // A description is one line, as when editing it.
                on_keydown={(event) => {
                    if (event.key === "Enter") {
                        event.preventDefault();
                    }
                }}
            />
        </div>
    );
}

export function NewChannelPlaceFields(props: {settings: NewChannelSettings}): JSX.Element {
    const {state} = use_app();
    const folder_field_id = createUniqueId();
    const has_folders = (): boolean =>
        state.realm.zulip_feature_level >= channel_folders_feature_level;
    return (
        <>
            <Show when={has_folders()}>
                <ChannelFolderField
                    id={folder_field_id}
                    folder_id={props.settings.folder_id()}
                    saved_folder_id={null}
                    on_change={props.settings.set_folder_id}
                />
            </Show>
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
        </>
    );
}
