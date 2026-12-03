// A channel's settings, beside the list of the Channels overlay, as
// zulip/zulip's web/src/stream_edit.ts with
// web/templates/stream_settings/stream_settings.hbs and
// selected_stream_title.hbs (Apache-2.0): the channel's name with
// buttons to subscribe, view it and archive it, and its General,
// Personal, Subscribers and Permissions tabs, in the look of the
// "Tidy" settings.

import "../settings/settings_overlay.css";
import "../settings/settings_table.css";
import "./channel_settings.css";

import type {JSX} from "@solidjs/web";
import {For, Match, Show, Switch, createMemo, createSignal} from "solid-js";

import {archive_channel, update_channel} from "../api/channels.ts";
import {ApiError} from "../api/client.ts";
import {$t} from "../i18n.ts";
import {ArchiveIcon, ChannelIcon, EditIcon, EyeIcon, UnarchiveIcon} from "../icons.tsx";
import {narrow_to_hash} from "../narrow_url.ts";
import {SettingsDialog} from "../settings/controls/settings_dialog.tsx";
import {SettingsButton, SettingsField} from "../settings/settings_controls.tsx";
import {use_app} from "../state/app_context.ts";
import {is_subscribed_channel} from "../state/initial_state.ts";
import {make_narrow_url_context} from "../state/narrow_url_context.ts";
import type {Channel, ChannelInfo} from "../state/types.ts";

import {ChannelGeneralTab} from "./channel_general_tab.tsx";
import {
    can_administer_channel,
    can_archive_channel,
    can_change_permissions_requiring_metadata_access,
    can_preview_channel,
    can_toggle_subscription,
    has_content_access,
    has_metadata_access,
} from "./channel_permissions.ts";
import {ChannelPermissionsTab} from "./channel_permissions_tab.tsx";
import {ChannelPersonalTab} from "./channel_personal_tab.tsx";
import {channel_announcement_roles} from "./channel_settings_data.ts";
import {ChannelSubscribersTab} from "./channel_subscribers_tab.tsx";
import type {ChannelSettingsTab} from "./channels_route.ts";
import {channel_settings_hash} from "./channels_route.ts";

// The tab a channel row opens: the last one the user chose, which
// starts as "Personal", as the web app's stream_edit_toggler.
const [remembered_tab, set_remembered_tab] = createSignal<ChannelSettingsTab>("personal");
export {remembered_tab};

export function remember_channel_settings_tab(tab: ChannelSettingsTab): void {
    set_remembered_tab(tab);
}

type Dialog = "edit" | "archive" | "unarchive" | "unsubscribe" | undefined;

// The tab shown, and the tabs that are disabled: "Personal" for
// channels the user is not subscribed to or that are archived, and
// "Subscribers" for those whose subscribers they may not see.
function shown_tab(
    tab: ChannelSettingsTab,
    disabled: ReadonlySet<ChannelSettingsTab>,
): ChannelSettingsTab {
    return disabled.has(tab) ? "general" : tab;
}

export function ChannelSettingsPane(props: {
    channel: ChannelInfo | Channel;
    tab: ChannelSettingsTab;
}): JSX.Element {
    const {state, actions, account} = use_app();
    const [dialog, set_dialog] = createSignal<Dialog>();
    const [pending_subscription, set_pending_subscription] = createSignal(false);
    const [error, set_error] = createSignal<string>();

    const subscribed = (): boolean => is_subscribed_channel(props.channel);
    const disabled_tabs = createMemo(() => {
        const disabled = new Set<ChannelSettingsTab>();
        if (!subscribed() || props.channel.is_archived) {
            disabled.add("personal");
        }
        if (!has_metadata_access(state, props.channel)) {
            disabled.add("subscribers");
        }
        return disabled;
    });
    const tab = (): ChannelSettingsTab => shown_tab(props.tab, disabled_tabs());
    const tabs = (): {tab: ChannelSettingsTab; label: string}[] => [
        {tab: "general", label: $t({defaultMessage: "General"})},
        {tab: "personal", label: $t({defaultMessage: "Personal"})},
        {tab: "subscribers", label: $t({defaultMessage: "Subscribers"})},
        {tab: "permissions", label: $t({defaultMessage: "Permissions"})},
    ];

    const narrow_url = (): string =>
        narrow_to_hash(
            {kind: "channel", channel_id: props.channel.stream_id},
            make_narrow_url_context(state),
        );

    async function toggle_subscription(): Promise<void> {
        set_error(undefined);
        set_pending_subscription(true);
        try {
            await (subscribed()
                ? actions.unsubscribe_from_channel(props.channel.stream_id)
                : actions.subscribe_to_channel(props.channel.stream_id));
        } catch (request_error) {
            set_error(
                request_error instanceof ApiError
                    ? request_error.message
                    : $t({defaultMessage: "Could not reach the Zulip server."}),
            );
        } finally {
            set_pending_subscription(false);
        }
    }

    // As the web app's sub_or_unsub, leaving a private channel asks
    // first, unless the user may subscribe again.
    function on_subscription_button(): void {
        if (
            subscribed() &&
            props.channel.invite_only &&
            !has_content_access(state, {...props.channel, invite_only: true})
        ) {
            set_dialog("unsubscribe");
            return;
        }
        void toggle_subscription();
    }

    return (
        <div class="channel-settings">
            <div class="channel-settings-title-row">
                <a
                    class="channel-settings-title"
                    href={narrow_url()}
                    data-tooltip={$t({defaultMessage: "View channel"})}
                >
                    <ChannelIcon class="channel-settings-title-icon" channel={props.channel} />
                    <span class="channel-settings-title-name">{props.channel.name}</span>
                </a>
                <Show when={can_change_permissions_requiring_metadata_access(state, props.channel)}>
                    <button
                        type="button"
                        class="settings-icon-button channel-settings-edit-button"
                        aria-label={$t({defaultMessage: "Edit channel name and description"})}
                        data-tooltip={$t({defaultMessage: "Edit channel name and description"})}
                        onClick={() => {
                            set_dialog("edit");
                        }}
                    >
                        <EditIcon class="channel-settings-button-icon" />
                    </button>
                </Show>
                <div class="channel-settings-title-buttons">
                    <SettingsButton
                        variant={subscribed() ? "neutral" : "brand"}
                        class="channel-settings-subscribe-button"
                        disabled={
                            pending_subscription() || !can_toggle_subscription(state, props.channel)
                        }
                        on_click={on_subscription_button}
                    >
                        {subscribed()
                            ? $t({defaultMessage: "Unsubscribe"})
                            : $t({defaultMessage: "Subscribe"})}
                    </SettingsButton>
                    <Show when={can_preview_channel(state, props.channel)}>
                        <a
                            class="settings-button settings-button-neutral channel-settings-view-button"
                            href={narrow_url()}
                            aria-label={$t({defaultMessage: "View channel"})}
                            data-tooltip={$t({defaultMessage: "View channel"})}
                        >
                            <EyeIcon class="channel-settings-button-icon" />
                        </a>
                    </Show>
                    <Show when={can_archive_channel(state, props.channel)}>
                        <button
                            type="button"
                            class="settings-icon-button channel-settings-archive-button"
                            aria-label={$t({defaultMessage: "Archive channel"})}
                            data-tooltip={$t({defaultMessage: "Archive channel"})}
                            onClick={() => {
                                set_dialog("archive");
                            }}
                        >
                            <ArchiveIcon class="channel-settings-button-icon" />
                        </button>
                    </Show>
                    <Show
                        when={
                            props.channel.is_archived &&
                            can_administer_channel(state, props.channel)
                        }
                    >
                        <button
                            type="button"
                            class="settings-icon-button channel-settings-unarchive-button"
                            aria-label={$t({defaultMessage: "Unarchive channel"})}
                            data-tooltip={$t({defaultMessage: "Unarchive channel"})}
                            onClick={() => {
                                set_dialog("unarchive");
                            }}
                        >
                            <UnarchiveIcon class="channel-settings-button-icon" />
                        </button>
                    </Show>
                </div>
            </div>
            <Show when={error()}>
                {(message) => (
                    <p class="channel-settings-error" role="alert">
                        {message()}
                    </p>
                )}
            </Show>
            <nav
                class="settings-tabs channel-settings-tabs"
                aria-label={$t({defaultMessage: "Channel settings"})}
            >
                <For each={tabs()}>
                    {(item) => (
                        <Show
                            when={!disabled_tabs().has(item.tab)}
                            fallback={
                                <span
                                    class="settings-tab channel-settings-tab-disabled"
                                    aria-disabled="true"
                                >
                                    {item.label}
                                </span>
                            }
                        >
                            <a
                                class={[
                                    "settings-tab",
                                    {"settings-tab-selected": item.tab === tab()},
                                ]}
                                href={channel_settings_hash(props.channel, item.tab)}
                                aria-current={item.tab === tab() ? "page" : undefined}
                                onClick={() => {
                                    remember_channel_settings_tab(item.tab);
                                }}
                            >
                                {item.label}
                            </a>
                        </Show>
                    )}
                </For>
            </nav>
            <div class="channel-settings-content">
                <Switch>
                    <Match when={tab() === "general"}>
                        <ChannelGeneralTab
                            channel={props.channel}
                            on_edit={() => {
                                set_dialog("edit");
                            }}
                        />
                    </Match>
                    <Match
                        when={
                            tab() === "personal" &&
                            is_subscribed_channel(props.channel) &&
                            props.channel
                        }
                    >
                        {(channel) => <ChannelPersonalTab channel={channel()} />}
                    </Match>
                    <Match when={tab() === "subscribers"}>
                        <ChannelSubscribersTab channel={props.channel} />
                    </Match>
                    <Match when={tab() === "permissions"}>
                        <ChannelPermissionsTab channel={props.channel} />
                    </Match>
                </Switch>
            </div>
            <Switch>
                <Match when={dialog() === "edit"}>
                    <EditChannelDialog
                        channel={props.channel}
                        on_close={() => {
                            set_dialog(undefined);
                        }}
                    />
                </Match>
                <Match when={dialog() === "archive"}>
                    <SettingsDialog
                        title={$t(
                            {defaultMessage: "Archive #{channel_name}?"},
                            {channel_name: props.channel.name},
                        )}
                        submit_label={$t({defaultMessage: "Confirm"})}
                        submit_variant="danger"
                        on_submit={async () => archive_channel(account, props.channel.stream_id)}
                        on_close={() => {
                            set_dialog(undefined);
                        }}
                    >
                        <ArchiveChannelText channel_id={props.channel.stream_id} />
                    </SettingsDialog>
                </Match>
                <Match when={dialog() === "unarchive"}>
                    <SettingsDialog
                        title={$t(
                            {defaultMessage: "Unarchive #{channel_name}?"},
                            {channel_name: props.channel.name},
                        )}
                        submit_label={$t({defaultMessage: "Confirm"})}
                        on_submit={async () =>
                            update_channel(account, props.channel.stream_id, {is_archived: false})
                        }
                        on_close={() => {
                            set_dialog(undefined);
                        }}
                    >
                        <p>{$t({defaultMessage: "Unarchiving this channel will:"})}</p>
                        <ul>
                            <li>
                                {$t({
                                    defaultMessage:
                                        "Make it appear in the left sidebar for all subscribers.",
                                })}
                            </li>
                            <li>
                                {$t({
                                    defaultMessage: "Allow sending new messages to this channel.",
                                })}
                            </li>
                            <li>
                                {$t({
                                    defaultMessage:
                                        "Allow messages in this channel to be edited, deleted, or moved.",
                                })}
                            </li>
                        </ul>
                    </SettingsDialog>
                </Match>
                <Match when={dialog() === "unsubscribe"}>
                    <SettingsDialog
                        title={$t(
                            {defaultMessage: "Unsubscribe from #{channel_name}?"},
                            {channel_name: props.channel.name},
                        )}
                        submit_label={$t({defaultMessage: "Unsubscribe"})}
                        submit_variant="danger"
                        on_submit={async () => {
                            await actions.unsubscribe_from_channel(props.channel.stream_id);
                        }}
                        on_close={() => {
                            set_dialog(undefined);
                        }}
                    >
                        <p>
                            {$t({
                                defaultMessage:
                                    "Once you leave this channel, you will not be able to rejoin.",
                            })}
                        </p>
                    </SettingsDialog>
                </Match>
            </Switch>
        </div>
    );
}

// What archiving a channel does, as the web app's
// confirm_deactivate_stream.hbs.
function ArchiveChannelText(props: {channel_id: number}): JSX.Element {
    const {state} = use_app();
    const roles = createMemo(() => channel_announcement_roles(state, props.channel_id));
    const role_label = (role: string): string => {
        switch (role) {
            case "moderation_request":
                return $t({defaultMessage: "Moderation requests"});
            case "new_stream":
                return $t({defaultMessage: "New channel announcements"});
            case "signup":
                return $t({defaultMessage: "New user announcements"});
        }
        return $t({defaultMessage: "Zulip update announcements"});
    };
    return (
        <>
            <p>{$t({defaultMessage: "Archiving this channel will:"})}</p>
            <ul>
                <li>{$t({defaultMessage: "Remove it from the left sidebar for all users."})}</li>
                <li>
                    {$t({defaultMessage: "Prevent new messages from being sent to this channel."})}
                </li>
                <li>
                    {$t({
                        defaultMessage:
                            "Prevent messages in this channel from being edited, deleted, or moved.",
                    })}
                </li>
                <Show when={roles().length > 0}>
                    <li>
                        {$t({
                            defaultMessage:
                                "Disable announcements that are currently sent to this channel:",
                        })}
                        <ul>
                            <For each={roles()}>{(role) => <li>{role_label(role)}</li>}</For>
                        </ul>
                    </li>
                </Show>
            </ul>
            <p>
                {$t({
                    defaultMessage:
                        "Users can still search for messages in archived channels. You can always unarchive this channel.",
                })}
            </p>
        </>
    );
}

// The dialog to change a channel's name and description, as the web
// app's change_stream_info_modal.hbs. Descriptions are one line, so
// Enter saves.
function EditChannelDialog(props: {channel: ChannelInfo; on_close: () => void}): JSX.Element {
    const {state, account} = use_app();
    const [name, set_name] = createSignal(props.channel.name);
    const [description, set_description] = createSignal(props.channel.description);
    const [name_error, set_name_error] = createSignal<string>();
    const changes = (): Record<string, string> => ({
        ...(name().trim() !== props.channel.name && {new_name: name().trim()}),
        ...(description().trim() !== props.channel.description && {
            description: description().trim(),
        }),
    });
    const title = (): string =>
        props.channel.is_archived
            ? $t(
                  {defaultMessage: "Edit #{channel_name} (archived)"},
                  {channel_name: props.channel.name},
              )
            : $t({defaultMessage: "Edit #{channel_name}"}, {channel_name: props.channel.name});
    return (
        <SettingsDialog
            title={title()}
            submit_label={$t({defaultMessage: "Save changes"})}
            submit_disabled={Object.keys(changes()).length === 0 || name().trim() === ""}
            on_submit={async () => {
                set_name_error(undefined);
                try {
                    await update_channel(account, props.channel.stream_id, changes());
                } catch (request_error) {
                    if (
                        request_error instanceof ApiError &&
                        request_error.code === "CHANNEL_ALREADY_EXISTS"
                    ) {
                        set_name_error(
                            $t({defaultMessage: "A channel with this name already exists."}),
                        );
                    }
                    throw request_error;
                }
            }}
            on_close={props.on_close}
        >
            <SettingsField label={$t({defaultMessage: "Channel name"})} for_id="change_stream_name">
                <input
                    id="change_stream_name"
                    class="settings-text-input channel-settings-dialog-input"
                    type="text"
                    value={name()}
                    maxlength={state.realm.max_stream_name_length}
                    onInput={(event) => {
                        set_name(event.currentTarget.value);
                    }}
                />
                <Show when={name_error()}>
                    {(message) => <p class="channel-settings-field-error">{message()}</p>}
                </Show>
            </SettingsField>
            <SettingsField
                label={$t({defaultMessage: "Description"})}
                for_id="change_stream_description"
                help_url="/help/change-the-channel-description"
            >
                <textarea
                    id="change_stream_description"
                    class="settings-textarea channel-settings-dialog-input"
                    rows={4}
                    value={description()}
                    maxlength={state.realm.max_stream_description_length}
                    onInput={(event) => {
                        set_description(event.currentTarget.value);
                    }}
                    onKeyDown={(event) => {
                        if (event.key === "Enter") {
                            event.preventDefault();
                        }
                    }}
                />
            </SettingsField>
        </SettingsDialog>
    );
}
