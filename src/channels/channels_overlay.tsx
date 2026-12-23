// The Channels overlay, at "#channels/...": every channel the user
// can see, to browse, subscribe to and leave, as the web app's
// stream_settings_ui.ts. It opens over the current view, which stays
// behind it, and closing it goes back to that view.

import "./channels_overlay.css";
import type {JSX} from "@solidjs/web";
import {Show, createEffect, createMemo, createSignal} from "solid-js";

import {ButtonLink} from "../controls/button.tsx";
import {$t} from "../i18n.ts";
import {HashtagIcon, PlusIcon} from "../icons.tsx";
import {create_overlay_hash} from "../routing/overlay_hash.ts";
import {use_app} from "../state/app_context.ts";
import {find_channel, is_subscribed} from "../state/channel_info.ts";
import {is_current_user_guest} from "../state/permissions.ts";
import type {AppState, ChannelInfo} from "../state/types.ts";
import {EmptyStateIcon} from "../views/empty_state.tsx";

import {BrowseOverlay} from "./browse_overlay.tsx";
import {can_create_channels} from "./channel_permissions.ts";
import {ChannelSettingsPane} from "./channel_settings_pane.tsx";
import {ChannelList} from "./channels_list.tsx";
import type {ChannelsRoute} from "./channels_route.ts";
import {
    channels_settings_section_url,
    new_channel_hash,
    parse_channels_hash,
} from "./channels_route.ts";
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
                    <EmptyStateIcon icon={<HashtagIcon class="app-icon" />} quiet />
                    <Show when={props.route.kind !== "channel"}>
                        <h3 class="channels-overlay-settings-empty-title">
                            {$t({defaultMessage: "Channel settings"})}
                        </h3>
                    </Show>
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
    const can_create = (): boolean => can_create_channels(state);
    const is_creating = (): boolean => props.route.kind === "new" && can_create();
    const open_channel_id = (): number | undefined =>
        props.route.kind === "channel" ? props.route.channel_id : undefined;
    // Kept while a channel is created, as the web app does.
    const [filter, set_filter] = createSignal("");
    let dialog: HTMLDialogElement | undefined;
    return (
        <BrowseOverlay
            title={$t({defaultMessage: "Channels"})}
            create_button={
                <Show when={can_create()}>
                    <ButtonLink
                        variant="secondary"
                        class="channels-overlay-create"
                        data-tooltip={$t({defaultMessage: "Create new channel"})}
                        data-tooltip-hotkey="N"
                        href={new_channel_hash}
                    >
                        <PlusIcon class="channels-overlay-create-icon" />
                        {$t({defaultMessage: "Create channel"})}
                    </ButtonLink>
                </Show>
            }
            list={
                <ChannelList
                    route={props.route}
                    filter={filter()}
                    on_filter={set_filter}
                    dialog={() => dialog}
                />
            }
            settings={
                <>
                    <Show when={open_channel_id()}>
                        {(channel_id) => (
                            <OverlayBackLink
                                href={channels_settings_section_url(
                                    is_subscribed(state, channel_id()) ? "subscribed" : "all",
                                )}
                                label={$t({defaultMessage: "Back"})}
                            />
                        )}
                    </Show>
                    <SettingsPane route={props.route} />
                </>
            }
            detail_open={open_channel_id() !== undefined}
            creating={is_creating()}
            create_title={$t({defaultMessage: "Create channel"})}
            create_form={
                <CreateChannelForm
                    folder_id={props.route.kind === "new" ? props.route.folder_id : undefined}
                    // As the web app, what the user looked for
                    // and did not find names the new channel.
                    initial_name={filter().trim()}
                />
            }
            on_open={(element) => {
                dialog = element;
            }}
            on_close={props.on_close}
        />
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
                window.location.replace(channels_settings_section_url("subscribed"));
            }
        },
    );
    return (
        <Show when={route()}>
            {(current) => <ChannelsDialog route={current()} on_close={overlay_hash.leave} />}
        </Show>
    );
}
