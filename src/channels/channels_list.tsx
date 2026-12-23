// The list of the Channels overlay, with what filters and sorts it, as
// the web app's stream_settings_ui.ts.

import type {JSX} from "@solidjs/web";
import {
    Show,
    createEffect,
    createMemo,
    createSignal,
    createUniqueId,
    onSettled,
    untrack,
} from "solid-js";

import {Button} from "../controls/button.tsx";
import {$t} from "../i18n.ts";
import {HashtagIcon} from "../icons.tsx";
import {overlay_shows_both_panes} from "../layout/media_query.ts";
import {SettingsFilterInput} from "../settings/settings_controls.tsx";
import {SettingsIcon} from "../settings/settings_icons.tsx";
import {use_app} from "../state/app_context.ts";
import {is_subscribed} from "../state/channel_info.ts";
import {is_current_user_guest} from "../state/permissions.ts";
import type {ChannelInfo} from "../state/types.ts";
import {EmptyStateIcon} from "../views/empty_state.tsx";
import {LazyRows, draw_rows_near} from "../views/lazy_rows.tsx";

import type {ChannelSort, ShownList} from "./browse_channels.ts";
import {browse_channels, next_shown_list} from "./browse_channels.ts";
import {can_create_channels, would_lose_access} from "./channel_permissions.ts";
import {remembered_tab} from "./channel_settings_pane.tsx";
import {create_channel_list_filters} from "./channels_list_filters.ts";
import {use_channel_list_hotkeys} from "./channels_list_hotkeys.ts";
import {ChannelRow} from "./channels_list_row.tsx";
import {ChannelListSelects} from "./channels_list_selects.tsx";
import {ChannelsTabs, SortToggle} from "./channels_list_toolbar.tsx";
import type {ChannelsRoute, ChannelsTab} from "./channels_route.ts";
import {
    channels_settings_edit_url,
    channels_settings_section_url,
    new_channel_hash,
} from "./channels_route.ts";
import {create_subscription_toggles} from "./subscription_toggles.ts";
import {UnsubscribeDialog} from "./unsubscribe_dialog.tsx";

export function ChannelList(props: {
    route: ChannelsRoute;
    filter: string;
    on_filter: (filter: string) => void;
    dialog: () => HTMLDialogElement | undefined;
}): JSX.Element {
    const {state} = use_app();
    const highlighted_id = (): number | undefined =>
        props.route.kind === "channel" ? props.route.channel_id : undefined;
    const list = createMemo((previous?: ShownList) =>
        next_shown_list(state, props.route, previous),
    );
    const tab = (): ChannelsTab => list().tab;
    // As the web app, the list opens sorted by name.
    const [sort, set_sort] = createSignal<ChannelSort>("name");
    const filters = create_channel_list_filters(highlighted_id);
    const options_id = createUniqueId();
    // Open to begin with where a folder's menu chose the folder.
    const [chosen_options, set_chosen_options] = createSignal<boolean>();
    const has_changed_options = (): boolean =>
        sort() !== "name" || filters.folder() !== "any" || filters.archived() !== "non_archived";
    const shows_options = (): boolean => chosen_options() ?? has_changed_options();
    let filter_input: HTMLInputElement | undefined;
    onSettled(() => {
        if (highlighted_id() === undefined) {
            filter_input?.focus();
        }
    });
    const channels = createMemo(() =>
        browse_channels(state, {
            tab: tab(),
            filter: props.filter,
            folder: filters.folder(),
            archived: filters.archived(),
            always_show: list().kept_ids,
            sort: sort(),
        }),
    );

    // As the web app's filter_click_handler: choosing a folder or the
    // archived channels closes a channel that it hides.
    createEffect(
        () => `${filters.folder()} ${filters.archived()}`,
        (_filters, previous) => {
            untrack(() => {
                const open_id = highlighted_id();
                if (
                    previous !== undefined &&
                    open_id !== undefined &&
                    channels().every((channel) => channel.stream_id !== open_id)
                ) {
                    window.location.hash = channels_settings_section_url(tab());
                }
            });
        },
    );

    const subscriptions = create_subscription_toggles();
    // The channel to ask about before unsubscribing from it.
    const [confirming_unsubscribe, set_confirming_unsubscribe] = createSignal<ChannelInfo>();

    function on_toggle(channel: ChannelInfo): void {
        if (is_subscribed(state, channel.stream_id) && would_lose_access(state, channel)) {
            set_confirming_unsubscribe(channel);
            return;
        }
        void subscriptions.toggle(channel);
    }

    // As the web app, subscribing from the list opens the channel.
    function on_row_button(channel: ChannelInfo): void {
        if (
            !is_subscribed(state, channel.stream_id) &&
            overlay_shows_both_panes(state.settings_data)
        ) {
            window.location.hash = channels_settings_edit_url(channel, remembered_tab());
        }
        on_toggle(channel);
    }

    let list_element: HTMLUListElement | undefined;
    function focus_row(channel_id: number): void {
        // The row may be one that is not drawn yet, after the open one.
        const open_row = list_element?.querySelector(":scope > .is-highlighted");
        if (list_element !== undefined && open_row) {
            draw_rows_near(list_element, open_row, list_element.clientHeight);
        }
        list_element
            ?.querySelector<HTMLElement>(
                `:scope > [data-stream-id="${CSS.escape(String(channel_id))}"] > .channels-overlay-row-link`,
            )
            ?.focus({preventScroll: true});
    }

    use_channel_list_hotkeys({
        dialog: props.dialog,
        tab,
        channels,
        selected: () => channels().find((channel) => channel.stream_id === highlighted_id()),
        filter_input: () => filter_input,
        focus_row,
        on_toggle,
    });

    const empty_message = (): string => {
        if (props.filter.trim() !== "") {
            return $t({defaultMessage: "No channels match your filter."});
        }
        if (tab() === "subscribed") {
            return $t({defaultMessage: "You are not subscribed to any channels."});
        }
        if (tab() === "available") {
            return $t({defaultMessage: "No channels to show."});
        }
        return $t({defaultMessage: "There are no channels you can view in this organization."});
    };

    return (
        <>
            <div class="channels-overlay-toolbar">
                <SettingsFilterInput
                    class="channels-overlay-filter"
                    value={props.filter}
                    placeholder={$t({defaultMessage: "Filter channels"})}
                    input_ref={(element) => {
                        filter_input = element;
                    }}
                    on_input={props.on_filter}
                    on_enter={() => {
                        if (can_create_channels(state)) {
                            window.location.hash = new_channel_hash;
                        }
                    }}
                />
                <Button
                    variant="secondary"
                    class={[
                        "channels-overlay-options-button",
                        {"channels-overlay-options-changed": has_changed_options()},
                    ]}
                    aria-expanded={shows_options() ? "true" : "false"}
                    aria-controls={options_id}
                    data-tooltip={
                        filters.has_archived_channels()
                            ? $t({defaultMessage: "Archived channels, folder and order"})
                            : $t({defaultMessage: "Folder and order"})
                    }
                    onClick={() => {
                        set_chosen_options(!shows_options());
                    }}
                >
                    <SettingsIcon name="sliders" class="channels-overlay-options-icon" />
                    {$t({defaultMessage: "Filter"})}
                </Button>
                <div id={options_id} class="channels-overlay-options" hidden={!shows_options()}>
                    <ChannelListSelects filters={filters} />
                    <SortToggle sort={sort()} on_change={set_sort} />
                </div>
                <ChannelsTabs tab={tab()} />
            </div>
            <Show when={subscriptions.error()}>
                {(message) => (
                    <p class="channels-overlay-error" role="alert">
                        {message()}
                    </p>
                )}
            </Show>
            <Show
                when={channels().length > 0}
                fallback={
                    <div class="channels-overlay-empty">
                        <EmptyStateIcon icon={<HashtagIcon class="app-icon" />} />
                        <p class="channels-overlay-empty-message">{empty_message()}</p>
                        <Show
                            when={
                                props.filter.trim() === "" &&
                                tab() !== "all" &&
                                !is_current_user_guest(state)
                            }
                        >
                            <a
                                class="channels-overlay-empty-link"
                                href={channels_settings_section_url("all")}
                            >
                                {$t({defaultMessage: "View all channels"})}
                            </a>
                        </Show>
                    </div>
                }
            >
                <ul
                    ref={(element) => {
                        list_element = element;
                    }}
                    class="channels-overlay-list"
                    data-lazy-scroller=""
                    aria-label={$t({defaultMessage: "Channels"})}
                >
                    <LazyRows
                        each={channels()}
                        row_key={(channel) => channel.stream_id}
                        always_draw={(channel) => channel.stream_id === highlighted_id()}
                        as="li"
                    >
                        {(channel, index) => (
                            <ChannelRow
                                channel={channel()}
                                position={index() + 1}
                                list_size={channels().length}
                                is_subscribed={subscriptions.shows_subscribed(channel().stream_id)}
                                is_pending={subscriptions.is_pending(channel().stream_id)}
                                is_highlighted={channel().stream_id === highlighted_id()}
                                on_toggle={() => {
                                    on_row_button(channel());
                                }}
                            />
                        )}
                    </LazyRows>
                </ul>
            </Show>
            <Show when={confirming_unsubscribe()}>
                {(channel) => (
                    <UnsubscribeDialog
                        channel={channel()}
                        on_submit={async () => subscriptions.toggle(channel())}
                        on_close={() => {
                            set_confirming_unsubscribe(undefined);
                        }}
                    />
                )}
            </Show>
        </>
    );
}
