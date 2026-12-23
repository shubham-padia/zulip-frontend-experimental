// The Channels overlay, at "#channels/...": every channel the user
// can see, to browse, subscribe to and leave, as the web app's
// stream_settings_ui.ts. It opens over the current view, which stays
// behind it, and closing it goes back to that view.

import "./channels_overlay.css";

import type {JSX} from "@solidjs/web";
import {
    For,
    Show,
    createEffect,
    createMemo,
    createSignal,
    createUniqueId,
    onSettled,
    untrack,
} from "solid-js";

import {error_text} from "../api/error_text.ts";
import {vivid_channel_color} from "../channel_color.ts";
import {Button, ButtonLink} from "../controls/button.tsx";
import {hotkey_priority, is_typing_target, use_hotkeys} from "../hotkeys/hotkey_dispatcher.ts";
import {$t, intl} from "../i18n.ts";
import {ChannelIcon, CloseIcon, PlusIcon, UsersIcon} from "../icons.tsx";
import {overlay_shows_both_panes} from "../layout/media_query.ts";
import {Modal} from "../layout/modal.tsx";
import {reading_order_key} from "../layout/page_direction.ts";
import {SegmentedLinks} from "../layout/segmented_tabs.tsx";
import {narrow_to_hash} from "../narrow_url.ts";
import {create_overlay_hash} from "../routing/overlay_hash.ts";
import {SettingsFilterInput, SettingsSelect} from "../settings/settings_controls.tsx";
import {use_app} from "../state/app_context.ts";
import {find_channel, is_subscribed_to, subscription_color} from "../state/channel_info.ts";
import {make_narrow_url_context} from "../state/narrow_url_context.ts";
import {is_current_user_guest} from "../state/permissions.ts";
import type {AppState, ChannelInfo} from "../state/types.ts";
import {LazyRows, draw_rows_near} from "../views/lazy_rows.tsx";

import type {ArchivedFilter, ChannelSort, ShownList} from "./browse_channels.ts";
import {browse_channels, in_archived_filter, next_shown_list} from "./browse_channels.ts";
import {ChannelDescription} from "./channel_description.tsx";
import {
    can_create_channels,
    can_toggle_subscription,
    would_lose_access,
} from "./channel_permissions.ts";
import {
    ChannelSettingsPane,
    remember_channel_settings_tab,
    remembered_tab,
} from "./channel_settings_pane.tsx";
import {SortByNameIcon, TrafficIcon} from "./channels_overlay_icons.tsx";
import type {ChannelsRoute, ChannelsTab, FolderFilter} from "./channels_route.ts";
import {
    channel_settings_hash,
    channels_tab_hash,
    clear_folder_filter_request,
    folder_filter_request,
    new_channel_hash,
    parse_channels_hash,
} from "./channels_route.ts";
import {CreateChannelForm} from "./create_channel_form.tsx";
import {folder_filter_name, folder_filter_tooltip} from "./folder_filter.ts";
import {OverlayBackLink} from "./overlay_back_link.tsx";
import {UnsubscribeDialog} from "./unsubscribe_dialog.tsx";

// As the web app's row: the estimated messages per week, or "New"
// for a channel too recent for an estimate.
function WeeklyTraffic(props: {traffic: number | null}): JSX.Element {
    return (
        <Show
            when={props.traffic !== null}
            fallback={
                <span
                    class="channels-overlay-row-count"
                    data-tooltip={$t({defaultMessage: "Channel created recently"})}
                >
                    {$t({defaultMessage: "New"})}
                </span>
            }
        >
            <span
                class="channels-overlay-row-count"
                data-tooltip={$t({defaultMessage: "Estimated messages per week"})}
            >
                <TrafficIcon class="channels-overlay-count-icon" />
                <span aria-hidden="true">{intl.formatNumber(props.traffic ?? 0)}</span>
                <span class="visually-hidden">
                    {$t(
                        {
                            defaultMessage:
                                "{count, plural, one {# message per week} other {# messages per week}}",
                        },
                        {count: props.traffic ?? 0},
                    )}
                </span>
            </span>
        </Show>
    );
}

// As the web app's stream_sorter_toggle: icon buttons that sort the
// list by name, subscribers or weekly traffic.
function SortToggle(props: {
    sort: ChannelSort;
    on_change: (sort: ChannelSort) => void;
}): JSX.Element {
    const options = (): {sort: ChannelSort; label: string; icon: JSX.Element}[] => [
        {
            sort: "name",
            label: $t({defaultMessage: "Sort by name"}),
            icon: <SortByNameIcon class="channels-overlay-sort-icon" />,
        },
        {
            sort: "subscribers",
            label: $t({defaultMessage: "Sort by number of subscribers"}),
            icon: <UsersIcon class="channels-overlay-sort-icon" />,
        },
        {
            sort: "weekly_traffic",
            label: $t({defaultMessage: "Sort by estimated weekly traffic"}),
            icon: <TrafficIcon class="channels-overlay-sort-icon" />,
        },
    ];
    return (
        <div class="channels-overlay-sort" role="group" aria-label={$t({defaultMessage: "Sort"})}>
            <For each={options()}>
                {(option) => (
                    <button
                        type="button"
                        class="channels-overlay-sort-button"
                        aria-label={option.label}
                        data-tooltip={option.label}
                        aria-pressed={props.sort === option.sort ? "true" : "false"}
                        onClick={() => {
                            props.on_change(option.sort);
                        }}
                    >
                        {option.icon}
                    </button>
                )}
            </For>
        </div>
    );
}

function ChannelRow(props: {
    channel: ChannelInfo;
    // Its place in the list, not all of which is drawn.
    position: number;
    list_size: number;
    is_subscribed: boolean;
    is_pending: boolean;
    is_highlighted: boolean;
    on_toggle: () => void;
}): JSX.Element {
    const {state} = use_app();
    const can_toggle = (): boolean => can_toggle_subscription(state, props.channel);
    const subscriber_count = (): number => props.channel.subscriber_count ?? 0;
    let link: HTMLAnchorElement | undefined;
    // A link to the channel's settings shows its row.
    onSettled(() => {
        if (props.is_highlighted) {
            link?.focus();
        }
    });
    // Rows chosen with Up and Down stay in view.
    createEffect(
        () => props.is_highlighted,
        (is_highlighted) => {
            if (is_highlighted) {
                link?.scrollIntoView?.({block: "nearest"});
            }
        },
    );
    // As the web app, a row opens the channel's settings, at the tab
    // the user last chose.
    const url = (): string => channel_settings_hash(props.channel, remembered_tab());
    return (
        <li
            class={["channels-overlay-row", {"is-highlighted": props.is_highlighted}]}
            data-stream-id={props.channel.stream_id}
            aria-posinset={props.position}
            aria-setsize={props.list_size}
        >
            <a
                ref={(element) => {
                    link = element;
                }}
                class="channels-overlay-row-link"
                href={url()}
            >
                <span
                    class="channels-overlay-row-icon"
                    style={{
                        color: vivid_channel_color(
                            subscription_color(state, props.channel.stream_id),
                        ),
                    }}
                >
                    <ChannelIcon class="channels-overlay-icon" channel={props.channel} />
                </span>
                <span class="channels-overlay-row-text">
                    <span dir="auto" class="channels-overlay-row-name">
                        {props.channel.name}
                    </span>
                    <Show when={props.channel.rendered_description !== ""}>
                        <ChannelDescription
                            class="channels-overlay-row-description"
                            rendered_description={props.channel.rendered_description}
                        />
                    </Show>
                </span>
                <span class="channels-overlay-row-stats">
                    <Show when={props.channel.subscriber_count !== undefined}>
                        <span
                            class="channels-overlay-row-count"
                            data-tooltip={$t({defaultMessage: "Subscriber count"})}
                            // As the web app, the count opens the
                            // subscribers rather than the last tab.
                            onClick={(event) => {
                                event.preventDefault();
                                remember_channel_settings_tab("subscribers");
                                window.location.hash = channel_settings_hash(
                                    props.channel,
                                    "subscribers",
                                );
                            }}
                        >
                            <UsersIcon class="channels-overlay-count-icon" />
                            <span aria-hidden="true">{intl.formatNumber(subscriber_count())}</span>
                            <span class="visually-hidden">
                                {$t(
                                    {
                                        defaultMessage:
                                            "{count, plural, =0 {No subscribers} =1 {1 subscriber} other {# subscribers}}",
                                    },
                                    {count: subscriber_count()},
                                )}
                            </span>
                        </span>
                    </Show>
                    <WeeklyTraffic traffic={props.channel.stream_weekly_traffic} />
                </span>
            </a>
            <Button
                variant={props.is_subscribed ? "secondary" : "primary"}
                size="small"
                class="channels-overlay-subscribe"
                disabled={props.is_pending || !can_toggle()}
                aria-busy={props.is_pending ? "true" : undefined}
                data-tooltip={
                    can_toggle()
                        ? undefined
                        : $t({
                              defaultMessage:
                                  "You do not have permission to subscribe to this channel.",
                          })
                }
                onClick={() => {
                    props.on_toggle();
                }}
            >
                {props.is_subscribed
                    ? $t({defaultMessage: "Unsubscribe"})
                    : $t({defaultMessage: "Subscribe"})}
            </Button>
        </li>
    );
}

function ChannelsTabs(props: {tab: ChannelsTab}): JSX.Element {
    const {state} = use_app();
    // As in the web app, guests see only their own channels.
    const is_guest = (): boolean => is_current_user_guest(state);
    const own_only = (): {disabled: boolean; disabled_reason: string} => ({
        disabled: is_guest(),
        disabled_reason: $t({
            defaultMessage: "You can only view channels that you are subscribed to.",
        }),
    });
    return (
        <SegmentedLinks<ChannelsTab>
            label={$t({defaultMessage: "Channel lists"})}
            value={props.tab}
            tabs={[
                {
                    key: "subscribed",
                    label: $t({defaultMessage: "Subscribed"}),
                    href: channels_tab_hash("subscribed"),
                },
                {
                    key: "available",
                    label: $t({defaultMessage: "Available"}),
                    href: channels_tab_hash("available"),
                    ...own_only(),
                },
                {
                    key: "all",
                    label: $t({defaultMessage: "All"}),
                    href: channels_tab_hash("all"),
                    ...own_only(),
                },
            ]}
        />
    );
}

const list_tabs: readonly ChannelsTab[] = ["subscribed", "available", "all"];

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
                                      "This channel does not exist, or you do not have permission to view it.",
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

function ChannelList(props: {
    route: ChannelsRoute;
    filter: string;
    on_filter: (filter: string) => void;
    dialog: () => HTMLDialogElement | undefined;
}): JSX.Element {
    const {state, actions} = use_app();
    const highlighted_id = (): number | undefined =>
        props.route.kind === "channel" ? props.route.channel_id : undefined;
    const list = createMemo((previous?: ShownList) =>
        next_shown_list(state, props.route, previous),
    );
    const tab = (): ChannelsTab => list().tab;
    // As the web app, the list opens sorted by name.
    const [sort, set_sort] = createSignal<ChannelSort>("name");
    // As the web app, the list opens on all folders, or on the
    // folder that a channel folder's menu asks for.
    const [folder, set_folder] = createSignal<FolderFilter>("any");
    createEffect(folder_filter_request, (request) => {
        if (request !== undefined) {
            set_folder(request.folder);
            clear_folder_filter_request();
        }
    });
    // As the web app, the list opens on the channels that are not
    // archived, and offers the filter only where some are.
    const [archived, set_archived] = createSignal<ArchivedFilter>("non_archived");
    const has_archived_channels = (): boolean => Object.keys(state.archived_channels).length > 0;
    createEffect(has_archived_channels, (has_archived) => {
        if (!has_archived) {
            set_archived("non_archived");
        }
    });
    // A link to a channel's settings shows it, as the web app's
    // show_right_section switches the filter to include it. Untracked:
    // only following a link switches it, not a change to the channel.
    createEffect(
        () => (props.route.kind === "channel" ? props.route.channel_id : undefined),
        (channel_id) => {
            untrack(() => {
                const channel =
                    channel_id === undefined ? undefined : find_channel(state, channel_id);
                if (channel !== undefined && !in_archived_filter(channel, archived())) {
                    set_archived(channel.is_archived ? "archived" : "non_archived");
                }
            });
        },
    );
    // The folders to filter by, as the web app's
    // get_folder_filter_dropdown_options: those with a channel to show.
    const used_folder_ids = createMemo(
        () =>
            new Set(
                [
                    ...Object.values(state.channels),
                    ...Object.values(state.unsubscribed_channels),
                    ...Object.values(state.archived_channels),
                ].map((channel) => channel.folder_id),
            ),
    );
    const folders = createMemo(() =>
        Object.values(state.channel_folders)
            .filter(
                (each) =>
                    !each.is_archived && (used_folder_ids().has(each.id) || each.id === folder()),
            )
            .toSorted((a, b) => a.order - b.order),
    );
    const offers_uncategorized = (): boolean =>
        used_folder_ids().has(null) || folder() === "uncategorized";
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
            folder: folder(),
            archived: archived(),
            always_show: list().kept_ids,
            sort: sort(),
        }),
    );

    // As the web app's filter_click_handler: choosing a folder or the
    // archived channels closes a channel that it hides.
    createEffect(
        () => `${folder()} ${archived()}`,
        (_filters, previous) => {
            untrack(() => {
                const open_id = highlighted_id();
                if (
                    previous !== undefined &&
                    open_id !== undefined &&
                    channels().every((channel) => channel.stream_id !== open_id)
                ) {
                    window.location.hash = channels_tab_hash(tab());
                }
            });
        },
    );

    // What the user asked for, by channel id, until the server's
    // subscription event makes the store agree.
    const [pending, set_pending] = createSignal<Readonly<Record<number, boolean>>>({});
    const [error, set_error] = createSignal<string>();
    const is_subscribed = (channel_id: number): boolean => is_subscribed_to(state, channel_id);
    createEffect(
        () =>
            Object.entries(pending())
                .filter(
                    ([channel_id, subscribe]) => is_subscribed(Number(channel_id)) === subscribe,
                )
                .map(([channel_id]) => Number(channel_id)),
        (settled_ids) => {
            if (settled_ids.length > 0) {
                set_pending((current) => {
                    const next = {...current};
                    for (const channel_id of settled_ids) {
                        Reflect.deleteProperty(next, channel_id);
                    }
                    return next;
                });
            }
        },
    );

    // The channel to ask about before unsubscribing from it.
    const [confirming_unsubscribe, set_confirming_unsubscribe] = createSignal<ChannelInfo>();

    function on_toggle(channel: ChannelInfo): void {
        if (is_subscribed(channel.stream_id) && would_lose_access(state, channel)) {
            set_confirming_unsubscribe(channel);
            return;
        }
        void toggle(channel);
    }

    // As the web app, subscribing from the list opens the channel.
    function on_row_button(channel: ChannelInfo): void {
        if (!is_subscribed(channel.stream_id) && overlay_shows_both_panes(state.settings_data)) {
            window.location.hash = channel_settings_hash(channel, remembered_tab());
        }
        on_toggle(channel);
    }

    async function toggle(channel: ChannelInfo): Promise<void> {
        const channel_id = channel.stream_id;
        const subscribe = !is_subscribed(channel_id);
        set_error(undefined);
        set_pending((current) => ({...current, [channel_id]: subscribe}));
        try {
            await (subscribe
                ? actions.subscribe_to_channel(channel_id)
                : actions.unsubscribe_from_channel(channel_id));
        } catch (request_error) {
            set_pending((current) => {
                const next = {...current};
                Reflect.deleteProperty(next, channel_id);
                return next;
            });
            set_error(
                subscribe
                    ? $t(
                          {defaultMessage: "Could not subscribe to {channel}: {error}"},
                          {channel: channel.name, error: error_text(request_error)},
                      )
                    : $t(
                          {defaultMessage: "Could not unsubscribe from {channel}: {error}"},
                          {channel: channel.name, error: error_text(request_error)},
                      ),
            );
        }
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

    // The overlay's keys, as the web app's hotkey.ts handles them in
    // the channel settings: Up and Down go through the rows, Left and
    // Right through the lists, Shift+S toggles the selected channel's
    // subscription, Shift+V views it and N starts a new channel. From
    // the filter, the first Up or Down goes back to the open channel's
    // row, and Up from the first row goes to the filter.
    use_hotkeys({
        keys: ["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Shift+S", "Shift+V", "N"],
        priority: hotkey_priority.overlay,
        overlay: props.dialog,
        while_typing: true,
        run(key) {
            // Not from a dialog over the overlay, such as a
            // confirmation.
            const focused = document.activeElement;
            if (focused instanceof Element && focused.closest("dialog") !== props.dialog()) {
                return false;
            }
            if (
                is_typing_target(focused) &&
                (focused !== filter_input || !["ArrowUp", "ArrowDown"].includes(key))
            ) {
                return false;
            }
            const list = channels();
            const selected = list.find((channel) => channel.stream_id === highlighted_id());
            switch (key) {
                case "ArrowUp":
                case "ArrowDown": {
                    if (focused === filter_input && selected !== undefined) {
                        focus_row(selected.stream_id);
                        return true;
                    }
                    const index = selected === undefined ? -1 : list.indexOf(selected);
                    const next =
                        selected === undefined
                            ? list[0]
                            : list[key === "ArrowUp" ? index - 1 : index + 1];
                    if (next !== undefined) {
                        window.location.hash = channel_settings_hash(next, remembered_tab());
                        focus_row(next.stream_id);
                    } else if (key === "ArrowUp") {
                        filter_input?.focus();
                    }
                    return true;
                }
                case "ArrowLeft":
                case "ArrowRight": {
                    if (is_current_user_guest(state)) {
                        return false;
                    }
                    const index = list_tabs.indexOf(tab());
                    const next =
                        list_tabs[
                            reading_order_key(key) === "ArrowLeft"
                                ? Math.max(0, index - 1)
                                : Math.min(list_tabs.length - 1, index + 1)
                        ];
                    if (next !== undefined && next !== tab()) {
                        window.location.hash = channels_tab_hash(next);
                    }
                    return true;
                }
                case "Shift+S":
                    if (selected === undefined || !can_toggle_subscription(state, selected)) {
                        return false;
                    }
                    on_toggle(selected);
                    return true;
                case "Shift+V":
                    if (selected === undefined) {
                        return false;
                    }
                    window.location.hash = narrow_to_hash(
                        {kind: "channel", channel_id: selected.stream_id},
                        make_narrow_url_context(state),
                    );
                    return true;
                default:
                    if (!can_create_channels(state)) {
                        return false;
                    }
                    window.location.hash = new_channel_hash;
                    return true;
            }
        },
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
                <ChannelsTabs tab={tab()} />
                <SortToggle sort={sort()} on_change={set_sort} />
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
                <Show when={has_archived_channels() || folders().length > 0}>
                    <div class="channels-overlay-selects">
                        <Show when={has_archived_channels()}>
                            <SettingsSelect
                                class="channels-overlay-archived-filter"
                                label={$t({defaultMessage: "Filter by archived status"})}
                                value={archived()}
                                options={[
                                    {
                                        value: "non_archived",
                                        label: $t({defaultMessage: "Non-archived channels"}),
                                    },
                                    {
                                        value: "archived",
                                        label: $t({defaultMessage: "Archived channels"}),
                                    },
                                    {
                                        value: "all",
                                        label: $t({defaultMessage: "Archived and non-archived"}),
                                    },
                                ]}
                                on_change={(value) => {
                                    set_archived(
                                        value === "archived" || value === "all"
                                            ? value
                                            : "non_archived",
                                    );
                                }}
                            />
                        </Show>
                        <Show when={folders().length > 0}>
                            <SettingsSelect
                                class="channels-overlay-folder-filter"
                                label={$t({defaultMessage: "Filter by folder"})}
                                tooltip={folder_filter_tooltip(state, folder())}
                                value={String(folder())}
                                options={[
                                    {value: "any", label: folder_filter_name(state, "any")},
                                    ...(offers_uncategorized()
                                        ? [
                                              {
                                                  value: "uncategorized",
                                                  label: folder_filter_name(state, "uncategorized"),
                                              },
                                          ]
                                        : []),
                                    ...folders().map((each) => ({
                                        value: String(each.id),
                                        label: each.name,
                                    })),
                                ]}
                                on_change={(value) => {
                                    set_folder(
                                        value === "any" || value === "uncategorized"
                                            ? value
                                            : Number(value),
                                    );
                                }}
                            />
                        </Show>
                    </div>
                </Show>
            </div>
            <Show when={error()}>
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
                        <p class="channels-overlay-empty-message">{empty_message()}</p>
                        <Show
                            when={
                                props.filter.trim() === "" &&
                                tab() !== "all" &&
                                !is_current_user_guest(state)
                            }
                        >
                            <a class="channels-overlay-empty-link" href={channels_tab_hash("all")}>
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
                                is_subscribed={
                                    pending()[channel().stream_id] ??
                                    is_subscribed(channel().stream_id)
                                }
                                is_pending={pending()[channel().stream_id] !== undefined}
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
                        on_submit={async () => toggle(channel())}
                        on_close={() => {
                            set_confirming_unsubscribe(undefined);
                        }}
                    />
                )}
            </Show>
        </>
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
    // Esc closes the overlay, even from its filter or form, before the
    // compose box or a sidebar under it sees the key.
    use_hotkeys({
        keys: ["Escape"],
        priority: hotkey_priority.overlay,
        while_typing: true,
        overlay: () => dialog,
        run() {
            props.on_close();
            return true;
        },
    });
    return (
        <Modal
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
            <div class="channels-overlay-panel">
                <header class="channels-overlay-header">
                    <Show when={open_channel_id()}>
                        {(channel_id) => (
                            <OverlayBackLink
                                href={channels_tab_hash(
                                    is_subscribed_to(state, channel_id()) ? "subscribed" : "all",
                                )}
                                label={$t({defaultMessage: "Back to channels"})}
                            />
                        )}
                    </Show>
                    <h2 id={title_id} class="channels-overlay-title">
                        {is_creating()
                            ? $t({defaultMessage: "Create channel"})
                            : $t({defaultMessage: "Channels"})}
                    </h2>
                    <Show when={can_create() && !is_creating()}>
                        <ButtonLink
                            variant="primary"
                            class="channels-overlay-create"
                            data-tooltip={$t({defaultMessage: "Create new channel"})}
                            data-tooltip-hotkey="N"
                            href={new_channel_hash}
                        >
                            <PlusIcon class="channels-overlay-create-icon" />
                            {$t({defaultMessage: "Create channel"})}
                        </ButtonLink>
                    </Show>
                    <button
                        type="button"
                        class="channels-overlay-close"
                        aria-label={$t({defaultMessage: "Close"})}
                        onClick={() => {
                            props.on_close();
                        }}
                    >
                        <CloseIcon class="channels-overlay-close-icon" />
                    </button>
                </header>
                <Show
                    when={is_creating()}
                    fallback={
                        <div class="channels-overlay-body">
                            <div class="channels-overlay-list-pane">
                                <ChannelList
                                    route={props.route}
                                    filter={filter()}
                                    on_filter={set_filter}
                                    dialog={() => dialog}
                                />
                            </div>
                            <div class="channels-overlay-settings-pane">
                                <SettingsPane route={props.route} />
                            </div>
                        </div>
                    }
                >
                    <CreateChannelForm
                        folder_id={props.route.kind === "new" ? props.route.folder_id : undefined}
                        // As the web app, what the user looked for
                        // and did not find names the new channel.
                        initial_name={filter().trim()}
                    />
                </Show>
            </div>
        </Modal>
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
