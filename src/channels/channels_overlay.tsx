// The Channels overlay, at "#channels/...": every channel the user
// can see, to browse, subscribe to and leave, as the web app's
// stream_settings_ui.ts. It opens over the current view, which stays
// behind it, and closing it goes back to that view.

import "./channels_overlay.css";

import type {JSX} from "@solidjs/web";
import {Show, createEffect, createMemo, createSignal, createUniqueId} from "solid-js";

import {ButtonLink} from "../controls/button.tsx";
import {IconButton} from "../controls/icon_button.tsx";
import {$t} from "../i18n.ts";
import {CloseIcon, PlusIcon} from "../icons.tsx";
import {OverlayModal} from "../layout/overlay_modal.tsx";
import {create_overlay_hash} from "../routing/overlay_hash.ts";
import {use_app} from "../state/app_context.ts";
import {find_channel, is_subscribed_to} from "../state/channel_info.ts";
import {is_current_user_guest} from "../state/permissions.ts";
import type {AppState, ChannelInfo} from "../state/types.ts";

import {can_create_channels} from "./channel_permissions.ts";
import {ChannelSettingsPane} from "./channel_settings_pane.tsx";
import {ChannelList} from "./channels_list.tsx";
import type {ChannelsRoute} from "./channels_route.ts";
import {channels_tab_hash, new_channel_hash, parse_channels_hash} from "./channels_route.ts";
import {CreateChannelForm} from "./create_channel_form.tsx";
import {OverlayBackLink} from "./overlay_back_link.tsx";

// The right side of the overlay: the channel's settings, or what
// channels are for.
function SettingsPane(props: {route: ChannelsRoute}): JSX.Element {
    const {state} = use_app();
    const channel = (): ChannelInfo | undefined =>
        props.route.kind === "channel" ? find_channel(state, props.route.channel_id) : undefined;
    return (
        <Show
            when={channel()}
            fallback={
                <div class="channels-overlay-settings-empty">
                    <h3 class="channels-overlay-settings-empty-title">
                        {$t({defaultMessage: "Channel settings"})}
                    </h3>
                    <p class="channels-overlay-settings-empty-text">
                        {props.route.kind === "channel"
                            ? $t({
                                  defaultMessage:
                                      "This channel doesn't exist, or you are not allowed to view it.",
                              })
                            : $t({
                                  defaultMessage:
                                      "Channels organize conversations based on who needs to see them.",
                              })}{" "}
                        <a
                            href="/help/introduction-to-channels"
                            target="_blank"
                            rel="noopener noreferrer"
                        >
                            {$t({defaultMessage: "Learn more"})}
                        </a>
                    </p>
                    <Show when={!can_create_channels(state)}>
                        <p class="channels-overlay-settings-empty-text">
                            {$t({
                                defaultMessage: "You do not have permission to create channels.",
                            })}
                        </p>
                    </Show>
                </div>
            }
        >
            {(shown) => (
                // Another channel starts anew, without the unsaved
                // changes of this one.
                <Show when={shown().stream_id} keyed>
                    <ChannelSettingsPane
                        channel={shown()}
                        tab={props.route.kind === "channel" ? props.route.tab : "general"}
                    />
                </Show>
            )}
        </Show>
    );
}

function ChannelsDialog(props: {route: ChannelsRoute; on_close: () => void}): JSX.Element {
    const {state} = use_app();
    const title_id = createUniqueId();
    const can_create = (): boolean => can_create_channels(state);
    const is_creating = (): boolean => props.route.kind === "new" && can_create();
    const open_channel_id = (): number | undefined =>
        props.route.kind === "channel" ? props.route.channel_id : undefined;
    // Kept while a channel is created, as the web app does.
    const [filter, set_filter] = createSignal("");
    let dialog: HTMLDialogElement | undefined;
    return (
        <OverlayModal
            class={[
                "channels-overlay",
                {"channels-overlay-detail-open": open_channel_id() !== undefined},
            ]}
            labelled_by={title_id}
            on_open={(element) => {
                dialog = element;
            }}
            on_close={props.on_close}
        >
            <Show
                when={is_creating()}
                fallback={
                    <div class="channels-overlay-body">
                        <div class="channels-overlay-list-pane">
                            <header class="channels-overlay-header">
                                <h2 id={title_id} class="channels-overlay-title">
                                    {$t({defaultMessage: "Channels"})}
                                </h2>
                                <Show when={can_create()}>
                                    <ButtonLink
                                        variant="secondary"
                                        class="channels-overlay-create"
                                        data-tooltip={$t({defaultMessage: "Create new channel"})}
                                        data-tooltip-hotkey="N"
                                        href={new_channel_hash}
                                    >
                                        <PlusIcon class="channels-overlay-create-icon" />
                                        {$t({defaultMessage: "New channel"})}
                                    </ButtonLink>
                                </Show>
                            </header>
                            <ChannelList
                                route={props.route}
                                filter={filter()}
                                on_filter={set_filter}
                                dialog={() => dialog}
                            />
                        </div>
                        <div class="channels-overlay-settings-pane">
                            <Show when={open_channel_id()}>
                                {(channel_id) => (
                                    <OverlayBackLink
                                        href={channels_tab_hash(
                                            is_subscribed_to(state, channel_id())
                                                ? "subscribed"
                                                : "all",
                                        )}
                                        label={$t({defaultMessage: "Back"})}
                                    />
                                )}
                            </Show>
                            <SettingsPane route={props.route} />
                        </div>
                    </div>
                }
            >
                <div class="channels-overlay-panel">
                    <header class="channels-overlay-header">
                        <h2 id={title_id} class="channels-overlay-title">
                            {$t({defaultMessage: "Create channel"})}
                        </h2>
                    </header>
                    <CreateChannelForm
                        folder_id={props.route.kind === "new" ? props.route.folder_id : undefined}
                        // As the web app, what the user looked for
                        // and did not find names the new channel.
                        initial_name={filter().trim()}
                    />
                </div>
            </Show>
            <IconButton
                class="channels-overlay-close"
                label={$t({defaultMessage: "Close"})}
                icon={CloseIcon}
                size="large"
                onClick={() => {
                    props.on_close();
                }}
            />
        </OverlayModal>
    );
}

// As the web app's validate_channels_settings_hash: guests see only
// the channels they are subscribed to.
function allowed_route(state: AppState, route: ChannelsRoute): ChannelsRoute {
    const is_allowed =
        !is_current_user_guest(state) ||
        (route.kind === "list" && route.tab === "subscribed") ||
        (route.kind === "channel" && is_subscribed_to(state, route.channel_id));
    return is_allowed ? route : {kind: "list", tab: "subscribed"};
}

// Shows the overlay while the location is one of its URLs. It is
// always mounted, to remember the view behind the overlay.
export function ChannelsOverlay(): JSX.Element {
    const {state} = use_app();
    const overlay_hash = create_overlay_hash((hash) => parse_channels_hash(hash) !== undefined);
    const url_route = createMemo(() => parse_channels_hash(overlay_hash.hash() ?? ""));
    const route = createMemo(
        () => {
            const current = url_route();
            return current === undefined ? undefined : allowed_route(state, current);
        },
        {equals: (a, b) => JSON.stringify(a) === JSON.stringify(b)},
    );
    // Without a history entry for the URL the user may not see.
    createEffect(
        () => {
            const current = url_route();
            return current !== undefined && allowed_route(state, current) !== current;
        },
        (is_redirected) => {
            if (is_redirected) {
                window.location.replace(channels_tab_hash("subscribed"));
            }
        },
    );
    return (
        <Show when={route()}>
            {(current) => <ChannelsDialog route={current()} on_close={overlay_hash.leave} />}
        </Show>
    );
}
