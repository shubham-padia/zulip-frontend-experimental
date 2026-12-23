// The left sidebar: a filter, the views, the direct message
// conversations, then the channels in sections, with the topics of
// the current channel. Its content follows zulip/zulip's
// web/templates/left_sidebar.hbs, web/src/stream_list.ts and
// web/src/pm_list.ts; its look is the Frosted design's.

import type {JSX} from "@solidjs/web";
import {
    For,
    Show,
    createEffect,
    createMemo,
    createSignal,
    flush,
    onSettled,
    untrack,
} from "solid-js";

import {move_focus_with_arrow_key} from "../arrow_key_focus.ts";
import {BrowseChannelsButton, BrowseChannelsLink} from "../channels/browse_channels_link.tsx";
import {can_create_channels} from "../channels/channel_permissions.ts";
import {compose_drafts} from "../compose/compose_drafts.ts";
import {hotkey_priority, use_hotkeys} from "../hotkeys/hotkey_dispatcher.ts";
import {$t} from "../i18n.ts";
import {SearchIcon} from "../icons.tsx";
import {is_dm_feed, narrow_place} from "../narrow_place.ts";
import type {Narrow} from "../narrow_url.ts";
import {listed_visibility_policy} from "../popovers/kept_topic_visibility.ts";
import {is_resolved} from "../resolved_topic.ts";
import {
    history_entry_shows_all_topics,
    set_history_entry_shows_all_topics,
} from "../routing/history_entry.ts";
import {open_narrow} from "../routing/open_view.ts";
import {use_app} from "../state/app_context.ts";
import {topics_with_local_echoes} from "../state/local_echoes.ts";
import {make_narrow_url_context} from "../state/narrow_url_context.ts";
import type {Channel} from "../state/types.ts";
import {shared_unread_counts} from "../state/unread_counts.ts";
import {topics_with_unread_mentions} from "../state/unread_mention_topics.ts";
import {get_visibility_policy} from "../state/user_topics.ts";
import {draw_rows_near} from "../views/lazy_rows.tsx";

import {ChannelListContext} from "./channel_list_context.ts";
import type {ChannelListContextValue} from "./channel_list_context.ts";
import {ChannelSectionView} from "./channel_section.tsx";
import {
    folder_id_of,
    name_matches_search_term,
    sort_channel_sections,
    title_matches_search_term,
} from "./channel_sort.ts";
import {create_collapsed_sections} from "./collapsed_sections.ts";
import {active_conversation_key, get_dm_list} from "./dm_list_data.ts";
import {DmRow} from "./dm_row.tsx";
import {DmSection} from "./dm_section.tsx";
import {FilterClearButton} from "./filter_clear_button.tsx";
import "./left_sidebar.css";
import {
    AddChannelsButton,
    FolderMenuButton,
    LeftSidebarMenuButton,
} from "./left_sidebar_menu_buttons.tsx";
import type {BuiltInView, SidebarView} from "./navigation_views.ts";
import {get_sidebar_views, primary_condensed_views} from "./navigation_views.ts";
import {use_new_unread_highlight} from "./new_unread_highlight.ts";
import {open_clicked_channel} from "./open_clicked_channel.ts";
import {create_row_cursor} from "./row_cursor.ts";
import {sidebar_narrow, sidebar_narrow_view} from "./sidebar_narrow.ts";
import {UnreadCount} from "./sidebar_row_parts.tsx";
import {use_stuck_headings} from "./stuck_headings.ts";
import type {TopicMenuHook} from "./topic_list.tsx";
import {sidebar_topic_menu} from "./topic_list.tsx";
import type {TopicList as TopicListData, TopicStateFilter} from "./topic_list_data.ts";
import {
    get_topic_list,
    make_topic_search,
    offers_topic_search,
    parse_topic_search,
    topic_matches_search_term,
} from "./topic_list_data.ts";
import {ViewsSection} from "./views_section.tsx";
import {ZoomedChannel} from "./zoomed_channel.tsx";
import {ZoomedDms} from "./zoomed_dms.tsx";
import {ZoomedTopicsHeader} from "./zoomed_topics.tsx";

// The hashes of the views that are not narrows, as the web app's.
const view_hashes: [BuiltInView, string[]][] = [
    ["inbox", ["#inbox"]],
    ["recent", ["#recent", "#recent_topics"]],
    ["drafts", ["#drafts"]],
    ["scheduled", ["#scheduled"]],
    ["reminders", ["#reminders"]],
];

// Takes the current narrow, or undefined in a view that is not a
// narrow, and the location's hash, which names such views.
// topic_menu replaces the topic rows' menu, which is the sidebar's
// topic popover by default.
export function LeftSidebar(props: {
    narrow: Narrow | undefined;
    hash: string;
    topic_menu?: TopicMenuHook;
}): JSX.Element {
    const {state, actions} = use_app();
    const url_context = make_narrow_url_context(state);
    const drafts = compose_drafts(state);

    const [search_text, set_search_text] = createSignal("");
    const search_term = createMemo(() => search_text().trim());
    // As in Zulip, "topic:" searches the topics of every channel, and
    // nothing else.
    const topic_search_term = createMemo(() => parse_topic_search(search_term()));
    const is_topic_search = (): boolean => topic_search_term() !== undefined;
    const name_matches_search = (name: string): boolean =>
        !is_topic_search() && name_matches_search_term(name, search_term());
    const title_matches_search = (title: string): boolean =>
        !is_topic_search() && title_matches_search_term(title, search_term());
    // As Zulip's pm_list zoom_in, "More conversations" zooms the
    // sidebar into all the conversations, with their own filter, in
    // place of everything else.
    const [dms_zoomed, set_dms_zoomed] = createSignal(false);
    // The channel whose topics the sidebar is zoomed in to, as Zulip's
    // "Show all topics", and the zoomed-in list's filter.
    const [zoomed_channel_id, set_zoomed_channel_id] = createSignal<number | undefined>(undefined);
    const [topic_search_text, set_topic_search_text] = createSignal("");
    const [topic_state_filter, set_topic_state_filter] = createSignal<TopicStateFilter | undefined>(
        undefined,
    );
    let topic_filter_input: HTMLInputElement | undefined;
    let filter_input: HTMLInputElement | undefined;

    const {counts} = shared_unread_counts(state);
    const current = createMemo(() => sidebar_narrow(props.narrow, state), {
        equals: (a, b) => a?.channel_id === b?.channel_id && a?.topic === b?.topic,
    });
    const current_channel_id = createMemo(() => current()?.channel_id);
    const current_topic = createMemo(() => current()?.topic);
    const zoomed_channel = createMemo((): Channel | undefined => {
        const channel_id = zoomed_channel_id();
        return channel_id === undefined ? undefined : state.channels[channel_id];
    });
    // As in Zulip, going to another channel, or out of the channels,
    // zooms out; going to another topic of the channel does not. Going
    // back to where the sidebar was zoomed in zooms in again.
    createEffect(
        () => ({channel_id: current_channel_id(), narrow: props.narrow}),
        ({channel_id}) => {
            if (channel_id !== undefined && channel_id === untrack(zoomed_channel_id)) {
                set_history_entry_shows_all_topics(true);
                return;
            }
            const zooms_in = channel_id !== undefined && history_entry_shows_all_topics();
            if (zooms_in) {
                set_dms_zoomed(false);
                set_topic_search_text("");
                set_topic_state_filter(undefined);
            }
            set_zoomed_channel_id(zooms_in ? channel_id : undefined);
        },
    );
    const current_view = createMemo((): BuiltInView | undefined => {
        const narrow = props.narrow;
        if (narrow === undefined) {
            for (const [view, hashes] of view_hashes) {
                if (hashes.includes(props.hash)) {
                    return view;
                }
            }
            return undefined;
        }
        return sidebar_narrow_view(narrow, state.current_user_id);
    });
    const active_dm_key = createMemo(() => active_conversation_key(props.narrow, state));

    const is_topic_muted = (channel_id: number, topic: string): boolean =>
        get_visibility_policy(state, channel_id, topic) === "muted";
    // What the sidebar's filter looks for in a channel's topics. As in
    // Zulip, a channel found by its name shows all its topics.
    const sidebar_topic_term = (channel: Channel): string =>
        topic_search_term() ?? (name_matches_search(channel.name) ? "" : search_term());
    function channel_topic_list(channel: Channel): TopicListData | undefined {
        const zoomed = zoomed_channel();
        // Copied, since most topics have none: looking each topic up
        // in the store would track every topic of the channel.
        const unread_counts = {...state.unread_topic_counts[channel.stream_id]};
        const list = get_topic_list(topics_with_local_echoes(state, channel.stream_id), {
            active_topic: channel.stream_id === current_channel_id() ? current_topic() : undefined,
            // Read from the store, rather than from counts(), so that
            // the list follows its own channel's unread messages, not
            // every channel's.
            unread_count: (topic) => unread_counts[topic.toLowerCase()] ?? 0,
            visibility_policy: (topic) => listed_visibility_policy(state, channel.stream_id, topic),
            channel_is_muted: channel.is_muted,
            topics_with_unread_mentions: topics_with_unread_mentions(state, channel.stream_id),
            zoomed: zoomed !== undefined,
            search_term:
                zoomed === undefined ? sidebar_topic_term(channel) : topic_search_text().trim(),
            topic_state_filter: zoomed === undefined ? undefined : topic_state_filter(),
            empty_topic_display_name: state.realm.realm_empty_topic_display_name,
        });
        return list.items.length > 0 || list.has_more ? list : undefined;
    }
    const topic_list = createMemo((): TopicListData | undefined => {
        const channel_id = zoomed_channel()?.stream_id ?? current_channel_id();
        const channel = channel_id === undefined ? undefined : state.channels[channel_id];
        return channel === undefined ? undefined : channel_topic_list(channel);
    });

    // Zooms in to a channel's topics, going to the channel first if
    // it is not the current one.
    function zoom_in(channel_id: number): void {
        if (channel_id !== current_channel_id()) {
            open_narrow(state, {kind: "channel", channel_id});
        }
        set_topic_search_text("");
        set_topic_state_filter(undefined);
        set_zoomed_channel_id(channel_id);
        set_history_entry_shows_all_topics(true);
        // As in Zulip, the topic filter takes focus.
        requestAnimationFrame(() => {
            topic_filter_input?.focus();
            place_glide(true);
        });
    }
    function zoom_out(): void {
        const channel_id = zoomed_channel_id();
        // What had the focus in the zoomed-in sidebar goes away, so the
        // focus moves to the channel in the list.
        const moves_focus =
            document.activeElement?.closest(".left-sidebar-topics-zoomed") instanceof Element;
        set_zoomed_channel_id(undefined);
        set_history_entry_shows_all_topics(false);
        set_topic_search_text("");
        set_topic_state_filter(undefined);
        if (moves_focus && channel_id !== undefined) {
            flush();
            scroll_element
                ?.querySelector<HTMLElement>(
                    `.channel-row[data-channel-id="${CSS.escape(String(channel_id))}"]`,
                )
                ?.focus();
        }
        requestAnimationFrame(() => {
            place_glide(true);
        });
    }
    // Esc, when nothing before it in Zulip's order takes it, goes back
    // to the channels.
    use_hotkeys({
        keys: ["Escape"],
        priority: hotkey_priority.app,
        run() {
            if (zoomed_channel() === undefined) {
                return false;
            }
            zoom_out();
            return true;
        },
    });
    // As Zulip's query_streams: Q filters the left sidebar, or, zoomed
    // in, the channel's topics. AppLayout shows a hidden sidebar
    // first; one still off screen is left alone.
    use_hotkeys({
        keys: ["Q"],
        priority: hotkey_priority.app,
        run() {
            const input = zoomed_channel() === undefined ? filter_input : topic_filter_input;
            if (input?.isConnected !== true || input.getClientRects().length === 0) {
                return false;
            }
            input.focus();
            input.select();
            return true;
        },
    });
    // As Zulip, the filter also finds the current channel by its
    // topics, and a topic search finds any channel. A muted topic, or
    // one without messages, counts only while it is the current one.
    const has_matching_topic = (channel: Channel): boolean => {
        const matches = (topic: string): boolean =>
            topic_matches_search_term(
                topic,
                topic_search_term() ?? search_term(),
                state.realm.realm_empty_topic_display_name,
            );
        const topic = current_topic();
        if (channel.stream_id === current_channel_id()) {
            if (topic !== undefined && matches(topic)) {
                return true;
            }
        } else if (!is_topic_search()) {
            return false;
        }
        return topics_with_local_echoes(state, channel.stream_id).some(
            (summary) =>
                !is_topic_muted(channel.stream_id, summary.topic) && matches(summary.topic),
        );
    };
    const sections = createMemo(() =>
        sort_channel_sections(state, search_term(), has_matching_topic, is_topic_search()),
    );
    const collapsed_sections = create_collapsed_sections(state, {
        channel_sections: sections,
        is_searching: () => search_term() !== "",
    });
    // A search shows what it finds in every section.
    const is_collapsed = (id: string): boolean =>
        search_term() === "" && collapsed_sections.is_collapsed(id);
    // As in Zulip, a filter that matches the heading shows the
    // conversations as without one.
    const dm_search_term = createMemo(() =>
        title_matches_search($t({defaultMessage: "Direct messages"})) ? "" : search_term(),
    );
    const dm_list = createMemo(() =>
        get_dm_list(state, {
            active_key: active_dm_key(),
            show_all: false,
            search_term: dm_search_term(),
        }),
    );
    // As in Zulip, the heading shows without conversations, for its
    // button to start one, but not when the filter hides them all, nor
    // for spectators.
    const show_dm_section = (): boolean =>
        !is_topic_search() &&
        !state.is_spectator &&
        (dm_list().items.length > 0 || dm_list().has_more || search_term() === "");

    function scroll_to_top(): void {
        if (scroll_element !== undefined) {
            scroll_element.scrollTop = 0;
        }
    }
    // The heading stays at the top of the sidebar. As in Zulip, when
    // the conversations are above, a click goes to them rather than
    // hiding them.
    function toggle_dm_section(): void {
        if (is_collapsed("dms") || (scroll_element?.scrollTop ?? 0) === 0) {
            collapsed_sections.toggle("dms");
        }
        scroll_to_top();
    }
    // Zoomed in to a channel's topics, the heading goes back to the
    // direct messages, above the channels.
    function zoom_out_to_dms(): void {
        zoom_out();
        if (is_collapsed("dms")) {
            collapsed_sections.toggle("dms");
        }
        flush();
        scroll_element
            ?.querySelector<HTMLElement>(":scope .dm-section .left-sidebar-section-toggle")
            ?.focus();
        scroll_to_top();
    }
    // As in Zulip, the feed of all direct messages shows the section.
    createEffect(
        () => is_dm_feed(props.narrow),
        (in_dm_feed) => {
            if (!in_dm_feed) {
                return;
            }
            if (untrack(() => is_collapsed("dms"))) {
                collapsed_sections.toggle("dms");
            }
            scroll_to_top();
        },
    );

    let more_dms_button: HTMLButtonElement | undefined;
    function zoom_in_dms(): void {
        set_dms_zoomed(true);
        // Its filter takes the focus now, not after the click.
        flush();
    }
    function zoom_out_dms(): void {
        set_dms_zoomed(false);
        flush();
        more_dms_button?.focus();
    }

    const all_views = createMemo((): SidebarView[] =>
        get_sidebar_views(state, {
            counts: counts(),
            draft_count: drafts.count(),
            url_context,
        }),
    );
    // The views section's rows: the pinned views, and the current
    // view even if it is not pinned. A search looks through every
    // view, and one that matches the heading finds them all.
    const views = createMemo((): SidebarView[] => {
        if (search_term() === "") {
            return all_views().filter((view) => view.is_pinned || view.id === current_view());
        }
        const matches_heading = title_matches_search($t({defaultMessage: "Views"}));
        return all_views().filter((view) => matches_heading || title_matches_search(view.label));
    });
    const has_more_views = (): boolean =>
        search_term() === "" && all_views().some((view) => !view.is_pinned);
    const condensed_views = createMemo((): SidebarView[] => primary_condensed_views(all_views()));

    const has_matches = (): boolean =>
        views().length > 0 ||
        show_dm_section() ||
        sections().length > 0 ||
        offers_topic_search(search_term());

    async function open_channel(channel_id: number): Promise<void> {
        // A channel in a collapsed section is there to click on only
        // while it is the current one; its section opens, as Zulip's
        // does.
        const section = sections().find((candidate) =>
            [
                ...candidate.channels,
                ...candidate.muted_channels,
                ...candidate.inactive_channels,
            ].some((channel) => channel.stream_id === channel_id),
        );
        if (section !== undefined && collapsed_sections.is_collapsed(section.id)) {
            collapsed_sections.toggle(section.id);
        }
        set_search_text("");
        await open_clicked_channel(channel_id, {state, actions}, () => props.narrow);
    }

    const channel_list: ChannelListContextValue = {
        narrow: () => props.narrow,
        current_channel_id,
        // As in Zulip, the channel is highlighted unless a topic is.
        is_channel_view: (channel_id) =>
            current_channel_id() === channel_id && current_topic() === undefined,
        shown_topics(channel, zoomed) {
            if (zoomed || channel.stream_id === current_channel_id()) {
                return topic_list();
            }
            return is_topic_search() ? channel_topic_list(channel) : undefined;
        },
        topic_menu: () => props.topic_menu ?? sidebar_topic_menu,
        open_channel,
        zoom_in,
    };

    // The rows and headings that show, in order. As in Zulip, the link
    // to browse channels is not one of them. The rows around the given
    // one, which a key is about to move from, are drawn first.
    function shown_rows(from: Element | undefined): HTMLElement[] {
        if (scroll_element !== undefined && from !== undefined) {
            draw_rows_near(scroll_element, from, scroll_element.clientHeight);
        }
        return [
            ...(scroll_element?.querySelectorAll<HTMLElement>(
                ".left-sidebar-row:not(.browse-channels-link), .left-sidebar-section-toggle",
            ) ?? []),
        ].filter(
            (row) =>
                row.closest("[hidden]") === null &&
                !(untrack(is_topic_search) && row.classList.contains("channel-row")),
        );
    }
    const is_heading = (row: HTMLElement): boolean =>
        row.classList.contains("left-sidebar-section-toggle");
    let topic_search_offer: HTMLButtonElement | undefined;
    function search_all_topics(): void {
        set_search_text(make_topic_search(search_term()));
        flush();
        filter_input?.focus();
        filter_input?.setSelectionRange(filter_input.value.length, filter_input.value.length);
    }
    const cursor = create_row_cursor({
        // As in Zulip's LeftSidebarListCursor, so that the headings that
        // stay at the top don't cover the row.
        scroll_to: "center",
        rows: shown_rows,
        // The offer to search all topics comes after any match.
        first_row: (rows) =>
            rows.find((row) => !is_heading(row) && row !== topic_search_offer) ??
            rows.find((row) => row === topic_search_offer),
        open(row) {
            row.click();
            // As in Zulip, going somewhere clears the filter and
            // leaves it.
            if (
                !is_heading(row) &&
                row !== topic_search_offer &&
                !row.classList.contains("left-sidebar-hidden-channels-toggle")
            ) {
                set_search_text("");
                filter_input?.blur();
            }
        },
    });
    // The zoomed-in list's filter, whose cursor moves through the
    // channel's topics only.
    const topic_cursor = create_row_cursor({
        scroll_to: "nearest",
        rows: (from) => shown_rows(from).filter((row) => row.classList.contains("topic-row")),
        first_row: (rows) => rows[0],
        open(row) {
            row.click();
        },
    });
    // As in Zulip, a new search starts at the top of the sidebar, and
    // clearing it goes back to where the user was.
    let scroll_before_search = 0;
    createEffect(
        search_term,
        (term, previous = "") => {
            if (scroll_element === undefined) {
                return;
            }
            if (term === "") {
                scroll_element.scrollTop = scroll_before_search;
            } else {
                if (previous === "") {
                    scroll_before_search = scroll_element.scrollTop;
                }
                scroll_element.scrollTop = 0;
            }
            if (document.activeElement === filter_input) {
                cursor.reset(term !== "");
            }
        },
        {defer: true},
    );
    let scroll_before_topic_search = 0;
    createEffect(
        () => [topic_search_text().trim(), topic_state_filter()] as const,
        ([term, state_filter], previous) => {
            const previous_term = previous?.[0] ?? "";
            if (scroll_element !== undefined && term !== previous_term) {
                if (previous_term === "") {
                    scroll_before_topic_search = scroll_element.scrollTop;
                }
                scroll_element.scrollTop = term === "" ? scroll_before_topic_search : 0;
            }
            if (topic_filter_input !== undefined && document.activeElement === topic_filter_input) {
                topic_cursor.reset(term !== "" || state_filter !== undefined);
            }
        },
        {defer: true},
    );

    // The current row is marked by a chip that glides from row to row
    // as the view changes. It appears in place the first time.
    let scroll_element: HTMLDivElement | undefined;
    let glide_element: HTMLDivElement | undefined;
    let content_element: HTMLDivElement | undefined;
    use_new_unread_highlight(() => scroll_element);
    use_stuck_headings(() => scroll_element);
    function reveal(element: Element, container: Element): void {
        const rect = element.getBoundingClientRect();
        const container_rect = container.getBoundingClientRect();
        // The headings that stay at the top cover what is below them.
        const covered_px = Number.parseFloat(getComputedStyle(container).scrollPaddingTop) || 0;
        if (rect.top < container_rect.top + covered_px || rect.bottom > container_rect.bottom) {
            element.scrollIntoView({block: "nearest"});
        }
    }
    // Where the row is in the scrolled list, once the sections, which
    // slide in as the app opens, are in place.
    function row_offset(row: HTMLElement, container: HTMLElement): number {
        let top = 0;
        let element: Element | null = row;
        while (element instanceof HTMLElement && element !== container) {
            top += element.offsetTop;
            element = element.offsetParent;
        }
        return top;
    }
    function place_glide(reveal_row: boolean): void {
        if (scroll_element === undefined || glide_element === undefined) {
            return;
        }
        const row = scroll_element.querySelector<HTMLElement>(
            ".left-sidebar-row[aria-current='page']",
        );
        if (row === null || row.closest("[hidden]") !== null) {
            glide_element.classList.remove("left-sidebar-glide-visible");
            return;
        }
        glide_element.classList.toggle(
            "left-sidebar-glide-instant",
            !glide_element.classList.contains("left-sidebar-glide-visible"),
        );
        glide_element.style.transform = `translateY(${row_offset(row, scroll_element)}px)`;
        glide_element.style.height = `${row.offsetHeight}px`;
        glide_element.classList.add("left-sidebar-glide-visible");
        if (reveal_row) {
            reveal(row, scroll_element);
        }
    }
    // As the web app's scroll_stream_into_view, a channel the user goes
    // to shows with the topics below it.
    function reveal_channel(): void {
        const channel = scroll_element
            ?.querySelector(".left-sidebar-row[aria-current='page']")
            ?.closest(".channel-item");
        if (scroll_element !== undefined && channel !== null && channel !== undefined) {
            reveal(channel, scroll_element);
        }
    }
    createEffect(
        () => {
            const channel_id = narrow_place(props.narrow).channel_id;
            return {
                view: [props.narrow, props.hash],
                channel_id,
                has_topics: channel_id !== undefined && (state.topics[channel_id] ?? []).length > 0,
            };
        },
        ({channel_id, has_topics}, previous) => {
            const reveals_channel =
                channel_id !== previous?.channel_id || has_topics !== previous?.has_topics;
            requestAnimationFrame(() => {
                if (reveals_channel) {
                    reveal_channel();
                }
                place_glide(true);
            });
        },
    );
    // As in Zulip, pinning a channel, which moves the channels, keeps
    // the current one in view.
    createEffect(
        () => Object.values(state.channels).filter((channel) => channel.pin_to_top).length,
        (pinned_count, previous) => {
            if (previous !== undefined && pinned_count > previous) {
                requestAnimationFrame(reveal_channel);
            }
        },
    );
    onSettled(() => {
        // Rows also move without the view changing, such as when a
        // section collapses or the filter changes.
        const observer =
            typeof ResizeObserver === "undefined"
                ? undefined
                : new ResizeObserver(() => {
                      // Placing the chip in the next frame avoids the
                      // "ResizeObserver loop" error.
                      requestAnimationFrame(() => {
                          place_glide(false);
                      });
                  });
        if (content_element !== undefined) {
            observer?.observe(content_element);
        }
        return () => {
            observer?.disconnect();
        };
    });

    return (
        <ChannelListContext value={channel_list}>
            <div
                class={[
                    "left-sidebar",
                    {"left-sidebar-topics-zoomed": zoomed_channel() !== undefined},
                ]}
            >
                <div
                    class="left-sidebar-top"
                    hidden={dms_zoomed() || zoomed_channel() !== undefined}
                >
                    <label class="left-sidebar-filter">
                        <SearchIcon class="left-sidebar-filter-icon" />
                        <input
                            ref={(element) => {
                                filter_input = element;
                            }}
                            type="text"
                            class="left-sidebar-filter-input"
                            placeholder={$t({defaultMessage: "Filter left sidebar"})}
                            aria-label={$t({defaultMessage: "Filter left sidebar"})}
                            data-tooltip={$t({defaultMessage: "Filter left sidebar"})}
                            data-tooltip-hotkey="Q"
                            autocomplete="off"
                            value={search_text()}
                            onInput={(event) => {
                                set_search_text(event.currentTarget.value);
                            }}
                            onFocus={() => {
                                cursor.reset(search_term() !== "");
                            }}
                            onBlur={cursor.clear}
                            onKeyDown={(event) => {
                                // As in Zulip, Esc clears the filter and
                                // leaves it.
                                if (!cursor.handle_key(event) && event.key === "Escape") {
                                    event.preventDefault();
                                    event.stopPropagation();
                                    set_search_text("");
                                    event.currentTarget.blur();
                                }
                            }}
                        />
                        <Show when={search_text() !== ""}>
                            <FilterClearButton
                                on_clear={() => {
                                    set_search_text("");
                                    filter_input?.focus();
                                }}
                            />
                        </Show>
                    </label>
                    <Show when={!state.is_spectator}>
                        <AddChannelsButton />
                        <LeftSidebarMenuButton set_all_collapsed={collapsed_sections.set_all} />
                    </Show>
                </div>
                {/* As in Zulip, the direct messages' heading, with their
                unread count, stays while the sidebar shows a channel's
                topics. */}
                <Show when={zoomed_channel() !== undefined && !state.is_spectator}>
                    <div class="left-sidebar-zoomed-dms">
                        <DmSection
                            narrow={props.narrow}
                            collapsed={true}
                            on_toggle={zoom_out_to_dms}
                        />
                    </div>
                </Show>
                <Show when={zoomed_channel() !== undefined}>
                    <ZoomedTopicsHeader
                        search_text={topic_search_text()}
                        on_search_input={set_topic_search_text}
                        state_filter={topic_state_filter()}
                        on_state_filter={set_topic_state_filter}
                        allow_resolved_filters={(
                            state.topics[zoomed_channel_id() ?? -1] ?? []
                        ).some((summary) => is_resolved(summary.topic))}
                        on_back={zoom_out}
                        cursor={topic_cursor}
                        input_ref={(element) => {
                            topic_filter_input = element;
                        }}
                    />
                </Show>
                <div
                    ref={(element) => {
                        scroll_element = element;
                    }}
                    class="left-sidebar-scroll"
                    data-lazy-scroller=""
                    hidden={dms_zoomed()}
                    // As in Zulip, a drag does not pick up a row's link.
                    onDragStart={(event) => {
                        event.preventDefault();
                    }}
                    onKeyDown={(event) => {
                        move_focus_with_arrow_key(event, {
                            rows: shown_rows(
                                event.target instanceof Element ? event.target : undefined,
                            ),
                            row_beside: (element) =>
                                element
                                    .closest(".left-sidebar-item, .left-sidebar-section-header")
                                    ?.querySelector<HTMLElement>(
                                        ".left-sidebar-row, .left-sidebar-section-toggle",
                                    ),
                        });
                    }}
                >
                    <div
                        ref={(element) => {
                            glide_element = element;
                        }}
                        class="left-sidebar-glide"
                        aria-hidden="true"
                    />
                    <div
                        ref={(element) => {
                            content_element = element;
                        }}
                        class={[
                            "left-sidebar-content",
                            {"left-sidebar-content-with-dms": show_dm_section()},
                        ]}
                    >
                        <Show
                            when={zoomed_channel()}
                            fallback={
                                <>
                                    <Show when={offers_topic_search(search_term())}>
                                        <button
                                            ref={(element) => {
                                                topic_search_offer = element;
                                            }}
                                            type="button"
                                            class="left-sidebar-row left-sidebar-topic-search-offer"
                                            onClick={search_all_topics}
                                        >
                                            <SearchIcon class="view-icon" />
                                            <span class="row-name">
                                                {$t(
                                                    {
                                                        defaultMessage:
                                                            "Search all topics for ‘{query}’",
                                                    },
                                                    {query: search_term()},
                                                )}
                                            </span>
                                        </button>
                                    </Show>
                                    <Show when={views().length > 0 || has_more_views()}>
                                        <ViewsSection
                                            views={views()}
                                            condensed_views={condensed_views()}
                                            has_more_views={has_more_views()}
                                            current_view={current_view()}
                                            collapsed={is_collapsed("views")}
                                            on_toggle={() => {
                                                collapsed_sections.toggle("views");
                                            }}
                                        />
                                    </Show>
                                    <Show when={show_dm_section()}>
                                        <DmSection
                                            narrow={props.narrow}
                                            collapsed={is_collapsed("dms")}
                                            on_toggle={toggle_dm_section}
                                            pinned_rows={
                                                <Show
                                                    when={dm_list().items.find(
                                                        (item) => item.is_active,
                                                    )}
                                                >
                                                    {(item) => (
                                                        <ul class="left-sidebar-list">
                                                            <DmRow item={item()} />
                                                        </ul>
                                                    )}
                                                </Show>
                                            }
                                        >
                                            <ul class="left-sidebar-list">
                                                <For
                                                    each={dm_list().items}
                                                    keyed={(item) => item.key}
                                                >
                                                    {(item) => <DmRow item={item()} />}
                                                </For>
                                                <Show when={dm_list().has_more}>
                                                    <li class="left-sidebar-item">
                                                        <button
                                                            ref={(element) => {
                                                                more_dms_button = element;
                                                            }}
                                                            type="button"
                                                            class="left-sidebar-row left-sidebar-more-row left-sidebar-more-dms"
                                                            onClick={zoom_in_dms}
                                                        >
                                                            <span class="row-name">
                                                                {$t({
                                                                    defaultMessage:
                                                                        "More conversations",
                                                                })}
                                                            </span>
                                                            <UnreadCount
                                                                count={dm_list().more_unread_count}
                                                            />
                                                        </button>
                                                    </li>
                                                </Show>
                                            </ul>
                                        </DmSection>
                                    </Show>
                                    <Show when={sections().length > 0}>
                                        <hr class="left-sidebar-separator" />
                                    </Show>
                                    <For each={sections()} keyed={(section) => section.id}>
                                        {(section, index) => (
                                            <ChannelSectionView
                                                section={section()}
                                                collapsed={is_collapsed(section().id)}
                                                on_toggle={() => {
                                                    collapsed_sections.toggle(section().id);
                                                }}
                                                shows_hidden_channels={collapsed_sections.shows_hidden_channels(
                                                    section().id,
                                                )}
                                                on_toggle_hidden_channels={() => {
                                                    collapsed_sections.toggle_hidden_channels(
                                                        section().id,
                                                    );
                                                }}
                                                is_searching={search_term() !== ""}
                                                // As in Zulip, beside the last channels
                                                // heading, and each folder's.
                                                action={
                                                    <Show when={!state.is_spectator}>
                                                        <Show
                                                            when={
                                                                index() === sections().length - 1 ||
                                                                (folder_id_of(section()) !==
                                                                    undefined &&
                                                                    can_create_channels(state))
                                                            }
                                                        >
                                                            <BrowseChannelsButton
                                                                folder_id={folder_id_of(section())}
                                                            />
                                                        </Show>
                                                        <Show when={folder_id_of(section())}>
                                                            {(folder_id) => (
                                                                <FolderMenuButton
                                                                    folder_id={folder_id()}
                                                                />
                                                            )}
                                                        </Show>
                                                    </Show>
                                                }
                                            />
                                        )}
                                    </For>
                                    <Show when={search_term() === ""}>
                                        <Show
                                            when={state.is_spectator}
                                            fallback={<BrowseChannelsLink />}
                                        >
                                            <button
                                                type="button"
                                                class="left-sidebar-row left-sidebar-more-row left-sidebar-log-in"
                                                onClick={actions.log_in}
                                            >
                                                {$t({defaultMessage: "Log in to browse more"})}
                                            </button>
                                        </Show>
                                    </Show>
                                    <Show when={!has_matches()}>
                                        <p class="left-sidebar-empty">
                                            {$t({defaultMessage: "No matches."})}
                                        </p>
                                    </Show>
                                </>
                            }
                        >
                            {(channel) => (
                                <ZoomedChannel
                                    channel={channel()}
                                    search_text={topic_search_text()}
                                    has_no_matches={
                                        topic_list() === undefined &&
                                        (topic_search_text().trim() !== "" ||
                                            topic_state_filter() !== undefined)
                                    }
                                />
                            )}
                        </Show>
                    </div>
                </div>
                <Show when={dms_zoomed()}>
                    <ZoomedDms narrow={props.narrow} on_back={zoom_out_dms} />
                </Show>
            </div>
        </ChannelListContext>
    );
}
