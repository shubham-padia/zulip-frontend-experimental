// A channel's settings, beside the list of the Channels overlay, as
// zulip/zulip's web/src/stream_edit.ts with
// web/templates/stream_settings/stream_settings.hbs and
// selected_stream_title.hbs (Apache-2.0): the channel's name with
// buttons to open it, subscribe, edit it and archive it, and its General,
// Personal, Subscribers and Permissions tabs.

import "../settings/settings_overlay.css";
import "../settings/settings_table.css";
import "./channel_settings.css";

import type {JSX} from "@solidjs/web";
import {For, Match, Show, Switch, createMemo, createSignal, onCleanup} from "solid-js";

import {archive_channel, update_channel} from "../api/channels.ts";
import {error_text} from "../api/error_text.ts";
import {ButtonLink} from "../controls/button.tsx";
import {$t} from "../i18n.ts";
import {ArchiveIcon, CheckIcon, EditIcon, MoreVerticalIcon, UnarchiveIcon} from "../icons.tsx";
import {SegmentedLinks} from "../layout/segmented_tabs.tsx";
import {narrow_to_hash} from "../narrow_url.ts";
import {Popover, PopoverMenuItem} from "../popovers/popover.tsx";
import {RenderedText} from "../rendered_markdown/rendered_text.tsx";
import {SettingsDialog} from "../settings/controls/settings_dialog.tsx";
import {KeptChangesContext, create_kept_changes} from "../settings/pending_changes.tsx";
import {SettingsBanner, SettingsButton} from "../settings/settings_controls.tsx";
import {use_app} from "../state/app_context.ts";
import {is_subscribed_channel} from "../state/initial_state.ts";
import {make_narrow_url_context} from "../state/narrow_url_context.ts";
import {can_administer_channel} from "../state/permissions.ts";
import type {Channel, ChannelInfo} from "../state/types.ts";
import {$t_jsx} from "../t_jsx.tsx";

import {ChannelGeneralTab} from "./channel_general_tab.tsx";
import {ChannelPeople} from "./channel_people.tsx";
import {
    can_archive_channel,
    can_change_permissions_requiring_metadata_access,
    can_preview_channel,
    can_toggle_subscription,
    has_metadata_access,
    would_lose_access,
} from "./channel_permissions.ts";
import {ChannelPermissionsTab} from "./channel_permissions_tab.tsx";
import {ChannelPersonalTab} from "./channel_personal_tab.tsx";
import {channel_announcement_roles} from "./channel_settings_data.ts";
import {ChannelSubscribersTab} from "./channel_subscribers_tab.tsx";
import {ChannelTile} from "./channel_tile.tsx";
import type {ChannelSettingsTab} from "./channels_route.ts";
import {channels_settings_edit_url} from "./channels_route.ts";
import {
    set_unsubscribed_created_channel_id,
    unsubscribed_created_channel_id,
} from "./created_channel.ts";
import {EditChannelDialog} from "./edit_channel_dialog.tsx";
import {UnsubscribeDialog} from "./unsubscribe_dialog.tsx";

// The tab a channel row opens: the last one the user chose, which
// starts as "Personal", as the web app's stream_edit_toggler.
const [remembered_tab, set_remembered_tab] = createSignal<ChannelSettingsTab>("personal");
export {remembered_tab};

export function remember_channel_settings_tab(tab: ChannelSettingsTab): void {
    set_remembered_tab(tab);
}

type Dialog =
    "edit_name" | "edit_description" | "archive" | "unarchive" | "unsubscribe" | undefined;

// The tab shown, and the tabs that are disabled: "Personal" for
// channels the user is not subscribed to or that are archived, and
// "Subscribers" for those whose subscribers they may not see.
function shown_tab(
    tab: ChannelSettingsTab,
    disabled: ReadonlySet<ChannelSettingsTab>,
): ChannelSettingsTab {
    return disabled.has(tab) ? "general" : tab;
}

// As the web app's stream_creation_confirmation_banner.hbs, until the
// user goes elsewhere.
function ChannelCreatedBanner(props: {channel_name: string; url: string}): JSX.Element {
    onCleanup(() => {
        set_unsubscribed_created_channel_id(undefined);
    });
    return (
        <div class="channel-settings-created">
            <SettingsBanner variant="success">
                {$t_jsx(
                    {defaultMessage: "Channel <z-link>#{channel_name}</z-link> created!"},
                    {
                        channel_name: props.channel_name,
                        "z-link": (chunks) => <a href={props.url}>{chunks}</a>,
                    },
                )}
            </SettingsBanner>
        </div>
    );
}

export function ChannelSettingsPane(props: {
    channel: ChannelInfo | Channel;
    tab: ChannelSettingsTab;
}): JSX.Element {
    const {state, actions, account} = use_app();
    const [dialog, set_dialog] = createSignal<Dialog>();
    const [pending_subscription, set_pending_subscription] = createSignal(false);
    const [error, set_error] = createSignal<string>();
    const kept_changes = create_kept_changes();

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
    const subscribers_url = (): string | undefined =>
        disabled_tabs().has("subscribers")
            ? undefined
            : channels_settings_edit_url(props.channel, "subscribers");
    const can_edit = (): boolean =>
        can_change_permissions_requiring_metadata_access(state, props.channel);
    const can_unarchive = (): boolean =>
        props.channel.is_archived && can_administer_channel(state, props.channel);
    const has_menu = (): boolean =>
        can_edit() || can_archive_channel(state, props.channel) || can_unarchive();
    const [menu_anchor, set_menu_anchor] = createSignal<HTMLElement>();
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
            set_error(error_text(request_error));
        } finally {
            set_pending_subscription(false);
        }
    }

    // As the web app's sub_or_unsub, unsubscribing asks first when the
    // user could not subscribe again.
    const can_toggle = (): boolean => can_toggle_subscription(state, props.channel);
    const subscribe_tooltip = (): string => {
        if (!can_toggle()) {
            return $t({
                defaultMessage: "You do not have permission to subscribe to this channel.",
            });
        }
        return subscribed()
            ? $t({defaultMessage: "Unsubscribe from this channel"})
            : $t({defaultMessage: "Subscribe to this channel"});
    };
    function on_subscription_button(): void {
        if (subscribed() && would_lose_access(state, props.channel)) {
            set_dialog("unsubscribe");
            return;
        }
        void toggle_subscription();
    }

    return (
        <div class="channel-settings">
            <div class="channel-settings-header">
                <ChannelTile class="channel-settings-tile" channel={props.channel} />
                <div class="channel-settings-heading">
                    <h3 dir="auto" class="channel-settings-title-name">
                        {props.channel.name}
                    </h3>
                    <Show when={props.channel.rendered_description !== ""}>
                        <RenderedText
                            class="channel-settings-description"
                            html={props.channel.rendered_description}
                        />
                    </Show>
                </div>
            </div>
            <div class="channel-settings-title-buttons">
                <Show when={can_preview_channel(state, props.channel)}>
                    <ButtonLink
                        variant={subscribed() ? "primary" : "secondary"}
                        class="channel-settings-view-button"
                        href={narrow_url()}
                        data-tooltip={$t({defaultMessage: "View channel"})}
                        data-tooltip-hotkey="Shift V"
                    >
                        {$t({defaultMessage: "Open channel"})}
                    </ButtonLink>
                </Show>
                <SettingsButton
                    variant={subscribed() ? "neutral" : "brand"}
                    class="channel-settings-subscribe-button"
                    disabled={pending_subscription() || !can_toggle()}
                    tooltip={subscribe_tooltip()}
                    tooltip_hotkey={can_toggle() ? "Shift S" : undefined}
                    {...(subscribed() && {
                        icon: <CheckIcon class="channel-settings-button-icon" />,
                    })}
                    on_click={on_subscription_button}
                >
                    {subscribed()
                        ? $t({defaultMessage: "Subscribed"})
                        : $t({defaultMessage: "Subscribe"})}
                </SettingsButton>
                <Show when={has_menu()}>
                    <button
                        type="button"
                        class="channel-settings-menu-button"
                        aria-label={$t({defaultMessage: "Actions"})}
                        data-tooltip={$t({defaultMessage: "Actions"})}
                        aria-haspopup="menu"
                        aria-expanded={menu_anchor() === undefined ? "false" : "true"}
                        onClick={(event) => {
                            const button = event.currentTarget;
                            set_menu_anchor((current) =>
                                current === undefined ? button : undefined,
                            );
                        }}
                    >
                        <MoreVerticalIcon class="channel-settings-button-icon" />
                    </button>
                </Show>
                <ChannelPeople
                    channel={props.channel}
                    list_url={subscribers_url()}
                    on_open={() => {
                        remember_channel_settings_tab("subscribers");
                    }}
                />
            </div>
            <Show when={menu_anchor()}>
                {(anchor) => (
                    <Popover
                        anchor={anchor()}
                        placement="bottom-end"
                        label={$t({defaultMessage: "Actions"})}
                        role="menu"
                        class="channel-settings-menu"
                        on_close={() => {
                            set_menu_anchor(undefined);
                        }}
                    >
                        <Show when={can_edit()}>
                            <PopoverMenuItem
                                class="channel-settings-edit-button"
                                icon={<EditIcon class="popover-menu-item-icon" />}
                                label={$t({defaultMessage: "Edit channel name and description"})}
                                on_click={() => {
                                    set_dialog("edit_name");
                                }}
                            />
                        </Show>
                        <Show when={can_archive_channel(state, props.channel)}>
                            <PopoverMenuItem
                                class="channel-settings-archive-button"
                                icon={<ArchiveIcon class="popover-menu-item-icon" />}
                                label={$t({defaultMessage: "Archive channel"})}
                                danger
                                on_click={() => {
                                    set_dialog("archive");
                                }}
                            />
                        </Show>
                        <Show when={can_unarchive()}>
                            <PopoverMenuItem
                                class="channel-settings-unarchive-button"
                                icon={<UnarchiveIcon class="popover-menu-item-icon" />}
                                label={$t({defaultMessage: "Unarchive channel"})}
                                on_click={() => {
                                    set_dialog("unarchive");
                                }}
                            />
                        </Show>
                    </Popover>
                )}
            </Show>
            <Show when={error()}>
                {(message) => (
                    <p class="channel-settings-error" role="alert">
                        {message()}
                    </p>
                )}
            </Show>
            <Show when={unsubscribed_created_channel_id() === props.channel.stream_id}>
                <ChannelCreatedBanner channel_name={props.channel.name} url={narrow_url()} />
            </Show>
            <SegmentedLinks
                class="channel-settings-tabs"
                label={$t({defaultMessage: "Channel settings"})}
                value={tab()}
                tabs={tabs().map((item) => ({
                    key: item.tab,
                    label: item.label,
                    href: channels_settings_edit_url(props.channel, item.tab),
                    disabled: disabled_tabs().has(item.tab),
                }))}
                on_click={remember_channel_settings_tab}
            />
            <div class="channel-settings-content">
                <KeptChangesContext value={kept_changes}>
                    <Switch>
                        <Match when={tab() === "general"}>
                            <ChannelGeneralTab
                                channel={props.channel}
                                on_edit={() => {
                                    set_dialog("edit_description");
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
                </KeptChangesContext>
            </div>
            <Switch>
                <Match when={dialog() === "edit_name" || dialog() === "edit_description"}>
                    <EditChannelDialog
                        channel={props.channel}
                        focus={dialog() === "edit_name" ? "name" : "description"}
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
                        help_url="/help/archive-a-channel"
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
                    <UnsubscribeDialog
                        channel={props.channel}
                        on_submit={async () =>
                            actions.unsubscribe_from_channel(props.channel.stream_id)
                        }
                        on_close={() => {
                            set_dialog(undefined);
                        }}
                    />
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
