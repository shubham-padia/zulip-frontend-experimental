// The Channels overlay, at "#channels/...": every channel the user
// can see, to browse, subscribe to and leave, as the web app's
// stream_settings_ui.ts. It opens over the current view, which stays
// behind it, and closing it goes back to that view.

import "./channels_overlay.css";
import type {JSX} from "@solidjs/web";
import {Match, Show, Switch, createEffect, createMemo, createUniqueId} from "solid-js";

import {IconButton} from "../controls/icon_button.tsx";
import {$t} from "../i18n.ts";
import {ChevronLeftIcon, CloseIcon, HashtagIcon} from "../icons.tsx";
import {OverlayModal} from "../layout/overlay_modal.tsx";
import {go_back_in_overlay} from "../routing/history_depth.ts";
import {replace_hash} from "../routing/history_entry.ts";
import {create_overlay_hash} from "../routing/overlay_hash.ts";
import {use_app} from "../state/app_context.ts";
import {find_channel, is_subscribed} from "../state/channel_info.ts";
import {is_current_user_guest} from "../state/permissions.ts";
import type {AppState} from "../state/types.ts";
import {EmptyStateIcon} from "../views/empty_state.tsx";

import {ChannelDirectory} from "./channel_directory.tsx";
import type {ChannelListState} from "./channel_list_state.ts";
import {create_channel_list_state} from "./channel_list_state.ts";
import {can_create_channels} from "./channel_permissions.ts";
import {ChannelSettingsPane} from "./channel_settings_pane.tsx";
import {ChannelSideList} from "./channel_side_list.tsx";
import type {ChannelsRoute} from "./channels_route.ts";
import {channels_settings_section_url, parse_channels_hash} from "./channels_route.ts";
import {CreateChannelForm} from "./create_channel_form.tsx";
import {OverlayBackLink} from "./overlay_back_link.tsx";
import {UnsubscribeDialog} from "./unsubscribe_dialog.tsx";

// A link to a channel that is no longer there.
function UnknownChannel(): JSX.Element {
    return (
        <div class="channels-overlay-settings-empty">
            <EmptyStateIcon icon={<HashtagIcon class="app-icon" />} />
            <p class="channels-overlay-settings-empty-text">
                {$t({
                    defaultMessage:
                        "This channel doesn't exist, or you are not allowed to view it.",
                })}{" "}
                <a href="/help/introduction-to-channels" target="_blank" rel="noopener noreferrer">
                    {$t({defaultMessage: "Learn more"})}
                </a>
            </p>
        </div>
    );
}

function OpenChannel(props: {
    title_id: string;
    route: ChannelsRoute & {kind: "channel"};
    list: ChannelListState;
    dialog: () => HTMLDialogElement | undefined;
}): JSX.Element {
    const {state} = use_app();
    return (
        <div class="channels-overlay-body channels-overlay-detail-open">
            <h2 id={props.title_id} class="visually-hidden">
                {$t({defaultMessage: "Channels"})}
            </h2>
            <ChannelSideList
                list={props.list}
                open_id={props.route.channel_id}
                dialog={props.dialog}
            />
            <div class="channels-overlay-settings-pane gray-ground">
                <OverlayBackLink
                    href={channels_settings_section_url(props.list.tab())}
                    label={$t({defaultMessage: "Back"})}
                />
                <Show
                    when={find_channel(state, props.route.channel_id)}
                    fallback={<UnknownChannel />}
                >
                    {(channel) => (
                        // Another channel starts anew, without the
                        // unsaved changes of this one.
                        <Show when={channel().stream_id} keyed>
                            <ChannelSettingsPane channel={channel()} tab={props.route.tab} />
                        </Show>
                    )}
                </Show>
            </div>
        </div>
    );
}

function CreateChannel(props: {
    title_id: string;
    folder_id: number | undefined;
    initial_name: string;
}): JSX.Element {
    return (
        <div class="channels-overlay-panel">
            <header class="channels-overlay-header create-channel-header">
                <a class="channel-side-back" href={channels_settings_section_url("all")}>
                    <ChevronLeftIcon class="channel-side-back-icon" />
                    <span class="create-channel-back-label">
                        {$t({defaultMessage: "All channels"})}
                    </span>
                </a>
                <h2 id={props.title_id} class="channels-overlay-title">
                    {$t({defaultMessage: "Create channel"})}
                </h2>
            </header>
            <CreateChannelForm folder_id={props.folder_id} initial_name={props.initial_name} />
        </div>
    );
}

// The channels to browse, one of them with the others beside it, or the
// form for a new one.
function ChannelsDialog(props: {route: ChannelsRoute; on_close: () => void}): JSX.Element {
    const {state} = use_app();
    const title_id = createUniqueId();
    const list = create_channel_list_state(() => props.route);
    const new_route = (): (ChannelsRoute & {kind: "new"}) | undefined =>
        props.route.kind === "new" && can_create_channels(state) ? props.route : undefined;
    const channel_route = (): (ChannelsRoute & {kind: "channel"}) | undefined =>
        props.route.kind === "channel" ? props.route : undefined;
    const last_channel_id = createMemo(
        (previous?: number): number | undefined => channel_route()?.channel_id ?? previous,
    );
    let dialog: HTMLDialogElement | undefined;
    return (
        <OverlayModal
            class="channels-overlay channels-overlay-wide"
            labelled_by={title_id}
            on_open={(element) => {
                dialog = element;
            }}
            on_close={props.on_close}
            on_back={go_back_in_overlay}
        >
            <Switch
                fallback={
                    <ChannelDirectory
                        title_id={title_id}
                        list={list}
                        last_channel_id={last_channel_id()}
                        dialog={() => dialog}
                    />
                }
            >
                <Match when={new_route()}>
                    {(route) => (
                        <CreateChannel
                            title_id={title_id}
                            folder_id={route().folder_id}
                            // As the web app, what the user looked for
                            // and did not find names the new channel.
                            initial_name={list.text().trim()}
                        />
                    )}
                </Match>
                <Match when={channel_route()}>
                    {(route) => (
                        <OpenChannel
                            title_id={title_id}
                            route={route()}
                            list={list}
                            dialog={() => dialog}
                        />
                    )}
                </Match>
            </Switch>
            <Show when={list.subscriptions.error()}>
                {(message) => (
                    <p class="channels-overlay-error" role="alert">
                        {message()}
                    </p>
                )}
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
            <Show when={list.confirming_unsubscribe()}>
                {(channel) => (
                    <UnsubscribeDialog
                        channel={channel()}
                        on_submit={async () => list.subscriptions.toggle(channel())}
                        on_close={() => {
                            list.set_confirming_unsubscribe(undefined);
                        }}
                    />
                )}
            </Show>
        </OverlayModal>
    );
}

// As the web app's validate_channels_settings_hash: guests see only
// the channels they are subscribed to.
function allowed_route(state: AppState, route: ChannelsRoute): ChannelsRoute {
    const is_allowed =
        !is_current_user_guest(state) ||
        (route.kind === "list" && route.tab === "subscribed") ||
        (route.kind === "channel" && is_subscribed(state, route.channel_id));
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
                replace_hash(channels_settings_section_url("subscribed"));
            }
        },
    );
    return (
        <Show when={route()}>
            {(current) => <ChannelsDialog route={current()} on_close={overlay_hash.leave} />}
        </Show>
    );
}
