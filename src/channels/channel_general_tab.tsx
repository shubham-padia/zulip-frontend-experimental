// The "General" tab of a channel's settings, as zulip/zulip's
// web/templates/stream_settings/stream_settings.hbs (Apache-2.0):
// the channel's description, who created it and when, its id, and
// its folder, and its email address.

import type {JSX} from "@solidjs/web";
import {Show, createMemo, createSignal} from "solid-js";
import * as z from "zod/mini";

import {update_channel} from "../api/channels.ts";
import {$t, intl} from "../i18n.ts";
import {CreateFolderDialog} from "../settings/sections/channel_folders.tsx";
import {
    HelpLink,
    SaveDiscardButtons,
    SettingsButton,
    SettingsField,
    SettingsSelect,
    SettingsSubsection,
    create_pending_changes,
} from "../settings/settings_controls.tsx";
import {is_organization_admin} from "../settings/settings_permissions.ts";
import {use_app} from "../state/app_context.ts";
import {can_post_messages_in_channel} from "../state/message_permissions.ts";
import type {ChannelInfo} from "../state/types.ts";

import {ChannelDescription} from "./channel_description.tsx";
import {ChannelEmailDialog} from "./channel_email_dialog.tsx";
import {can_administer_channel} from "./channel_permissions.ts";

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
    const has_folders_feature = (): boolean => state.realm.zulip_feature_level >= 389;
    const [creating_folder, set_creating_folder] = createSignal(false);

    // Folders by their order, with the channel's own folder even if it
    // is archived.
    const folder_options = createMemo(() => [
        {value: "", label: $t({defaultMessage: "None"})},
        ...Object.values(state.channel_folders)
            .filter((folder) => !folder.is_archived || folder.id === props.channel.folder_id)
            .toSorted((a, b) => a.order - b.order)
            .map((folder) => ({value: String(folder.id), label: folder.name})),
    ]);
    const server_folder = (): string =>
        props.channel.folder_id === null ? "" : String(props.channel.folder_id);
    const folder = (): string => pending.value("folder_id", server_folder, z.string());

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
                                const folder_id = changes["folder_id"];
                                await update_channel(account, props.channel.stream_id, {
                                    folder_id:
                                        typeof folder_id === "string" && folder_id !== ""
                                            ? Number(folder_id)
                                            : null,
                                });
                            }}
                        />
                    }
                >
                    <Show when={has_folders_feature()}>
                        <Show
                            when={is_organization_admin(state) || folder_options().length > 1}
                            fallback={
                                <p class="channel-settings-no-folders">
                                    {$t({
                                        defaultMessage:
                                            "There are no channel folders configured in this organization.",
                                    })}{" "}
                                    <HelpLink url="/help/channel-folders" />
                                </p>
                            }
                        >
                            <SettingsField
                                label={$t({defaultMessage: "Channel folder"})}
                                for_id="channel_folder_id"
                                help_url="/help/channel-folders"
                            >
                                <div class="channel-settings-folder-row">
                                    <SettingsSelect
                                        id="channel_folder_id"
                                        value={folder()}
                                        options={folder_options()}
                                        disabled={!may_edit()}
                                        on_change={(value) => {
                                            pending.set("folder_id", value, server_folder());
                                        }}
                                    />
                                    <Show when={is_organization_admin(state)}>
                                        <SettingsButton
                                            variant="neutral"
                                            on_click={() => {
                                                set_creating_folder(true);
                                            }}
                                        >
                                            {$t({defaultMessage: "Create new folder"})}
                                        </SettingsButton>
                                    </Show>
                                </div>
                            </SettingsField>
                            <Show when={creating_folder()}>
                                <CreateFolderDialog
                                    on_close={() => {
                                        set_creating_folder(false);
                                    }}
                                    on_created={(folder_id) => {
                                        pending.set(
                                            "folder_id",
                                            String(folder_id),
                                            server_folder(),
                                        );
                                    }}
                                />
                            </Show>
                        </Show>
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
