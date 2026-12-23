// The list of the Channels overlay, with what filters and sorts it, as
// the web app's stream_settings_ui.ts.

import type {JSX} from "@solidjs/web";
import {Show, createEffect, createMemo, createSignal, onSettled, untrack} from "solid-js";

import {error_text} from "../api/error_text.ts";
import {hotkey_priority, is_typing_target, use_hotkeys} from "../hotkeys/hotkey_dispatcher.ts";
import {$t} from "../i18n.ts";
import {overlay_shows_both_panes} from "../layout/media_query.ts";
import {reading_order_key} from "../layout/page_direction.ts";
import {open_narrow} from "../routing/open_view.ts";
import {SettingsFilterInput, SettingsSelect} from "../settings/settings_controls.tsx";
import {use_app} from "../state/app_context.ts";
import {find_channel, is_subscribed_to} from "../state/channel_info.ts";
import {is_current_user_guest} from "../state/permissions.ts";
import type {ChannelInfo} from "../state/types.ts";
import {LazyRows, draw_rows_near} from "../views/lazy_rows.tsx";

import type {ArchivedFilter, ChannelSort, ShownList} from "./browse_channels.ts";
import {browse_channels, in_archived_filter, next_shown_list} from "./browse_channels.ts";
import {
    can_create_channels,
    can_toggle_subscription,
    would_lose_access,
} from "./channel_permissions.ts";
import {remembered_tab} from "./channel_settings_pane.tsx";
import {ChannelRow} from "./channels_list_row.tsx";
import {ChannelsTabs, SortToggle} from "./channels_list_toolbar.tsx";
import type {ChannelsRoute, ChannelsTab, FolderFilter} from "./channels_route.ts";
import {
    channel_settings_hash,
    channels_tab_hash,
    clear_folder_filter_request,
    folder_filter_request,
    new_channel_hash,
} from "./channels_route.ts";
import {folder_filter_name, folder_filter_tooltip} from "./folder_filter.ts";
import {UnsubscribeDialog} from "./unsubscribe_dialog.tsx";

const list_tabs: readonly ChannelsTab[] = ["subscribed", "available", "all"];

export function ChannelList(props: {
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
                          {defaultMessage: "Error subscribing: {error}"},
                          {error: error_text(request_error)},
                      )
                    : $t(
                          {defaultMessage: "Error unsubscribing: {error}"},
                          {error: error_text(request_error)},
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
                    open_narrow(state, {kind: "channel", channel_id: selected.stream_id});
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
