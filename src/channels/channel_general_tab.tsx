// The "General" tab of a channel's settings, as zulip/zulip's
// web/templates/stream_settings/stream_settings.hbs (Apache-2.0):
// the channel's description, who created it and when, its id, its
// folder, whether new subscribers get mobile notifications, the
// language of its code blocks, and its email address.

import type {JSX} from "@solidjs/web";
import {Show, createSignal} from "solid-js";
import * as z from "zod/mini";

import {update_channel} from "../api/channels.ts";
import {$t, intl} from "../i18n.ts";
import {CodeLanguageField} from "../settings/sections/code_language_field.tsx";
import {
    SaveDiscardButtons,
    SettingsButton,
    SettingsField,
    SettingsSubsection,
    create_pending_changes,
} from "../settings/settings_controls.tsx";
import {use_app} from "../state/app_context.ts";
import {can_post_messages_in_channel} from "../state/message_permissions.ts";
import {can_administer_channel} from "../state/permissions.ts";
import type {ChannelInfo} from "../state/types.ts";

import {ChannelDescription} from "./channel_description.tsx";
import {ChannelEmailDialog} from "./channel_email_dialog.tsx";
import {ChannelFolderField, channel_folders_feature_level} from "./channel_folder_field.tsx";
import {
    channel_code_language_feature_level,
    channel_default_push_feature_level,
} from "./channel_settings_data.ts";
import {DefaultPushNotificationsField} from "./default_push_notifications_field.tsx";

export function ChannelGeneralTab(props: {channel: ChannelInfo; on_edit: () => void}): JSX.Element {
    const {state, account} = use_app();
    const pending = create_pending_changes();

    const creator = (): string | undefined =>
        props.channel.creator_id === null
            ? undefined
            : state.users[props.channel.creator_id]?.full_name;
    const date_created = (): string =>
        intl.formatDate(new Date(props.channel.date_created * 1000), {
            month: "short",
            day: "numeric",
            year: "numeric",
        });
    const may_edit = (): boolean => can_administer_channel(state, props.channel);
    // As stream_ui_updates.update_channel_email_section: only users
    // who may post in the channel may get its address.
    const may_email = (): boolean =>
        state.realm.zulip_feature_level >= 226 &&
        can_post_messages_in_channel(state, props.channel);
    const [email_open, set_email_open] = createSignal(false);
    const has_folders_feature = (): boolean =>
        state.realm.zulip_feature_level >= channel_folders_feature_level;
    const server_folder = (): number | null => props.channel.folder_id;
    const folder = (): number | null =>
        pending.value("folder_id", server_folder, z.nullable(z.number()));
    const has_default_push = (): boolean =>
        state.realm.zulip_feature_level >= channel_default_push_feature_level;
    const server_default_push = (): boolean => props.channel.default_push_notifications ?? false;
    const default_push = (): boolean =>
        pending.value("default_push_notifications", server_default_push, z.boolean());
    const has_code_language = (): boolean =>
        state.realm.zulip_feature_level >= channel_code_language_feature_level;
    const server_code_language = (): string => props.channel.default_code_block_language;
    const code_language = (): string =>
        pending.value("default_code_block_language", server_code_language, z.string());

    return (
        <>
            <SettingsSubsection>
                <div class="channel-settings-description-row">
                    <Show
                        when={props.channel.rendered_description !== ""}
                        fallback={
                            <p class="channel-settings-no-description">
                                {$t({
                                    defaultMessage: "This channel does not yet have a description.",
                                })}
                            </p>
                        }
                    >
                        <ChannelDescription
                            class="channel-settings-description"
                            rendered_description={props.channel.rendered_description}
                        />
                    </Show>
                    <Show when={may_edit()}>
                        <SettingsButton variant="neutral" size="compact" on_click={props.on_edit}>
                            {$t({defaultMessage: "Edit"})}
                        </SettingsButton>
                    </Show>
                </div>
                <p class="channel-settings-creation">
                    <Show
                        when={creator()}
                        fallback={$t(
                            {defaultMessage: "Created on {date}."},
                            {date: date_created()},
                        )}
                    >
                        {(name) => (
                            <>
                                {$t(
                                    {defaultMessage: "Created by {name} on {date}."},
                                    {name: name(), date: date_created()},
                                )}
                            </>
                        )}
                    </Show>{" "}
                    {$t(
                        {defaultMessage: "Channel ID: {channel_id}."},
                        {channel_id: props.channel.stream_id},
                    )}
                </p>
            </SettingsSubsection>
            <Show when={has_folders_feature() || may_email()}>
                <SettingsSubsection
                    title={$t({defaultMessage: "Settings"})}
                    status={
                        <SaveDiscardButtons
                            pending={pending}
                            on_save={async (changes) => {
                                await update_channel(account, props.channel.stream_id, changes);
                            }}
                        />
                    }
                >
                    <Show when={has_folders_feature()}>
                        <ChannelFolderField
                            id="channel_folder_id"
                            folder_id={folder()}
                            saved_folder_id={server_folder()}
                            disabled={!may_edit()}
                            on_change={(folder_id) => {
                                pending.set("folder_id", folder_id, server_folder());
                            }}
                        />
                    </Show>
                    <Show when={has_default_push()}>
                        <DefaultPushNotificationsField
                            checked={default_push()}
                            on_change={(checked) => {
                                pending.set(
                                    "default_push_notifications",
                                    checked,
                                    server_default_push(),
                                );
                            }}
                        />
                    </Show>
                    <Show when={has_code_language()}>
                        <CodeLanguageField
                            id="channel_default_code_block_language"
                            value={code_language()}
                            disabled={!may_edit()}
                            on_change={(language) => {
                                pending.set(
                                    "default_code_block_language",
                                    language,
                                    server_code_language(),
                                );
                            }}
                        />
                    </Show>
                    <Show when={may_email()}>
                        <SettingsField
                            label={$t({defaultMessage: "Email address"})}
                            help_url="/help/message-a-channel-by-email"
                        >
                            <div>
                                <SettingsButton
                                    variant="neutral"
                                    on_click={() => {
                                        set_email_open(true);
                                    }}
                                >
                                    {$t({defaultMessage: "Generate email address"})}
                                </SettingsButton>
                            </div>
                        </SettingsField>
                    </Show>
                </SettingsSubsection>
            </Show>
            <Show when={email_open()}>
                <ChannelEmailDialog
                    channel={props.channel}
                    on_close={() => {
                        set_email_open(false);
                    }}
                />
            </Show>
        </>
    );
}
