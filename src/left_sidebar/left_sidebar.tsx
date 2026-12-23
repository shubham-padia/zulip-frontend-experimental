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
    createUniqueId,
    flush,
    onSettled,
    untrack,
} from "solid-js";

import {move_focus_with_arrow_key} from "../arrow_key_focus.ts";
import {vivid_channel_color} from "../channel_color.ts";
import {BrowseChannelsButton, BrowseChannelsLink} from "../channels/browse_channels_link.tsx";
import {can_create_channels} from "../channels/channel_permissions.ts";
import {compose_drafts} from "../compose/compose_drafts.ts";
import {EmojiGlyph} from "../emoji/emoji_glyph.tsx";
import {hotkey_priority, use_hotkeys} from "../hotkeys/hotkey_dispatcher.ts";
import {$t} from "../i18n.ts";
import {
    ArrowLeftIcon,
    BotIcon,
    ChannelIcon,
    ChevronDownIcon,
    CloseIcon,
    SearchIcon,
    UsersIcon,
} from "../icons.tsx";
import {is_dm_feed, narrow_place} from "../narrow_place.ts";
import type {Narrow} from "../narrow_url.ts";
import {channel_topic_list_hash, narrow_to_hash} from "../narrow_url.ts";
import {listed_visibility_policy} from "../popovers/kept_topic_visibility.ts";
import {
    SidebarPopoverButton,
    open_sidebar_popover_at_pointer,
} from "../popovers/sidebar_popover_buttons.tsx";
import {has_view_menu} from "../popovers/view_popover_data.ts";
import {is_resolved} from "../resolved_topic.ts";
import {
    history_entry_shows_all_topics,
    set_history_entry_shows_all_topics,
} from "../routing/history_entry.ts";
import {use_app} from "../state/app_context.ts";
import {dm_conversation_key} from "../state/dm_conversations.ts";
import {topics_with_local_echoes} from "../state/local_echoes.ts";
import {can_post_messages_in_channel} from "../state/message_permissions.ts";
import {make_narrow_url_context} from "../state/narrow_url_context.ts";
import {is_empty_topic_only_channel} from "../state/topics_policy.ts";
import type {Channel} from "../state/types.ts";
import type {CountDisplay} from "../state/unread_counts.ts";
import {
    channel_count_display,
    is_same_count_display,
    section_count_display,
    shared_unread_counts,
    topic_unread_count,
} from "../state/unread_counts.ts";
import {topics_with_unread_mentions} from "../state/unread_mention_topics.ts";
import {get_visibility_policy} from "../state/user_topics.ts";
import type {FoldKind} from "../tooltips/fold_tooltip.tsx";
import {create_fold_tooltip, fold_label} from "../tooltips/fold_tooltip.tsx";
import {
    EXTRA_LONG_HOVER_DELAY_MS,
    LONG_HOVER_DELAY_MS,
    create_tooltip,
} from "../tooltips/tooltip.tsx";
import {UserTooltipContent} from "../tooltips/user_tooltip.tsx";
import {LazyRows, draw_rows_near} from "../views/lazy_rows.tsx";

import {channel_click_narrow} from "./channel_click.ts";
import type {ChannelSection} from "./channel_sort.ts";
import {
    folder_id_of,
    name_matches_search_term,
    sort_channel_sections,
    title_matches_search_term,
} from "./channel_sort.ts";
import {create_collapsed_sections} from "./collapsed_sections.ts";
import type {DmListItem} from "./dm_list_data.ts";
import {get_dm_list} from "./dm_list_data.ts";
import {DmSectionActions, dm_feed_hash} from "./dm_section_actions.tsx";
import {FilterClearButton} from "./filter_clear_button.tsx";
import "./left_sidebar.css";
import {
    AddChannelsButton,
    FolderMenuButton,
    LeftSidebarMenuButton,
} from "./left_sidebar_menu_buttons.tsx";
import {CondensedViews, MoreViewsRow} from "./more_views.tsx";
import type {BuiltInView, SidebarView} from "./navigation_views.ts";
import {get_sidebar_views, home_view, primary_condensed_views} from "./navigation_views.ts";
import {NewTopicButton, NewTopicRow} from "./new_topic_button.tsx";
import {use_new_unread_highlight} from "./new_unread_highlight.ts";
import {create_row_cursor} from "./row_cursor.ts";
import {sidebar_narrow, sidebar_narrow_view} from "./sidebar_narrow.ts";
import {CountMarks, MentionMark, UnreadCount} from "./sidebar_row_parts.tsx";
import {use_stuck_headings} from "./stuck_headings.ts";
import type {TopicMenuHook} from "./topic_list.tsx";
import {TopicList, sidebar_topic_menu} from "./topic_list.tsx";
import type {TopicList as TopicListData, TopicStateFilter} from "./topic_list_data.ts";
import {
    get_topic_list,
    make_topic_search,
    offers_topic_search,
    parse_topic_search,
    topic_matches_search_term,
} from "./topic_list_data.ts";
import {ViewTooltipContent} from "./view_tooltip.tsx";
import {ZoomedTopicsHeader} from "./zoomed_topics.tsx";

// The hashes of the views that are not narrows, as the web app's.
const view_hashes: [BuiltInView, string[]][] = [
    ["inbox", ["#inbox"]],
    ["recent", ["#recent", "#recent_topics"]],
    ["drafts", ["#drafts"]],
    ["scheduled", ["#scheduled"]],
    ["reminders", ["#reminders"]],
];

// A collapsible section. It shows its unread count beside its title
// while it is collapsed, or pointed at, and once collapsed keeps the rows passed as pinned_rows, such as
// the current channel. An action is a control beside the heading,
// such as the button to browse channels.
function SidebarSection(props: {
    title: string;
    kind: FoldKind;
    class?: string;
    count?: CountDisplay;
    collapsed: boolean;
    on_toggle: () => void;
    children: JSX.Element;
    pinned_rows?: JSX.Element;
    action?: JSX.Element;
}): JSX.Element {
    const list_id = createUniqueId();
    const {hover_props, FoldTooltip} = create_fold_tooltip({
        delay_ms: EXTRA_LONG_HOVER_DELAY_MS,
        chevron_selector: ".left-sidebar-section-chevron",
        label: () => fold_label(props.kind, props.collapsed),
    });
    // A title that is cut off shows in full.
    const title_tooltip = create_tooltip({delay_ms: LONG_HOVER_DELAY_MS});
    return (
        <section
            class={[
                "left-sidebar-section",
                props.class,
                {"left-sidebar-section-collapsed": props.collapsed},
            ]}
        >
            <div class="left-sidebar-section-header">
                <h2 class="left-sidebar-section-heading">
                    <button
                        type="button"
                        class="left-sidebar-section-toggle"
                        {...hover_props}
                        aria-expanded={props.collapsed ? "false" : "true"}
                        aria-controls={list_id}
                        onClick={() => {
                            props.on_toggle();
                        }}
                    >
                        <ChevronDownIcon class="left-sidebar-section-chevron" />
                        <span
                            dir="auto"
                            class="left-sidebar-title"
                            onPointerEnter={(event) => {
                                const title = event.currentTarget;
                                if (title.offsetWidth < title.scrollWidth) {
                                    hover_props.onPointerLeave();
                                    title_tooltip.anchor_props.onPointerEnter(event);
                                }
                            }}
                            onPointerLeave={title_tooltip.hide}
                            onPointerDown={title_tooltip.hide}
                        >
                            {props.title}
                        </span>
                        <Show when={props.count}>
                            {(count) => (
                                <span class="left-sidebar-section-marks">
                                    <MentionMark display={count()} />
                                    <Show when={count().count > 0}>
                                        <span
                                            class={[
                                                "left-sidebar-section-count",
                                                {
                                                    "left-sidebar-section-count-muted":
                                                        count().is_muted,
                                                    "unread-count-masked": count().is_masked,
                                                },
                                            ]}
                                        >
                                            {count().count}
                                        </span>
                                    </Show>
                                </span>
                            )}
                        </Show>
                    </button>
                    <FoldTooltip />
                    <title_tooltip.Tooltip>{() => props.title}</title_tooltip.Tooltip>
                </h2>
                {props.action}
            </div>
            <div id={list_id} class="left-sidebar-section-body" hidden={props.collapsed}>
                {props.children}
            </div>
            <Show when={props.collapsed}>{props.pinned_rows}</Show>
        </section>
    );
}

// Zulip's presence circle for a one-on-one conversation, or a group
// icon.
function DmIcon(props: {item: DmListItem}): JSX.Element {
    return (
        <span class="dm-icon">
            <Show
                when={props.item.presence}
                fallback={
                    <Show when={props.item.is_group}>
                        <UsersIcon class="dm-group-icon" />
                    </Show>
                }
            >
                {(presence) => <span class={["dm-presence", `dm-presence-${presence()}`]} />}
            </Show>
        </span>
    );
}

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
    const [dm_filter_text, set_dm_filter_text] = createSignal("");
    // The channel whose topics the sidebar is zoomed in to, as Zulip's
    // "Show all topics", and the zoomed-in list's filter.
    const [zoomed_channel_id, set_zoomed_channel_id] = createSignal<number | undefined>(undefined);
    const [topic_search_text, set_topic_search_text] = createSignal("");
    const [topic_state_filter, set_topic_state_filter] = createSignal<TopicStateFilter | undefined>(
        undefined,
    );
    let topic_filter_input: HTMLInputElement | undefined;
    let filter_input: HTMLInputElement | undefined;

    const {counts, mentions} = shared_unread_counts(state);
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
    // As in Zulip, the channel is highlighted unless a topic is.
    const is_channel_view = (channel_id: number): boolean =>
        current_channel_id() === channel_id && current_topic() === undefined;
    const active_dm_key = createMemo(() => {
        const {user_ids} = narrow_place(props.narrow);
        return user_ids === undefined
            ? undefined
            : dm_conversation_key(user_ids, state.current_user_id);
    });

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

    const can_post_in = (channel: Channel): boolean =>
        !state.is_spectator && can_post_messages_in_channel(state, channel);
    const channel_feed_hash = (channel: Channel): string =>
        narrow_to_hash({kind: "channel", channel_id: channel.stream_id}, url_context);

    // Zooms in to a channel's topics, going to the channel first if
    // it is not the current one.
    function zoom_in(channel_id: number): void {
        if (channel_id !== current_channel_id()) {
            window.location.hash = narrow_to_hash({kind: "channel", channel_id}, url_context);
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
            show_all: dms_zoomed(),
            search_term: dms_zoomed() ? dm_filter_text().trim() : dm_search_term(),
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
    let dm_filter_input: HTMLInputElement | undefined;
    function zoom_in_dms(): void {
        set_dm_filter_text("");
        set_dms_zoomed(true);
        flush();
        dm_filter_input?.focus();
    }
    function zoom_out_dms(): void {
        set_dms_zoomed(false);
        set_dm_filter_text("");
        flush();
        more_dms_button?.focus();
    }
    // The zoomed list's cursor, as Zulip's ListCursor, which the
    // arrow keys move while the filter has focus. It starts on the
    // first row, and shows once the user types or moves it. key is
    // undefined for the first row, and a row that the list loses
    // gives way to the first.
    const [dm_cursor, set_dm_cursor] = createSignal<{
        active: boolean;
        key: string | undefined;
        visible: boolean;
    }>({active: false, key: undefined, visible: false});
    const dm_cursor_key = createMemo((): string | undefined => {
        const cursor = dm_cursor();
        if (!cursor.active) {
            return undefined;
        }
        const items = dm_list().items;
        return items.some((item) => item.key === cursor.key) ? cursor.key : items[0]?.key;
    });
    const highlighted_dm_key = (): string | undefined =>
        dm_cursor().visible ? dm_cursor_key() : undefined;
    function reset_dm_cursor(filter_text: string): void {
        set_dm_cursor({active: true, key: undefined, visible: filter_text !== ""});
    }
    function move_dm_cursor(step: 1 | -1): void {
        const key = dm_cursor_key();
        if (key === undefined) {
            return;
        }
        if (!dm_cursor().visible) {
            set_dm_cursor({active: true, key, visible: true});
            return;
        }
        const items = dm_list().items;
        const index = items.findIndex((item) => item.key === key) + step;
        const next = items[Math.max(0, Math.min(items.length - 1, index))];
        set_dm_cursor({active: true, key: next?.key, visible: true});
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
    const in_home_view = (): boolean => current_view() === home_view(state);

    function ViewRow(row_props: {view: SidebarView}): JSX.Element {
        const is_current = (): boolean => current_view() === row_props.view.id;
        const tooltip = create_tooltip({
            placement: "right",
            delay_ms: EXTRA_LONG_HOVER_DELAY_MS,
        });
        return (
            <li
                class={["left-sidebar-item", "view-item", {"is-active": is_current()}]}
                data-view={row_props.view.id}
            >
                <a
                    class="left-sidebar-row view-row"
                    href={row_props.view.href}
                    aria-current={is_current() ? "page" : undefined}
                    aria-describedby={tooltip.described_by()}
                    {...tooltip.anchor_props}
                >
                    {row_props.view.icon({class: "view-icon"})}
                    <span class="row-name">{row_props.view.label}</span>
                    <UnreadCount count={row_props.view.count} quiet={row_props.view.quiet} />
                </a>
                <tooltip.Tooltip>
                    {() => <ViewTooltipContent view={row_props.view} />}
                </tooltip.Tooltip>
                <Show
                    when={
                        !state.is_spectator &&
                        has_view_menu(state, row_props.view.id, drafts.count())
                    }
                >
                    <SidebarPopoverButton target={{kind: "view", view: row_props.view.id}} />
                </Show>
            </li>
        );
    }

    const channels_count = (channels: readonly Channel[]): CountDisplay =>
        section_count_display(
            counts(),
            mentions(),
            channels.map((channel) => channel.stream_id),
            state.user_settings.web_stream_unreads_count_display_policy,
        );

    const has_matches = (): boolean =>
        views().length > 0 ||
        show_dm_section() ||
        sections().length > 0 ||
        offers_topic_search(search_term());

    // Opens what a click on the channel leads to, as the user's
    // web_channel_default_view says.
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
        const target = (): Narrow | "list_of_topics" | "fetch_topics" => {
            const channel = state.channels[channel_id];
            const topics = state.topics[channel_id] ?? [];
            return channel_click_narrow({
                channel_id,
                default_view: state.user_settings.web_channel_default_view,
                current_narrow: props.narrow,
                is_empty_topic_only: is_empty_topic_only_channel(channel, state.realm),
                topics:
                    topics.length === 0
                        ? undefined
                        : get_topic_list(topics, {
                              active_topic: undefined,
                              unread_count: (topic) =>
                                  topic_unread_count(counts(), channel_id, topic),
                              visibility_policy: (topic) =>
                                  get_visibility_policy(state, channel_id, topic),
                              channel_is_muted: channel?.is_muted ?? false,
                              topics_with_unread_mentions: topics_with_unread_mentions(
                                  state,
                                  channel_id,
                              ),
                              zoomed: false,
                              search_term: "",
                              empty_topic_display_name: state.realm.realm_empty_topic_display_name,
                          }).items,
            });
        };
        let narrow = target();
        if (narrow === "list_of_topics") {
            window.location.hash = channel_topic_list_hash(channel_id, url_context);
            return;
        }
        if (narrow === "fetch_topics") {
            try {
                await actions.refresh_topics(channel_id);
                narrow = target();
            } catch {
                // The channel feed still shows the channel.
                narrow = {kind: "channel", channel_id};
            }
            if (narrow === "fetch_topics" || narrow === "list_of_topics") {
                narrow = {kind: "channel", channel_id};
            }
        }
        window.location.hash = narrow_to_hash(narrow, url_context);
    }

    // A zoomed-in channel's row shows all its topics, and no button to
    // search them.
    function ChannelRow(row_props: {channel: Channel; zoomed?: boolean}): JSX.Element {
        const channel = (): Channel => row_props.channel;
        // From a topic, a click on its channel leads to all of it.
        const click_hint = (): {text: string; key: string} | undefined => {
            const place = narrow_place(props.narrow);
            if (place.topic === undefined || place.channel_id !== channel().stream_id) {
                return undefined;
            }
            return state.user_settings.web_channel_default_view === "list_of_topics"
                ? {text: $t({defaultMessage: "Go to list of topics"}), key: "Y"}
                : {text: $t({defaultMessage: "Go to channel feed"}), key: "S"};
        };
        // Each row recomputes on any unread change, but updates its
        // count and classes only when its own display changes.
        const display = createMemo(
            (): CountDisplay =>
                channel_count_display(
                    counts(),
                    mentions(),
                    channel().stream_id,
                    state.user_settings.web_stream_unreads_count_display_policy,
                ),
            {equals: is_same_count_display},
        );
        const shown_topics = createMemo((): TopicListData | undefined => {
            if (row_props.zoomed === true || channel().stream_id === current_channel_id()) {
                return topic_list();
            }
            return is_topic_search() ? channel_topic_list(channel()) : undefined;
        });
        return (
            <li
                class={[
                    "left-sidebar-item",
                    "channel-item",
                    {
                        "is-active": is_channel_view(channel().stream_id),
                        "is-muted": channel().is_muted,
                        "has-unread": display().count > 0,
                    },
                ]}
                style={{"--color-sidebar-channel": vivid_channel_color(channel().color)}}
            >
                <a
                    class="left-sidebar-row channel-row text-selectable-link"
                    draggable="false"
                    data-channel-id={channel().stream_id}
                    href={narrow_to_hash(
                        {kind: "channel", channel_id: channel().stream_id},
                        url_context,
                    )}
                    aria-current={is_channel_view(channel().stream_id) ? "page" : undefined}
                    onClick={(event) => {
                        // A modified click opens the link's channel
                        // feed, in a new tab or window.
                        if (event.metaKey || event.ctrlKey || event.shiftKey) {
                            return;
                        }
                        event.preventDefault();
                        void open_channel(channel().stream_id);
                    }}
                    onContextMenu={(event) => {
                        open_sidebar_popover_at_pointer(
                            {kind: "channel", channel_id: channel().stream_id},
                            event,
                        );
                    }}
                >
                    <ChannelIcon class="channel-icon" channel={channel()} />
                    <span
                        dir="auto"
                        class="row-name"
                        data-tooltip={click_hint()?.text ?? channel().name}
                        data-tooltip-hotkey={click_hint()?.key}
                        data-tooltip-slow=""
                        data-tooltip-truncated={click_hint() === undefined ? "" : undefined}
                    >
                        {channel().name}
                    </span>
                    <CountMarks display={display()} />
                </a>
                <Show when={row_props.zoomed !== true}>
                    <button
                        type="button"
                        class="channel-search-topics-button"
                        aria-label={$t({defaultMessage: "Search topics"})}
                        data-tooltip={$t({defaultMessage: "Search topics"})}
                        onClick={() => {
                            zoom_in(channel().stream_id);
                        }}
                    >
                        <SearchIcon class="channel-search-topics-icon" />
                    </button>
                </Show>
                <Show when={can_post_in(channel())}>
                    <NewTopicButton
                        channel={channel()}
                        narrow={props.narrow}
                        channel_hash={channel_feed_hash(channel())}
                    />
                </Show>
                <SidebarPopoverButton target={{kind: "channel", channel_id: channel().stream_id}} />
                <Show when={shown_topics()}>
                    {(list) => (
                        <TopicList
                            channel={channel()}
                            list={list()}
                            on_show_all={
                                row_props.zoomed === true
                                    ? undefined
                                    : () => {
                                          zoom_in(channel().stream_id);
                                      }
                            }
                            topic_menu={props.topic_menu ?? sidebar_topic_menu}
                        />
                    )}
                </Show>
            </li>
        );
    }

    // The current channel's row is looked up in the document, to mark it
    // and to scroll to it.
    function ChannelRows(rows_props: {channels: readonly Channel[]}): JSX.Element {
        return (
            <LazyRows
                each={rows_props.channels}
                row_key={(channel) => channel.stream_id}
                always_draw={(channel) => channel.stream_id === current_channel_id()}
                as="li"
            >
                {(channel) => <ChannelRow channel={channel()} />}
            </LazyRows>
        );
    }

    function ChannelSectionView(section_props: {
        section: ChannelSection;
        action?: JSX.Element;
    }): JSX.Element {
        const section = (): ChannelSection => section_props.section;
        const hidden_channels = (): Channel[] => [
            ...section().muted_channels,
            ...section().inactive_channels,
        ];
        // Pinned sections show their muted channels; others keep
        // muted and inactive channels behind a toggle, except while
        // filtering.
        const hides_channels = (): boolean =>
            section().id !== "pinned" && search_term() === "" && hidden_channels().length > 0;
        const showing_hidden = (): boolean =>
            !hides_channels() || collapsed_sections.shows_hidden_channels(section().id);
        const toggle_label = (): string => {
            const muted = section().muted_channels.length;
            const inactive = section().inactive_channels.length;
            if (muted > 0 && inactive > 0) {
                return $t({defaultMessage: "{count} inactive or muted"}, {count: muted + inactive});
            }
            if (muted > 0) {
                return $t({defaultMessage: "{count} muted"}, {count: muted});
            }
            return $t({defaultMessage: "{count} inactive"}, {count: inactive});
        };
        // The rows of the hidden channels would show their mentions.
        const hidden_channels_count = (): CountDisplay => ({
            ...channels_count(hidden_channels()),
            is_muted: true,
            mention: "none",
        });
        const current_hidden_channel = (): Channel | undefined =>
            showing_hidden()
                ? undefined
                : hidden_channels().find((channel) => channel.stream_id === current_channel_id());
        const current_channel = (): Channel | undefined =>
            [...section().channels, ...hidden_channels()].find(
                (channel) => channel.stream_id === current_channel_id(),
            );
        return (
            <SidebarSection
                title={section().title}
                kind="folder"
                class="left-sidebar-channel-section"
                count={channels_count([...section().channels, ...hidden_channels()])}
                collapsed={is_collapsed(section().id)}
                on_toggle={() => {
                    collapsed_sections.toggle(section().id);
                }}
                action={section_props.action}
                pinned_rows={
                    <Show when={current_channel()}>
                        {(channel) => (
                            <ul class="left-sidebar-list">
                                <ChannelRow channel={channel()} />
                            </ul>
                        )}
                    </Show>
                }
            >
                <ul class="left-sidebar-list">
                    <ChannelRows channels={section().channels} />
                    <Show when={hides_channels()}>
                        <li class="left-sidebar-item">
                            <button
                                type="button"
                                class="left-sidebar-row left-sidebar-more-row left-sidebar-hidden-channels-toggle"
                                aria-expanded={showing_hidden() ? "true" : "false"}
                                onClick={() => {
                                    collapsed_sections.toggle_hidden_channels(section().id);
                                }}
                            >
                                <span class="row-name">{toggle_label()}</span>
                                <Show when={!showing_hidden()}>
                                    <CountMarks display={hidden_channels_count()} />
                                </Show>
                            </button>
                        </li>
                    </Show>
                    <ChannelRows channels={showing_hidden() ? hidden_channels() : []} />
                    <Show when={current_hidden_channel()}>
                        {(channel) => <ChannelRow channel={channel()} />}
                    </Show>
                </ul>
            </SidebarSection>
        );
    }

    function DmRow(row_props: {item: DmListItem; is_highlighted?: boolean}): JSX.Element {
        const item = (): DmListItem => row_props.item;
        let row_element: HTMLLIElement | undefined;
        createEffect(
            () => row_props.is_highlighted === true,
            (is_highlighted) => {
                if (is_highlighted) {
                    row_element?.scrollIntoView({block: "nearest"});
                }
            },
        );
        // As the web app's direct message list tooltips: at once,
        // beside the row.
        const tooltip = create_tooltip({placement: "right", delay_ms: 0});
        return (
            <li
                ref={(element) => {
                    row_element = element;
                }}
                class={[
                    "left-sidebar-item",
                    "dm-item",
                    {
                        "is-active": item().is_active,
                        "has-unread": item().unread_count > 0,
                        "is-highlighted": row_props.is_highlighted === true,
                    },
                ]}
                data-dm-key={item().key}
            >
                <a
                    class="left-sidebar-row dm-row text-selectable-link"
                    draggable="false"
                    href={narrow_to_hash({kind: "dm", user_ids: item().user_ids}, url_context)}
                    aria-current={item().is_active ? "page" : undefined}
                    aria-describedby={tooltip.described_by()}
                    {...tooltip.anchor_props}
                >
                    <DmIcon item={item()} />
                    <span dir="auto" class="row-name dm-name">
                        {item().name}
                        <Show when={item().is_current_user}>
                            {" "}
                            <span class="dm-you">{$t({defaultMessage: "(you)"})}</span>
                        </Show>
                        <Show when={item().status_emoji}>
                            {(emoji) => (
                                <>
                                    {" "}
                                    <span data-tooltip={`:${emoji().name}:`} data-tooltip-emoji="">
                                        <EmojiGlyph emoji={emoji()} class="dm-status-emoji" still />
                                    </span>
                                </>
                            )}
                        </Show>
                        <Show when={item().is_bot}>
                            {" "}
                            <BotIcon class="dm-bot-icon" />
                        </Show>
                    </span>
                    <Show when={item().has_unread_mention}>
                        <span
                            class="dm-unread-mention"
                            data-tooltip={$t({defaultMessage: "You have unread mentions"})}
                            aria-label={$t({defaultMessage: "You have unread mentions"})}
                            role="img"
                        >
                            @
                        </span>
                    </Show>
                    <UnreadCount count={item().unread_count} />
                </a>
                <tooltip.Tooltip>
                    {(shown_at) => (
                        <UserTooltipContent
                            user_ids={item().user_ids}
                            should_show_status={true}
                            is_unsubscribed_participant={false}
                            now={shown_at}
                        />
                    )}
                </tooltip.Tooltip>
            </li>
        );
    }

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

    // The heading of the direct messages, with the rows given below it.
    function DmSection(section_props: {
        collapsed: boolean;
        on_toggle: () => void;
        children?: JSX.Element;
        pinned_rows?: JSX.Element;
    }): JSX.Element {
        return (
            <SidebarSection
                title={$t({defaultMessage: "Direct messages"})}
                kind="direct_messages"
                class="dm-section"
                action={<DmSectionActions narrow={props.narrow} />}
                count={{
                    count: counts().direct_messages,
                    is_masked: false,
                    is_muted: false,
                    mention: "none",
                }}
                collapsed={section_props.collapsed}
                on_toggle={section_props.on_toggle}
                pinned_rows={section_props.pinned_rows}
            >
                {section_props.children}
            </SidebarSection>
        );
    }

    return (
        <div
            class={["left-sidebar", {"left-sidebar-topics-zoomed": zoomed_channel() !== undefined}]}
        >
            <div class="left-sidebar-top" hidden={dms_zoomed() || zoomed_channel() !== undefined}>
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
                    <DmSection collapsed={true} on_toggle={zoom_out_to_dms} />
                </div>
            </Show>
            <Show when={zoomed_channel() !== undefined}>
                <ZoomedTopicsHeader
                    search_text={topic_search_text()}
                    on_search_input={set_topic_search_text}
                    state_filter={topic_state_filter()}
                    on_state_filter={set_topic_state_filter}
                    allow_resolved_filters={(state.topics[zoomed_channel_id() ?? -1] ?? []).some(
                        (summary) => is_resolved(summary.topic),
                    )}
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
                                    <SidebarSection
                                        title={$t({defaultMessage: "Views"})}
                                        kind="views"
                                        class="views-section"
                                        collapsed={is_collapsed("views")}
                                        on_toggle={() => {
                                            collapsed_sections.toggle("views");
                                        }}
                                        action={
                                            <Show when={is_collapsed("views")}>
                                                <CondensedViews
                                                    views={condensed_views()}
                                                    current_view={current_view()}
                                                    in_home_view={in_home_view()}
                                                />
                                            </Show>
                                        }
                                        pinned_rows={
                                            <Show
                                                when={views().find(
                                                    (view) => view.id === current_view(),
                                                )}
                                            >
                                                {(view) => (
                                                    <ul class="left-sidebar-list">
                                                        <ViewRow view={view()} />
                                                    </ul>
                                                )}
                                            </Show>
                                        }
                                    >
                                        <ul class="left-sidebar-list">
                                            <For each={views()} keyed={(view) => view.id}>
                                                {(view) => <ViewRow view={view()} />}
                                            </For>
                                            <Show when={has_more_views()}>
                                                <MoreViewsRow />
                                            </Show>
                                        </ul>
                                    </SidebarSection>
                                </Show>
                                <Show when={show_dm_section()}>
                                    <DmSection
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
                                            <For each={dm_list().items} keyed={(item) => item.key}>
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
                            <>
                                <ul class="left-sidebar-list">
                                    <ChannelRow channel={channel()} zoomed />
                                </ul>
                                <Show
                                    when={
                                        topic_list() === undefined &&
                                        (topic_search_text().trim() !== "" ||
                                            topic_state_filter() !== undefined)
                                    }
                                >
                                    <p class="left-sidebar-empty">
                                        {$t({defaultMessage: "No topics match your filters."})}
                                    </p>
                                </Show>
                                <Show
                                    when={state.fetched_topics[channel().stream_id] === true}
                                    fallback={
                                        <p class="left-sidebar-loading-topics" role="status">
                                            {$t({defaultMessage: "Loading…"})}
                                        </p>
                                    }
                                >
                                    <Show when={can_post_in(channel())}>
                                        <NewTopicRow
                                            channel={channel()}
                                            narrow={props.narrow}
                                            channel_hash={channel_feed_hash(channel())}
                                            search_text={topic_search_text()}
                                        />
                                    </Show>
                                </Show>
                            </>
                        )}
                    </Show>
                </div>
            </div>
            <Show when={dms_zoomed()}>
                <div class="left-sidebar-zoomed">
                    <button type="button" class="left-sidebar-zoom-back" onClick={zoom_out_dms}>
                        <ArrowLeftIcon class="left-sidebar-zoom-back-icon" />
                        <span class="left-sidebar-zoom-back-label">
                            {$t({defaultMessage: "Back"})}
                        </span>
                        <CloseIcon class="left-sidebar-zoom-back-icon" />
                    </button>
                    <h2 class="left-sidebar-zoomed-header">
                        <a class="left-sidebar-zoomed-title" href={dm_feed_hash}>
                            {$t({defaultMessage: "All direct messages"})}
                        </a>
                        <Show when={counts().direct_messages > 0}>
                            <span class="left-sidebar-section-count">
                                {counts().direct_messages}
                            </span>
                        </Show>
                        <DmSectionActions narrow={props.narrow} />
                    </h2>
                    <div class="left-sidebar-top left-sidebar-zoomed-top">
                        <label class="left-sidebar-filter">
                            <SearchIcon class="left-sidebar-filter-icon" />
                            <input
                                ref={(element) => {
                                    dm_filter_input = element;
                                }}
                                type="text"
                                class="left-sidebar-filter-input left-sidebar-dm-filter-input"
                                placeholder={$t({defaultMessage: "Filter direct messages"})}
                                aria-label={$t({defaultMessage: "Filter direct messages"})}
                                autocomplete="off"
                                value={dm_filter_text()}
                                onFocus={(event) => {
                                    reset_dm_cursor(event.currentTarget.value);
                                }}
                                onBlur={() => {
                                    set_dm_cursor({active: false, key: undefined, visible: false});
                                }}
                                onInput={(event) => {
                                    set_dm_filter_text(event.currentTarget.value);
                                    reset_dm_cursor(event.currentTarget.value);
                                }}
                                onKeyDown={(event) => {
                                    switch (event.key) {
                                        case "ArrowDown":
                                        case "ArrowUp":
                                            event.preventDefault();
                                            move_dm_cursor(event.key === "ArrowDown" ? 1 : -1);
                                            return;
                                        case "Enter": {
                                            const item = dm_list().items.find(
                                                (dm) => dm.key === dm_cursor_key(),
                                            );
                                            if (item !== undefined) {
                                                event.preventDefault();
                                                window.location.hash = narrow_to_hash(
                                                    {kind: "dm", user_ids: item.user_ids},
                                                    url_context,
                                                );
                                            }
                                            return;
                                        }
                                        case "Escape":
                                            // As in Zulip, Esc clears the
                                            // filter and leaves it.
                                            event.preventDefault();
                                            event.stopPropagation();
                                            set_dm_filter_text("");
                                            event.currentTarget.blur();
                                    }
                                }}
                            />
                            <Show when={dm_filter_text() !== ""}>
                                <FilterClearButton
                                    on_clear={() => {
                                        set_dm_filter_text("");
                                        dm_filter_input?.focus();
                                        reset_dm_cursor("");
                                    }}
                                />
                            </Show>
                        </label>
                    </div>
                    <div class="left-sidebar-scroll left-sidebar-zoomed-scroll">
                        <ul class="left-sidebar-list">
                            <For each={dm_list().items} keyed={(item) => item.key}>
                                {(item) => (
                                    <DmRow
                                        item={item()}
                                        is_highlighted={item().key === highlighted_dm_key()}
                                    />
                                )}
                            </For>
                        </ul>
                    </div>
                </div>
            </Show>
        </div>
    );
}
