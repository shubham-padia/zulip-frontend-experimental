// The left sidebar: a filter, the views, the direct message
// conversations, then the channels in sections, with the topics of
// the current channel. Its content follows zulip/zulip's
// web/templates/left_sidebar.hbs, web/src/stream_list.ts and
// web/src/pm_list.ts; its look is the Frosted design's.

import type {JSX} from "@solidjs/web";
import {For, Show, createEffect, createMemo, createSignal, flush, untrack} from "solid-js";

import {move_focus_with_arrow_key} from "../arrow_key_focus.ts";
import {BrowseChannelsButton, BrowseChannelsLink} from "../channels/browse_channels_link.tsx";
import {can_create_channels} from "../channels/channel_permissions.ts";
import {hotkey_priority, use_hotkeys} from "../hotkeys/hotkey_dispatcher.ts";
import {$t} from "../i18n.ts";
import {SearchIcon} from "../icons.tsx";
import {is_dm_feed} from "../narrow_place.ts";
import type {Narrow} from "../narrow_url.ts";
import {is_resolved} from "../resolved_topic.ts";
import {use_app} from "../state/app_context.ts";
import type {Channel} from "../state/types.ts";
import {draw_rows_near} from "../views/lazy_rows.tsx";

import {ChannelListContext} from "./channel_list_context.ts";
import type {ChannelListContextValue} from "./channel_list_context.ts";
import {ChannelRows} from "./channel_row.tsx";
import {ChannelSectionView} from "./channel_section.tsx";
import {
    folder_id_of,
    name_matches_search_term,
    sort_channel_sections,
    title_matches_search_term,
} from "./channel_sort.ts";
import {create_channel_zoom} from "./channel_zoom.ts";
import {create_collapsed_sections} from "./collapsed_sections.ts";
import {use_current_row_glide} from "./current_row_glide.ts";
import {active_conversation_key, get_dm_list} from "./dm_list_data.ts";
import {DmListSection, DmSection} from "./dm_section.tsx";
import "./left_sidebar.css";
import {
    AddChannelsButton,
    FolderMenuButton,
    LeftSidebarMenuButton,
} from "./left_sidebar_menu_buttons.tsx";
import {use_long_press_menus} from "./long_press_menus.ts";
import {use_new_unread_highlight} from "./new_unread_highlight.ts";
import {open_clicked_channel} from "./open_clicked_channel.ts";
import {create_phone_channel_list} from "./phone_channel_list.ts";
import {PhoneViews} from "./phone_views.tsx";
import {create_row_cursor} from "./row_cursor.ts";
import {use_search_scroll} from "./search_scroll.ts";
import {SidebarFilter} from "./sidebar_filter.tsx";
import {sidebar_narrow} from "./sidebar_narrow.ts";
import {create_sidebar_topics} from "./sidebar_topics.ts";
import {create_sidebar_views} from "./sidebar_views.ts";
import {use_stuck_headings} from "./stuck_headings.ts";
import {
    make_topic_search,
    parse_topic_search,
    should_show_topic_search_hint,
} from "./topic_list_data.ts";
import {ViewsSection} from "./views_section.tsx";
import {ZoomedChannel} from "./zoomed_channel.tsx";
import {ZoomedDms} from "./zoomed_dms.tsx";
import {ZoomedTopicsHeader} from "./zoomed_topics.tsx";

// The buttons beside the heading of a section of channels. As in
// Zulip, browsing channels is beside the last one, and each folder's.
function ChannelSectionActions(props: {
    folder_id: number | undefined;
    is_last: boolean;
}): JSX.Element {
    const {state} = use_app();
    return (
        <>
            <Show
                when={
                    props.is_last || (props.folder_id !== undefined && can_create_channels(state))
                }
            >
                <BrowseChannelsButton folder_id={props.folder_id} />
            </Show>
            <Show when={props.folder_id}>
                {(folder_id) => <FolderMenuButton folder_id={folder_id()} />}
            </Show>
        </>
    );
}

// Takes the current narrow, or undefined in a view that is not a
// narrow, and the location's hash, which names such views.
export function LeftSidebar(props: {
    narrow: Narrow | undefined;
    hash: string;
    // Whether the sidebar is a screen of its own on a phone, where the
    // direct messages have another.
    is_phone_screen?: boolean;
    // Whether that screen is the one that shows.
    is_phone_screen_shown?: boolean;
}): JSX.Element {
    const {state, actions} = use_app();
    const is_phone_screen = (): boolean => props.is_phone_screen === true;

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
    let topic_filter_input: HTMLInputElement | undefined;
    let filter_input: HTMLInputElement | undefined;
    let dm_filter_input: HTMLInputElement | undefined;

    const current = createMemo(() => sidebar_narrow(props.narrow, state), {
        equals: (a, b) => a?.channel_id === b?.channel_id && a?.topic === b?.topic,
    });
    const current_channel_id = createMemo(() => current()?.channel_id);
    const current_topic = createMemo(() => current()?.topic);
    const zoom = create_channel_zoom({
        narrow: () => props.narrow,
        current_channel_id,
        on_return() {
            set_dms_zoomed(false);
        },
        focus_filter: () => topic_filter_input?.focus(),
        focus_channel(channel_id) {
            scroll_element
                ?.querySelector<HTMLElement>(
                    `.channel-row[data-channel-id="${CSS.escape(String(channel_id))}"]`,
                )
                ?.focus();
        },
        place_glide() {
            place_glide(true);
        },
    });
    const zoomed_channel = zoom.channel;
    const active_dm_key = createMemo(() => active_conversation_key(props.narrow, state));

    const {topic_list, channel_topic_list, has_matching_topic} = create_sidebar_topics({
        current_channel_id,
        current_topic,
        zoom,
        search_term,
        topic_search_term,
        name_matches_search,
    });

    // As Zulip's query_streams: Q filters the left sidebar, or, zoomed
    // in, the direct messages or the channel's topics. AppLayout shows
    // a hidden sidebar first; one still off screen is left alone.
    use_hotkeys({
        keys: ["Q"],
        priority: hotkey_priority.app,
        run() {
            const zoomed_input = zoomed_channel() === undefined ? filter_input : topic_filter_input;
            const input = dms_zoomed() ? dm_filter_input : zoomed_input;
            if (input?.isConnected !== true || input.getClientRects().length === 0) {
                return false;
            }
            input.focus();
            input.select();
            return true;
        },
    });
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
        !is_phone_screen() &&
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
        zoom.zoom_out();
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

    const {current_view, views, has_more_views, condensed_views, phone_views} =
        create_sidebar_views({
            narrow: () => props.narrow,
            hash: () => props.hash,
            search_term,
            title_matches_search,
        });

    const has_matches = (): boolean =>
        (is_phone_screen() ? phone_views() : views()).length > 0 ||
        show_dm_section() ||
        (is_phone_screen() ? phone_channels() : sections()).length > 0 ||
        should_show_topic_search_hint(search_term());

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
        if (
            phone_list === undefined &&
            section !== undefined &&
            collapsed_sections.is_collapsed(section.id)
        ) {
            collapsed_sections.toggle(section.id);
        }
        set_search_text("");
        await open_clicked_channel(channel_id, {state, actions}, () => props.narrow);
    }

    // A sidebar stays what it is.
    const phone_list = untrack(is_phone_screen)
        ? create_phone_channel_list({
              state,
              actions,
              is_shown: () => props.is_phone_screen_shown === true,
          })
        : undefined;
    // One list without folders, whose names the filter then leaves out.
    const phone_channels = createMemo((): Channel[] =>
        phone_list === undefined
            ? []
            : phone_list.sort(
                  sections()
                      .flatMap((section) => [
                          ...section.channels,
                          ...section.muted_channels,
                          ...section.inactive_channels,
                      ])
                      .filter((channel) => is_topic_search() || name_matches_search(channel.name)),
              ),
    );

    const channel_list: ChannelListContextValue = {
        phone_list,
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
        open_channel,
        zoom_in: zoom.zoom_in,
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
                ".left-sidebar-row:not(.browse-channels-link), .phone-view, .left-sidebar-section-toggle",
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
    use_search_scroll(() => scroll_element, search_term);
    createEffect(
        search_term,
        (term) => {
            if (document.activeElement === filter_input) {
                cursor.reset(term !== "");
            }
        },
        {defer: true},
    );
    const zoomed_search_term = createMemo(() => zoom.search_text().trim());
    use_search_scroll(() => scroll_element, zoomed_search_term);
    createEffect(
        () => [zoomed_search_term(), zoom.state_filter()] as const,
        ([term, state_filter]) => {
            if (topic_filter_input !== undefined && document.activeElement === topic_filter_input) {
                topic_cursor.reset(term !== "" || state_filter !== undefined);
            }
        },
        {defer: true},
    );

    let scroll_element: HTMLDivElement | undefined;
    let glide_element: HTMLDivElement | undefined;
    let content_element: HTMLDivElement | undefined;
    use_new_unread_highlight(() => scroll_element);
    use_long_press_menus(() => (is_phone_screen() ? scroll_element : undefined));
    use_stuck_headings(() => scroll_element);
    const {place_glide} = use_current_row_glide({
        view: () => ({narrow: props.narrow, hash: props.hash}),
        get_scroller: () => scroll_element,
        get_glide: () => glide_element,
        get_content: () => content_element,
    });
    // A new message moves its channel up.
    createEffect(
        () => phone_channels().map((channel) => channel.stream_id),
        () => {
            requestAnimationFrame(() => {
                place_glide(false);
            });
        },
        {defer: true},
    );

    return (
        <ChannelListContext value={channel_list}>
            <div
                class={[
                    "left-sidebar",
                    {
                        "left-sidebar-topics-zoomed": zoomed_channel() !== undefined,
                        "left-sidebar-phone": is_phone_screen(),
                    },
                ]}
            >
                <div
                    class="left-sidebar-top"
                    hidden={dms_zoomed() || zoomed_channel() !== undefined}
                >
                    <SidebarFilter
                        input_ref={(element) => {
                            filter_input = element;
                        }}
                        placeholder={
                            is_phone_screen()
                                ? $t({defaultMessage: "Filter channels"})
                                : $t({defaultMessage: "Filter"})
                        }
                        label={
                            is_phone_screen()
                                ? $t({defaultMessage: "Filter channels"})
                                : $t({defaultMessage: "Filter left sidebar"})
                        }
                        hotkey="Q"
                        text={search_text()}
                        on_input={set_search_text}
                        on_focus={() => {
                            cursor.reset(search_term() !== "");
                        }}
                        on_blur={cursor.clear}
                        handle_key={cursor.handle_key}
                    />
                    <Show when={!state.is_spectator}>
                        {/* On a phone, the bar has it. */}
                        <Show when={!is_phone_screen()}>
                            <AddChannelsButton />
                        </Show>
                        <LeftSidebarMenuButton
                            set_all_collapsed={
                                is_phone_screen() ? undefined : collapsed_sections.set_all
                            }
                        />
                    </Show>
                </div>
                {/* As in Zulip, the direct messages' heading, with their
                unread count, stays while the sidebar shows a channel's
                topics. */}
                <Show
                    when={
                        zoomed_channel() !== undefined && !state.is_spectator && !is_phone_screen()
                    }
                >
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
                        search_text={zoom.search_text()}
                        on_search_input={zoom.set_search_text}
                        state_filter={zoom.state_filter()}
                        on_state_filter={zoom.set_state_filter}
                        allow_resolved_filters={(
                            state.topics[zoomed_channel()?.stream_id ?? -1] ?? []
                        ).some((summary) => is_resolved(summary.topic))}
                        on_back={zoom.zoom_out}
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
                                    <Show when={should_show_topic_search_hint(search_term())}>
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
                                    <Show when={is_phone_screen() && phone_views().length > 0}>
                                        <PhoneViews views={phone_views()} />
                                    </Show>
                                    <Show
                                        when={
                                            !is_phone_screen() &&
                                            (views().length > 0 || has_more_views())
                                        }
                                    >
                                        <ViewsSection
                                            views={views()}
                                            condensed_views={condensed_views()}
                                            has_more_views={has_more_views()}
                                            is_searching={search_term() !== ""}
                                            current_view={current_view()}
                                            collapsed={is_collapsed("views")}
                                            on_toggle={() => {
                                                collapsed_sections.toggle("views");
                                            }}
                                        />
                                    </Show>
                                    <Show when={show_dm_section()}>
                                        <DmListSection
                                            narrow={props.narrow}
                                            collapsed={is_collapsed("dms")}
                                            on_toggle={toggle_dm_section}
                                            list={dm_list()}
                                            on_show_all={zoom_in_dms}
                                            more_button_ref={(element) => {
                                                more_dms_button = element;
                                            }}
                                        />
                                    </Show>
                                    <Show
                                        when={!is_phone_screen()}
                                        fallback={
                                            <ul class="left-sidebar-list phone-channel-list">
                                                <ChannelRows channels={phone_channels()} />
                                            </ul>
                                        }
                                    >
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
                                                    action={
                                                        <Show when={!state.is_spectator}>
                                                            <ChannelSectionActions
                                                                folder_id={folder_id_of(section())}
                                                                is_last={
                                                                    index() ===
                                                                    sections().length - 1
                                                                }
                                                            />
                                                        </Show>
                                                    }
                                                />
                                            )}
                                        </For>
                                    </Show>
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
                                    search_text={zoom.search_text()}
                                    has_no_matches={
                                        topic_list() === undefined &&
                                        (zoom.search_text().trim() !== "" ||
                                            zoom.state_filter() !== undefined)
                                    }
                                />
                            )}
                        </Show>
                    </div>
                </div>
                <Show when={dms_zoomed()}>
                    <ZoomedDms
                        narrow={props.narrow}
                        filter_input_ref={(element) => {
                            dm_filter_input = element;
                        }}
                        on_back={zoom_out_dms}
                    />
                </Show>
            </div>
        </ChannelListContext>
    );
}
