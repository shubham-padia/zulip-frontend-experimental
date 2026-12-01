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
    onSettled,
    untrack,
} from "solid-js";
import * as z from "zod/mini";

import {vivid_channel_color} from "../channel_color.ts";
import {BrowseChannelsButton, BrowseChannelsLink} from "../channels/browse_channels_link.tsx";
import {compose_drafts} from "../compose/compose_drafts.ts";
import {is_empty_topic_only_channel} from "../compose/compose_validate.ts";
import {$t} from "../i18n.ts";
import {
    AllMessagesIcon,
    AtSignIcon,
    BotIcon,
    ChannelIcon,
    ChevronDownIcon,
    DraftsIcon,
    InboxIcon,
    RecentIcon,
    SearchIcon,
    SmileIcon,
    StarIcon,
    UsersIcon,
} from "../icons.tsx";
import type {Narrow} from "../narrow_url.ts";
import {narrow_to_hash} from "../narrow_url.ts";
import {
    SidebarPopoverButton,
    open_sidebar_popover_at_pointer,
} from "../popovers/sidebar_popover_buttons.tsx";
import {read_user_setting} from "../settings/settings_data.ts";
import {use_app} from "../state/app_context.ts";
import {dm_conversation_key} from "../state/dm_conversations.ts";
import {make_narrow_url_context} from "../state/narrow_url_context.ts";
import type {Channel, WebHomeView} from "../state/types.ts";
import type {ChannelCountDisplay, MentionCounts, UnreadCounts} from "../state/unread_counts.ts";
import {
    channel_count_display,
    combined_feed_unread_count,
    get_mention_counts,
    get_unread_counts,
    section_unread_count,
    topic_unread_count,
} from "../state/unread_counts.ts";
import {get_visibility_policy} from "../state/user_topics.ts";

import {channel_click_narrow} from "./channel_click.ts";
import type {ChannelSection} from "./channel_sort.ts";
import {name_matches_search_term, sort_channel_sections} from "./channel_sort.ts";
import type {DmListItem} from "./dm_list_data.ts";
import {get_dm_list} from "./dm_list_data.ts";
import "./left_sidebar.css";
import type {TopicList} from "./topic_list_data.ts";
import {get_topic_list, topic_matches_search_term} from "./topic_list_data.ts";

// Zulip marks a resolved topic by prefixing its name with this.
const RESOLVED_TOPIC_PREFIX = "✔ ";

// The views of the left sidebar, as Zulip's built-in views, in its
// order.
type ViewId =
    "inbox" | "recent" | "combined_feed" | "mentions" | "my_reactions" | "starred" | "drafts";

// The hashes of the views that are not narrows, as the web app's.
const view_hashes: Record<"inbox" | "recent" | "drafts", string[]> = {
    inbox: ["#inbox"],
    recent: ["#recent", "#recent_topics"],
    drafts: ["#drafts"],
};

const home_views: Record<WebHomeView, ViewId> = {
    inbox: "inbox",
    recent_topics: "recent",
    all_messages: "combined_feed",
};

// Plain-number counts; "quiet" ones, such as of starred messages and
// drafts, are not unread messages, and read in the muted color. A
// masked count shows as a dot, as the web app shows the counts that
// its web_stream_unreads_count_display_policy setting hides.
function UnreadCount(props: {count: number; quiet?: boolean; masked?: boolean}): JSX.Element {
    let element: HTMLSpanElement | undefined;
    // A live change to a count pops the number, so that the change
    // catches the eye. The first render does not pop.
    createEffect(
        () => props.count,
        (count, previous) => {
            if (
                element === undefined ||
                previous === undefined ||
                count === previous ||
                count === 0
            ) {
                return;
            }
            element.classList.remove("unread-count-pop");
            // Reading the layout restarts the animation if the count
            // changes again while it plays.
            element.getBoundingClientRect();
            element.classList.add("unread-count-pop");
        },
    );
    return (
        <span
            ref={(el) => {
                element = el;
            }}
            class={[
                "unread-count",
                {
                    "unread-count-quiet": props.quiet === true,
                    "unread-count-masked": props.masked === true,
                },
            ]}
            onAnimationEnd={(event) => {
                event.currentTarget.classList.remove("unread-count-pop");
            }}
        >
            {props.count > 0 ? props.count : ""}
        </span>
    );
}

// A collapsible section. A collapsed section shows its unread count
// beside its title, and keeps the rows passed as pinned_rows, such as
// the current channel. An action is a control beside the heading,
// such as the button to browse channels.
function SidebarSection(props: {
    title: string;
    class?: string;
    unread_count?: number;
    collapsed: boolean;
    on_toggle: () => void;
    children: JSX.Element;
    pinned_rows?: JSX.Element;
    action?: JSX.Element;
}): JSX.Element {
    const list_id = createUniqueId();
    return (
        <section
            class={[
                "left-sidebar-section",
                props.class,
                {"left-sidebar-section-collapsed": props.collapsed},
            ]}
        >
            <h2 class="left-sidebar-section-header">
                <button
                    type="button"
                    class="left-sidebar-section-toggle"
                    aria-expanded={props.collapsed ? "false" : "true"}
                    aria-controls={list_id}
                    onClick={() => {
                        props.on_toggle();
                    }}
                >
                    <ChevronDownIcon class="left-sidebar-section-chevron" />
                    <span class="left-sidebar-title">{props.title}</span>
                    <Show when={props.collapsed && (props.unread_count ?? 0) > 0}>
                        <span class="left-sidebar-section-count">{props.unread_count}</span>
                    </Show>
                </button>
                {props.action}
            </h2>
            <div id={list_id} class="left-sidebar-section-body" hidden={props.collapsed}>
                {props.children}
            </div>
            <Show when={props.collapsed}>{props.pinned_rows}</Show>
        </section>
    );
}

function TopicName(props: {topic: string}): JSX.Element {
    const {state} = use_app();
    const is_resolved = (): boolean => props.topic.startsWith(RESOLVED_TOPIC_PREFIX);
    const bare_name = (): string =>
        is_resolved() ? props.topic.slice(RESOLVED_TOPIC_PREFIX.length) : props.topic;
    return (
        <span class="row-name topic-name">
            <Show when={is_resolved()}>
                <span class="topic-resolved-check" aria-hidden="true">
                    ✔{" "}
                </span>
            </Show>
            <Show
                when={bare_name() !== ""}
                fallback={
                    <span class="topic-name-empty">
                        {state.realm.realm_empty_topic_display_name}
                    </span>
                }
            >
                {bare_name()}
            </Show>
        </span>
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
export function LeftSidebar(props: {narrow: Narrow | undefined; hash: string}): JSX.Element {
    const {state, actions} = use_app();
    const url_context = make_narrow_url_context(state);
    // The drafts are loaded once per session, not per render.
    const drafts = untrack(() => compose_drafts(state));

    const [search_text, set_search_text] = createSignal("");
    const search_term = createMemo(() => search_text().trim());
    const [collapsed, set_collapsed] = createSignal<ReadonlySet<string>>(new Set());
    const is_collapsed = (id: string): boolean => search_term() === "" && collapsed().has(id);
    const toggle_section = (id: string): void => {
        set_collapsed((previous) => {
            const next = new Set(previous);
            if (!next.delete(id)) {
                next.add(id);
            }
            return next;
        });
    };
    // Sections showing their muted and inactive channels, and whether
    // all topics or conversations are shown.
    const [expanded_sections, set_expanded_sections] = createSignal<ReadonlySet<string>>(new Set());
    const [show_all_topics, set_show_all_topics] = createSignal(false);
    const [show_all_dms, set_show_all_dms] = createSignal(false);

    const counts = createMemo((): UnreadCounts => get_unread_counts(state));
    const mentions = createMemo((): MentionCounts => get_mention_counts(state));
    const current_channel_id = createMemo(() =>
        props.narrow?.kind === "channel" || props.narrow?.kind === "topic"
            ? props.narrow.channel_id
            : undefined,
    );
    const current_topic = createMemo(() =>
        props.narrow?.kind === "topic" ? props.narrow.topic : undefined,
    );
    createEffect(current_channel_id, () => {
        set_show_all_topics(false);
    });
    const current_view = createMemo((): ViewId | undefined => {
        const narrow = props.narrow;
        if (narrow === undefined) {
            for (const [view, hashes] of Object.entries(view_hashes)) {
                if (hashes.includes(props.hash)) {
                    return view === "inbox" ? "inbox" : view === "recent" ? "recent" : "drafts";
                }
            }
            return undefined;
        }
        switch (narrow.kind) {
            case "combined_feed":
            case "mentions":
            case "my_reactions":
            case "starred":
                return narrow.kind;
        }
        return undefined;
    });
    const is_channel_view = (channel_id: number): boolean =>
        props.narrow?.kind === "channel" && props.narrow.channel_id === channel_id;
    const active_dm_key = createMemo(() =>
        props.narrow?.kind === "dm"
            ? dm_conversation_key(props.narrow.user_ids, state.current_user_id)
            : undefined,
    );

    const is_topic_muted = (channel_id: number, topic: string): boolean =>
        get_visibility_policy(state, channel_id, topic) === "muted";
    const topic_list = createMemo((): TopicList | undefined => {
        const channel_id = current_channel_id();
        const channel = channel_id === undefined ? undefined : state.channels[channel_id];
        if (channel === undefined) {
            return undefined;
        }
        const list = get_topic_list(state.topics[channel.stream_id] ?? [], {
            active_topic: current_topic(),
            unread_count: (topic) => topic_unread_count(counts(), channel.stream_id, topic),
            is_muted: (topic) => is_topic_muted(channel.stream_id, topic),
            show_all: show_all_topics(),
            // As in Zulip, a channel found by its name shows all its
            // topics.
            search_term: name_matches_search_term(channel.name, search_term()) ? "" : search_term(),
            empty_topic_display_name: state.realm.realm_empty_topic_display_name,
        });
        return list.items.length > 0 || list.has_more ? list : undefined;
    });
    // As Zulip, the filter also finds the current channel by its
    // topics that are not muted.
    const has_matching_topic = (channel: Channel): boolean =>
        channel.stream_id === current_channel_id() &&
        (state.topics[channel.stream_id] ?? []).some(
            (summary) =>
                !is_topic_muted(channel.stream_id, summary.topic) &&
                topic_matches_search_term(
                    summary.topic,
                    search_term(),
                    state.realm.realm_empty_topic_display_name,
                ),
        );
    const sections = createMemo(() =>
        sort_channel_sections(state, search_term(), has_matching_topic),
    );
    const dm_list = createMemo(() =>
        get_dm_list(state, {
            active_key: active_dm_key(),
            show_all: show_all_dms(),
            search_term: search_term(),
        }),
    );

    const views = createMemo(() => {
        const home_view = home_views[state.user_settings.web_home_view];
        const home_count = combined_feed_unread_count(counts());
        const all: {
            id: ViewId;
            href: string;
            label: string;
            icon: (icon_props: {class: string}) => JSX.Element;
            count: number;
            quiet: boolean;
        }[] = [
            {
                id: "inbox",
                href: "#inbox",
                label: $t({defaultMessage: "Inbox"}),
                icon: InboxIcon,
                count: 0,
                quiet: false,
            },
            {
                id: "recent",
                href: "#recent",
                label: $t({defaultMessage: "Recent conversations"}),
                icon: RecentIcon,
                count: 0,
                quiet: false,
            },
            {
                id: "combined_feed",
                href: narrow_to_hash({kind: "combined_feed"}, url_context),
                label: $t({defaultMessage: "Combined feed"}),
                icon: AllMessagesIcon,
                count: 0,
                quiet: false,
            },
            {
                id: "mentions",
                href: narrow_to_hash({kind: "mentions"}, url_context),
                label: $t({defaultMessage: "Mentions"}),
                icon: AtSignIcon,
                count: state.unread_mention_count,
                quiet: false,
            },
            {
                id: "my_reactions",
                href: narrow_to_hash({kind: "my_reactions"}, url_context),
                label: $t({defaultMessage: "Reactions"}),
                icon: SmileIcon,
                count: 0,
                quiet: false,
            },
            {
                id: "starred",
                href: narrow_to_hash({kind: "starred"}, url_context),
                label: $t({defaultMessage: "Starred messages"}),
                icon: StarIcon,
                count: state.user_settings.starred_message_counts ? state.starred_message_count : 0,
                quiet: true,
            },
            {
                id: "drafts",
                href: "#drafts",
                label: $t({defaultMessage: "Drafts"}),
                icon: DraftsIcon,
                count: drafts.count(),
                quiet: true,
            },
        ];
        // As Zulip, the home view shows the combined unread count.
        return all
            .map((view) => (view.id === home_view ? {...view, count: home_count} : view))
            .filter(
                (view) =>
                    search_term() === "" || name_matches_search_term(view.label, search_term()),
            );
    });

    const section_count = (section: ChannelSection): number =>
        section_unread_count(
            counts(),
            [...section.channels, ...section.muted_channels, ...section.inactive_channels].map(
                (channel) => channel.stream_id,
            ),
        );

    const has_matches = (): boolean =>
        views().length > 0 || dm_list().items.length > 0 || sections().length > 0;

    function TopicList(topic_list_props: {channel: Channel; list: TopicList}): JSX.Element {
        const topic_target = (
            topic: string,
        ): {kind: "topic"; channel_id: number; topic: string} => ({
            kind: "topic",
            channel_id: topic_list_props.channel.stream_id,
            topic,
        });
        return (
            <ul
                class="topic-list"
                style={{
                    "--color-sidebar-channel": vivid_channel_color(topic_list_props.channel.color),
                }}
            >
                <For each={topic_list_props.list.items} keyed={(item) => item.topic}>
                    {(item) => (
                        <li
                            class={[
                                "left-sidebar-item",
                                "topic-item",
                                {
                                    "is-active": item().is_active,
                                    "has-unread": item().unread_count > 0,
                                },
                            ]}
                        >
                            <a
                                class="left-sidebar-row topic-row"
                                href={narrow_to_hash(
                                    {
                                        kind: "topic",
                                        channel_id: topic_list_props.channel.stream_id,
                                        topic: item().topic,
                                    },
                                    url_context,
                                )}
                                aria-current={item().is_active ? "page" : undefined}
                                onContextMenu={(event) => {
                                    open_sidebar_popover_at_pointer(
                                        topic_target(item().topic),
                                        event,
                                    );
                                }}
                            >
                                <TopicName topic={item().topic} />
                                <UnreadCount count={item().unread_count} />
                            </a>
                            <SidebarPopoverButton target={topic_target(item().topic)} />
                        </li>
                    )}
                </For>
                <Show
                    when={
                        search_term() === "" &&
                        (topic_list_props.list.has_more || show_all_topics())
                    }
                >
                    <li class="left-sidebar-item topic-item">
                        <button
                            type="button"
                            class="left-sidebar-row topic-row left-sidebar-more-row"
                            aria-expanded={show_all_topics() ? "true" : "false"}
                            onClick={() => set_show_all_topics((shown) => !shown)}
                        >
                            <span class="row-name">
                                {show_all_topics()
                                    ? $t({defaultMessage: "Show fewer topics"})
                                    : $t({defaultMessage: "Show all topics"})}
                            </span>
                            <Show when={!show_all_topics()}>
                                <UnreadCount count={topic_list_props.list.more_unread_count} />
                            </Show>
                        </button>
                    </li>
                </Show>
            </ul>
        );
    }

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
        if (section !== undefined && collapsed().has(section.id)) {
            toggle_section(section.id);
        }
        set_search_text("");
        const target = (): Narrow | "fetch_topics" => {
            const channel = state.channels[channel_id];
            const topics = state.topics[channel_id] ?? [];
            return channel_click_narrow({
                channel_id,
                default_view: read_user_setting(
                    state.settings_data,
                    "web_channel_default_view",
                    z.number(),
                ),
                current_narrow: props.narrow,
                is_empty_topic_only: is_empty_topic_only_channel(channel, state.realm),
                topics:
                    topics.length === 0
                        ? undefined
                        : get_topic_list(topics, {
                              active_topic: undefined,
                              unread_count: (topic) =>
                                  topic_unread_count(counts(), channel_id, topic),
                              is_muted: (topic) => is_topic_muted(channel_id, topic),
                              show_all: false,
                              search_term: "",
                              empty_topic_display_name: state.realm.realm_empty_topic_display_name,
                          }).items,
            });
        };
        let narrow = target();
        if (narrow === "fetch_topics") {
            try {
                await actions.refresh_topics(channel_id);
                narrow = target();
            } catch {
                // The channel feed still shows the channel.
                narrow = {kind: "channel", channel_id};
            }
            if (narrow === "fetch_topics") {
                narrow = {kind: "channel", channel_id};
            }
        }
        window.location.hash = narrow_to_hash(narrow, url_context);
    }

    function ChannelRow(row_props: {channel: Channel}): JSX.Element {
        const channel = (): Channel => row_props.channel;
        const display = (): ChannelCountDisplay =>
            channel_count_display(
                counts(),
                mentions(),
                channel().stream_id,
                state.user_settings.web_stream_unreads_count_display_policy,
            );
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
                    class="left-sidebar-row channel-row"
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
                    <span class="row-name">{channel().name}</span>
                    <UnreadCount count={display().count} masked={display().masked} />
                </a>
                <SidebarPopoverButton target={{kind: "channel", channel_id: channel().stream_id}} />
                <Show when={channel().stream_id === current_channel_id() && topic_list()}>
                    {(list) => <TopicList channel={channel()} list={list()} />}
                </Show>
            </li>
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
            !hides_channels() || expanded_sections().has(section().id);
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
                class="left-sidebar-channel-section"
                unread_count={section_count(section())}
                collapsed={is_collapsed(section().id)}
                on_toggle={() => {
                    toggle_section(section().id);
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
                    <For each={section().channels} keyed={(channel) => channel.stream_id}>
                        {(channel) => <ChannelRow channel={channel()} />}
                    </For>
                    <Show when={hides_channels()}>
                        <li class="left-sidebar-item">
                            <button
                                type="button"
                                class="left-sidebar-row left-sidebar-more-row left-sidebar-hidden-channels-toggle"
                                aria-expanded={showing_hidden() ? "true" : "false"}
                                onClick={() => {
                                    set_expanded_sections((previous) => {
                                        const next = new Set(previous);
                                        if (!next.delete(section().id)) {
                                            next.add(section().id);
                                        }
                                        return next;
                                    });
                                }}
                            >
                                <span class="row-name">{toggle_label()}</span>
                            </button>
                        </li>
                    </Show>
                    <For
                        each={showing_hidden() ? hidden_channels() : []}
                        keyed={(channel) => channel.stream_id}
                    >
                        {(channel) => <ChannelRow channel={channel()} />}
                    </For>
                    <Show when={current_hidden_channel()}>
                        {(channel) => <ChannelRow channel={channel()} />}
                    </Show>
                </ul>
            </SidebarSection>
        );
    }

    function DmRow(row_props: {item: DmListItem}): JSX.Element {
        const item = (): DmListItem => row_props.item;
        return (
            <li
                class={[
                    "left-sidebar-item",
                    "dm-item",
                    {"is-active": item().is_active, "has-unread": item().unread_count > 0},
                ]}
            >
                <a
                    class="left-sidebar-row dm-row"
                    href={narrow_to_hash({kind: "dm", user_ids: item().user_ids}, url_context)}
                    aria-current={item().is_active ? "page" : undefined}
                >
                    <DmIcon item={item()} />
                    <span class="row-name">
                        {item().name}
                        <Show when={item().is_bot}>
                            {" "}
                            <BotIcon class="dm-bot-icon" />
                        </Show>
                    </span>
                    <UnreadCount count={item().unread_count} />
                </a>
            </li>
        );
    }

    // The current row is marked by a chip that glides from row to row
    // as the view changes. It appears in place the first time.
    let scroll_element: HTMLDivElement | undefined;
    let glide_element: HTMLDivElement | undefined;
    let content_element: HTMLDivElement | undefined;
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
        const scroll_rect = scroll_element.getBoundingClientRect();
        const row_rect = row.getBoundingClientRect();
        const top = row_rect.top - scroll_rect.top + scroll_element.scrollTop;
        glide_element.classList.toggle(
            "left-sidebar-glide-instant",
            !glide_element.classList.contains("left-sidebar-glide-visible"),
        );
        glide_element.style.transform = `translateY(${top}px)`;
        glide_element.style.height = `${row_rect.height}px`;
        glide_element.classList.add("left-sidebar-glide-visible");
        if (
            reveal_row &&
            (row_rect.top < scroll_rect.top || row_rect.bottom > scroll_rect.bottom)
        ) {
            row.scrollIntoView({block: "nearest"});
        }
    }
    createEffect(
        () => [props.narrow, props.hash],
        () => {
            requestAnimationFrame(() => {
                place_glide(true);
            });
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
        <div class="left-sidebar">
            <div class="left-sidebar-top">
                <label class="left-sidebar-filter">
                    <SearchIcon class="left-sidebar-filter-icon" />
                    <input
                        type="text"
                        class="left-sidebar-filter-input"
                        placeholder={$t({defaultMessage: "Filter left sidebar"})}
                        aria-label={$t({defaultMessage: "Filter left sidebar"})}
                        autocomplete="off"
                        value={search_text()}
                        onInput={(event) => {
                            set_search_text(event.currentTarget.value);
                        }}
                        onKeyDown={(event) => {
                            // As in Zulip, Esc clears the filter and
                            // leaves it.
                            if (event.key === "Escape") {
                                event.preventDefault();
                                event.stopPropagation();
                                set_search_text("");
                                event.currentTarget.blur();
                            }
                        }}
                    />
                </label>
            </div>
            <div
                ref={(element) => {
                    scroll_element = element;
                }}
                class="left-sidebar-scroll"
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
                    class="left-sidebar-content"
                >
                    <Show when={views().length > 0}>
                        <SidebarSection
                            title={$t({defaultMessage: "Views"})}
                            collapsed={is_collapsed("views")}
                            on_toggle={() => {
                                toggle_section("views");
                            }}
                        >
                            <ul class="left-sidebar-list">
                                <For each={views()} keyed={(view) => view.id}>
                                    {(view) => (
                                        <li
                                            class={[
                                                "left-sidebar-item",
                                                "view-item",
                                                {"is-active": current_view() === view().id},
                                            ]}
                                            data-view={view().id}
                                        >
                                            <a
                                                class="left-sidebar-row view-row"
                                                href={view().href}
                                                aria-current={
                                                    current_view() === view().id
                                                        ? "page"
                                                        : undefined
                                                }
                                            >
                                                {view().icon({class: "view-icon"})}
                                                <span class="row-name">{view().label}</span>
                                                <UnreadCount
                                                    count={view().count}
                                                    quiet={view().quiet}
                                                />
                                            </a>
                                        </li>
                                    )}
                                </For>
                            </ul>
                        </SidebarSection>
                    </Show>
                    <Show when={dm_list().items.length > 0}>
                        <SidebarSection
                            title={$t({defaultMessage: "Direct messages"})}
                            unread_count={counts().direct_messages}
                            collapsed={is_collapsed("dms")}
                            on_toggle={() => {
                                toggle_section("dms");
                            }}
                            pinned_rows={
                                <Show when={dm_list().items.find((item) => item.is_active)}>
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
                                <Show
                                    when={
                                        search_term() === "" &&
                                        (dm_list().has_more || show_all_dms())
                                    }
                                >
                                    <li class="left-sidebar-item">
                                        <button
                                            type="button"
                                            class="left-sidebar-row left-sidebar-more-row"
                                            aria-expanded={show_all_dms() ? "true" : "false"}
                                            onClick={() => set_show_all_dms((shown) => !shown)}
                                        >
                                            <span class="row-name">
                                                {show_all_dms()
                                                    ? $t({
                                                          defaultMessage:
                                                              "Show fewer conversations",
                                                      })
                                                    : $t({defaultMessage: "More conversations"})}
                                            </span>
                                            <Show when={!show_all_dms()}>
                                                <UnreadCount count={dm_list().more_unread_count} />
                                            </Show>
                                        </button>
                                    </li>
                                </Show>
                            </ul>
                        </SidebarSection>
                    </Show>
                    <Show when={sections().length > 0}>
                        <hr class="left-sidebar-separator" />
                    </Show>
                    <For each={sections()} keyed={(section) => section.id}>
                        {(section, index) => (
                            <ChannelSectionView
                                section={section()}
                                // As in Zulip, beside the last channels
                                // heading.
                                action={
                                    index() === sections().length - 1 ? (
                                        <BrowseChannelsButton />
                                    ) : undefined
                                }
                            />
                        )}
                    </For>
                    <Show when={search_term() === ""}>
                        <BrowseChannelsLink />
                    </Show>
                    <Show when={!has_matches()}>
                        <p class="left-sidebar-empty">{$t({defaultMessage: "No matches."})}</p>
                    </Show>
                </div>
            </div>
        </div>
    );
}
