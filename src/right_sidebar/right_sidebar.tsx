// The right sidebar: the user list, with a filter, as zulip/zulip's
// buddy list (web/src/buddy_list.ts, activity_ui.ts and
// web/templates/buddy_list/, Apache-2.0), in the Frosted look.

import type {JSX} from "@solidjs/web";
import {
    For,
    Match,
    Show,
    Switch,
    createEffect,
    createMemo,
    createSignal,
    createUniqueId,
    untrack,
} from "solid-js";

import {move_focus_with_arrow_key} from "../arrow_key_focus.ts";
import {has_metadata_access} from "../channels/channel_permissions.ts";
import {channel_settings_hash} from "../channels/channels_route.ts";
import {PresenceDot} from "../controls/presence_dot.tsx";
import {EmojiGlyph} from "../emoji/emoji_glyph.tsx";
import {$t, intl} from "../i18n.ts";
import {ChevronDownIcon, DeactivatedIcon, MoreVerticalIcon, SearchIcon} from "../icons.tsx";
import {invite_hash} from "../invite/invite_state.ts";
import type {Narrow} from "../narrow_url.ts";
import {narrow_to_hash} from "../narrow_url.ts";
import {is_popover_open_from, open_popover, toggle_popover} from "../popovers/popover_state.ts";
import {UserCardButton} from "../popovers/user_card_button.tsx";
import {open_narrow} from "../routing/open_view.ts";
import {use_app} from "../state/app_context.ts";
import {find_channel} from "../state/channel_info.ts";
import {narrow_key} from "../state/narrow_key.ts";
import {make_narrow_url_context} from "../state/narrow_url_context.ts";
import type {PresenceStatus} from "../state/presence.ts";
import {presence_status} from "../state/presence.ts";
import type {UserListStyle} from "../state/types.ts";
import {fold_label} from "../tooltips/fold_tooltip.tsx";
import type {TooltipController} from "../tooltips/tooltip.tsx";
import {
    EXTRA_LONG_HOVER_DELAY_MS,
    LONG_HOVER_DELAY_MS,
    create_tooltip,
} from "../tooltips/tooltip.tsx";
import {UserTooltipContent} from "../tooltips/user_tooltip.tsx";
import {get_status_emoji} from "../user_status/status_emoji.ts";
import {user_status_overlay} from "../user_status/user_status_dialog.tsx";

import type {BuddyListData} from "./buddy_data.ts";
import {
    buddy_list_place,
    can_invite_to_organization,
    create_plain_buddy_state,
    get_buddy_list_data,
} from "./buddy_data.ts";
import "./right_sidebar.css";

type SectionKey = keyof BuddyListData["counts"];

// The list as drawn, with the view and search it was drawn for.
type DrawnList = {narrow: Narrow | undefined; filter_text: string; data: BuddyListData};

const section_keys: readonly SectionKey[] = ["participants", "users_matching_view", "others"];

// Rows are drawn in chunks as the list scrolls, as the web app's
// buddy_list.fill_screen_with_content does, so that a list of
// thousands of users stays fast.
export const buddy_list_chunk_size = 100;

// As the web app's get_formatted_user_count.
function format_user_count(count: number): string {
    if (count < 1000) {
        return String(count);
    }
    return new Intl.NumberFormat(intl.locale, {notation: "compact"}).format(count);
}

function presence_label(status: PresenceStatus): string {
    const labels: Record<PresenceStatus, string> = {
        active: $t({defaultMessage: "Active now"}),
        idle: $t({defaultMessage: "Idle"}),
        offline: $t({defaultMessage: "Offline"}),
    };
    return labels[status];
}

// As the web app's status_emoji partial: Unicode, Zulip and custom
// emoji alike. As in the web app, hovering it swaps the row's tooltip
// for one naming the emoji.
function StatusEmoji(props: {
    user_id: number;
    row_tooltip: TooltipController;
    is_row_hovered: boolean;
}): JSX.Element {
    const {state} = use_app();
    const tooltip = create_tooltip({placement: "top", delay_ms: LONG_HOVER_DELAY_MS});
    return (
        <Show when={get_status_emoji(state, props.user_id)}>
            {(emoji) => (
                <span
                    class="buddy-status-emoji-anchor"
                    onPointerEnter={(event) => {
                        props.row_tooltip.hide();
                        tooltip.anchor_props.onPointerEnter(event);
                    }}
                    onPointerLeave={(event) => {
                        tooltip.hide();
                        const row = event.currentTarget.closest<HTMLElement>(".buddy-row");
                        if (row !== null && event.pointerType !== "touch") {
                            props.row_tooltip.show(row);
                        }
                    }}
                >
                    <EmojiGlyph
                        emoji={emoji()}
                        class="buddy-status-emoji"
                        still={!props.is_row_hovered}
                    />
                    <tooltip.Tooltip class="status-emoji-tooltip">
                        {() => (
                            <>
                                <EmojiGlyph emoji={emoji()} class="status-emoji-tooltip-emoji" />
                                <span>:{emoji().name}:</span>
                            </>
                        )}
                    </tooltip.Tooltip>
                </span>
            )}
        </Show>
    );
}

function BuddyRow(props: {
    user_id: number;
    dm_user_ids: readonly number[];
    is_highlighted: boolean;
    // A topic's participant who is not subscribed to its channel.
    is_unsubscribed_participant: boolean;
    on_open: () => void;
}): JSX.Element {
    const {state} = use_app();
    const url_context = make_narrow_url_context(state);
    const user = (): NonNullable<(typeof state.users)[number]> => state.users[props.user_id]!;
    const status = createMemo(() => presence_status(state, props.user_id));
    const is_deactivated = (): boolean =>
        !user().is_active && props.dm_user_ids.includes(props.user_id);
    const is_current_user = (): boolean => props.user_id === state.current_user_id;
    const unread_count = (): number =>
        state.unread_direct_message_counts[String(props.user_id)] ?? 0;
    const style = (): UserListStyle => state.user_settings.user_list_style;
    // As the web app's presence_row, the "with status" style shows
    // the user's status text under their name.
    const shown_status_text = (): string | undefined =>
        style() === "with_status" ? state.user_status_texts[props.user_id] : undefined;
    // As the web app's buddy list tooltips: at once, to the left of
    // the row.
    const tooltip = create_tooltip({placement: "left", delay_ms: 0});
    // As in the web app, an animated status emoji plays while the
    // mouse is on the row.
    const [is_hovered, set_is_hovered] = createSignal(false);
    let status_text_element: HTMLElement | undefined;
    // As the web app, the tooltip repeats the status text only where
    // the row does not show all of it.
    const should_show_status = (): boolean =>
        status_text_element === undefined ||
        !status_text_element.isConnected ||
        status_text_element.scrollWidth > status_text_element.clientWidth;
    // As the web app, a click on the avatar opens the user's card, and
    // one on the current user's own status emoji the status dialog.
    // With the keyboard, the card's button does both.
    function open_part(target: Element): boolean {
        const avatar = target.closest<HTMLElement>(".buddy-avatar-container");
        if (avatar !== null) {
            tooltip.hide();
            toggle_popover({
                kind: "user_card",
                user_id: props.user_id,
                anchor: avatar,
                placement: "left-start",
            });
            return true;
        }
        if (is_current_user() && target.closest(".buddy-status-emoji-anchor") !== null) {
            user_status_overlay(state).set_open(true);
            return true;
        }
        return false;
    }
    return (
        <li class="buddy-list-item">
            <a
                class={[
                    "buddy-row text-selectable-link",
                    {
                        "buddy-row-offline": status() === "offline" || is_deactivated(),
                        "buddy-row-highlighted": props.is_highlighted,
                        "buddy-row-with-status-text": shown_status_text() !== undefined,
                    },
                ]}
                href={narrow_to_hash({kind: "dm", user_ids: [props.user_id]}, url_context)}
                draggable="false"
                aria-describedby={tooltip.described_by()}
                data-user-id={props.user_id}
                {...tooltip.anchor_props}
                onMouseEnter={() => {
                    set_is_hovered(true);
                }}
                onMouseLeave={() => {
                    set_is_hovered(false);
                }}
                onClick={(event) => {
                    if (open_part(event.target)) {
                        event.preventDefault();
                        return;
                    }
                    props.on_open();
                }}
            >
                <Show
                    when={style() === "with_avatar"}
                    fallback={
                        <span class="buddy-presence-slot">
                            <PresenceDot status={is_deactivated() ? "deactivated" : status()} />
                        </span>
                    }
                >
                    <span class="buddy-avatar-container">
                        <img
                            class="buddy-avatar"
                            src={user().avatar_url ?? `/avatar/${props.user_id}`}
                            alt=""
                            loading="lazy"
                        />
                        <Show
                            when={is_deactivated()}
                            fallback={
                                <span
                                    class={["user-circle", `user-circle-${status()}`]}
                                    aria-hidden="true"
                                />
                            }
                        >
                            <span class="user-circle user-circle-deactivated" aria-hidden="true">
                                <DeactivatedIcon class="user-circle-deactivated-icon" />
                            </span>
                        </Show>
                    </span>
                </Show>
                <span dir="auto" class="buddy-label">
                    <span
                        class={[
                            "buddy-name",
                            {"buddy-name-unsubscribed": props.is_unsubscribed_participant},
                        ]}
                    >
                        {user().full_name}
                    </span>
                    <Show when={is_current_user()}>
                        {" "}
                        <span class="buddy-name-note">{$t({defaultMessage: "(you)"})}</span>
                    </Show>
                    <Show when={user().is_guest && state.realm.realm_enable_guest_user_indicator}>
                        {" "}
                        <span class="buddy-name-note">{$t({defaultMessage: "(guest)"})}</span>
                    </Show>
                    <StatusEmoji
                        user_id={props.user_id}
                        row_tooltip={tooltip}
                        is_row_hovered={is_hovered()}
                    />
                    <span class="visually-hidden buddy-presence-label">
                        {is_deactivated()
                            ? $t({defaultMessage: "Deactivated"})
                            : presence_label(status())}
                    </span>
                    <Show when={shown_status_text()}>
                        {(text) => (
                            <span
                                dir="auto"
                                ref={(element) => {
                                    status_text_element = element;
                                }}
                                class="buddy-status-text"
                            >
                                {text()}
                            </span>
                        )}
                    </Show>
                </span>
                <Show when={unread_count() > 0}>
                    <span class="buddy-unread-count">{unread_count()}</span>
                </Show>
            </a>
            <tooltip.Tooltip>
                {(shown_at) => (
                    <UserTooltipContent
                        user_ids={[props.user_id]}
                        should_show_status={should_show_status()}
                        is_unsubscribed_participant={props.is_unsubscribed_participant}
                        now={shown_at}
                    />
                )}
            </tooltip.Tooltip>
            <UserCardButton user_id={props.user_id} />
        </li>
    );
}

// As the web app's #buddy-list-menu-icon, beside the filter, in the
// look of Frosted's .tbtn.
function BuddyListMenuButton(): JSX.Element {
    let button: HTMLButtonElement | undefined;
    return (
        <button
            ref={(element) => {
                button = element;
            }}
            type="button"
            class="buddy-list-menu-button"
            aria-label={$t({defaultMessage: "User list menu"})}
            data-tooltip={$t({defaultMessage: "User list menu"})}
            aria-haspopup="menu"
            aria-expanded={is_popover_open_from(button) ? "true" : "false"}
            onClick={(event) => {
                toggle_popover({
                    kind: "buddy_list_menu",
                    anchor: event.currentTarget,
                    placement: "bottom-end",
                });
            }}
        >
            <MoreVerticalIcon class="buddy-list-menu-icon" />
        </button>
    );
}

function participants_text(count: number): string {
    return $t(
        {defaultMessage: "{N, plural, one {# participant} other {# participants}}"},
        {N: count},
    );
}

function BuddySection(props: {
    // Undefined for the one section of a view without sections.
    header:
        | {
              title: string;
              count: number;
              // The exact count, and of whom, such as "3 participants".
              tooltip: string;
              collapsed: boolean;
              on_toggle: () => void;
          }
        | undefined;
    user_ids: number[];
    empty_message: string | undefined;
    // Leads to all of the section's users, if the list leaves out
    // some who have been away for long.
    view_all?: {label: string; href: string} | undefined;
    dm_user_ids: readonly number[];
    highlighted_user_id: number | undefined;
    is_unsubscribed_participant?: (user_id: number) => boolean;
    on_open: () => void;
}): JSX.Element {
    const list_id = createUniqueId();
    const tooltip = create_tooltip({placement: "left"});
    const fold_tooltip = create_tooltip({delay_ms: EXTRA_LONG_HOVER_DELAY_MS});
    return (
        <section class="buddy-list-section">
            <Show when={props.header}>
                {(header) => (
                    <h2 class="buddy-list-section-header">
                        <button
                            type="button"
                            class="buddy-list-section-toggle"
                            {...tooltip.anchor_props}
                            aria-describedby={tooltip.described_by()}
                            aria-expanded={header().collapsed ? "false" : "true"}
                            aria-controls={list_id}
                            onClick={() => {
                                header().on_toggle();
                            }}
                        >
                            <span
                                class="buddy-list-section-chevron-anchor"
                                onPointerEnter={(event) => {
                                    tooltip.hide();
                                    fold_tooltip.anchor_props.onPointerEnter(event);
                                }}
                                onPointerLeave={(event) => {
                                    fold_tooltip.hide();
                                    const toggle = event.currentTarget.closest("button");
                                    if (toggle !== null && event.pointerType !== "touch") {
                                        tooltip.show(toggle);
                                    }
                                }}
                                onPointerDown={fold_tooltip.hide}
                            >
                                <ChevronDownIcon class="buddy-list-section-chevron" />
                            </span>
                            <span class="buddy-list-section-title">
                                {$t(
                                    {defaultMessage: "{section} ({count})"},
                                    {
                                        section: header().title,
                                        count: format_user_count(header().count),
                                    },
                                )}
                            </span>
                        </button>
                        <tooltip.Tooltip>{() => header().tooltip}</tooltip.Tooltip>
                        <fold_tooltip.Tooltip>
                            {() => fold_label("section", header().collapsed)}
                        </fold_tooltip.Tooltip>
                    </h2>
                )}
            </Show>
            <Show when={props.header?.collapsed !== true}>
                <ul id={list_id} class="buddy-list-users">
                    <For each={props.user_ids}>
                        {(user_id) => (
                            <BuddyRow
                                user_id={user_id}
                                dm_user_ids={props.dm_user_ids}
                                is_highlighted={user_id === props.highlighted_user_id}
                                is_unsubscribed_participant={
                                    props.is_unsubscribed_participant?.(user_id) ?? false
                                }
                                on_open={props.on_open}
                            />
                        )}
                    </For>
                </ul>
                <Show when={props.user_ids.length === 0 ? props.empty_message : undefined}>
                    {(message) => <p class="buddy-list-empty">{message()}</p>}
                </Show>
                <Show when={props.view_all}>
                    {(view_all) => (
                        <a class="buddy-list-view-all-link" href={view_all().href}>
                            {view_all().label}
                        </a>
                    )}
                </Show>
            </Show>
        </section>
    );
}

export function RightSidebar(props: {
    narrow: Narrow | undefined;
    filter_input_ref?: (element: HTMLInputElement) => void;
}): JSX.Element {
    const {state, actions} = use_app();
    // By value, as the route parses a new narrow when users or
    // channels change.
    const view_key = createMemo(() =>
        props.narrow === undefined ? undefined : narrow_key(props.narrow),
    );
    // As the web app's handle_post_view_change, opening a message view
    // ends the search for a user.
    const [filter_text, set_filter_text] = createSignal((previous = "") =>
        view_key() === undefined ? previous : "",
    );
    const [collapsed, set_collapsed] = createSignal<Record<SectionKey, boolean>>({
        participants: false,
        users_matching_view: false,
        // As in the web app, the others start collapsed in views
        // with sections.
        others: true,
    });
    // A new view or search starts again with the first chunk.
    const [render_limit, set_render_limit] = createSignal(() => {
        view_key();
        filter_text();
        return buddy_list_chunk_size;
    });
    let scroll_container: HTMLDivElement | undefined;
    let filter_input: HTMLInputElement | undefined;

    const place = createMemo(() => buddy_list_place(state, props.narrow));
    const channel_id = createMemo(() => place().channel_id);
    // The list waits for the channel's subscribers, so that users
    // do not jump between sections as they load. If they fail to
    // load, the list shows everyone as others.
    const subscribers_status = createMemo(() => {
        const id = channel_id();
        return id === undefined ? "loaded" : (state.channel_subscribers[id]?.status ?? "loading");
    });
    createEffect(
        () => (subscribers_status() === "loading" ? channel_id() : undefined),
        (id) => {
            if (id !== undefined) {
                void (async () => {
                    try {
                        await actions.load_channel_subscribers(id);
                    } catch {
                        // The list shows everyone, unsplit.
                    }
                })();
            }
        },
    );

    // As the web app's activity_ui.set_user_card_open: while a user
    // card opened from the list is open, the list keeps its rows and
    // their order, so that the card stays by its row. A new view or
    // search still redraws it.
    const is_user_card_open_from_list = (): boolean => {
        const popover = open_popover();
        return (
            popover?.kind === "user_card" &&
            popover.anchor instanceof HTMLElement &&
            scroll_container?.contains(popover.anchor) === true
        );
    };
    const plain_state = create_plain_buddy_state(state, channel_id);
    const drawn = createMemo<DrawnList>((previous) => {
        const narrow = props.narrow;
        const text = filter_text();
        if (
            previous !== undefined &&
            // The route parses a new narrow when users or channels
            // change, so the narrows are compared by value.
            JSON.stringify(previous.narrow) === JSON.stringify(narrow) &&
            previous.filter_text === text &&
            is_user_card_open_from_list()
        ) {
            return previous;
        }
        return {narrow, filter_text: text, data: get_buddy_list_data(plain_state(), narrow, text)};
    });
    const data = (): BuddyListData => drawn().data;
    const is_searching = (): boolean => filter_text().trim() !== "";
    const dm_user_ids = createMemo(() => place().user_ids ?? []);

    // A new view or search shows the top of the list.
    createEffect(
        () => [view_key(), filter_text()],
        () => {
            if (scroll_container !== undefined) {
                scroll_container.scrollTop = 0;
            }
            // A new search starts the cursor again at the top.
            if (document.activeElement === filter_input) {
                // Untracked: only the search moves the cursor, not
                // users coming online.
                untrack(reset_cursor);
            }
        },
        {defer: true},
    );

    const is_collapsed = (key: SectionKey): boolean =>
        !is_searching() && !data().hide_headers && collapsed()[key];

    // The rows to draw in each section: the first render_limit
    // users of the expanded sections, in order.
    const shown = createMemo((): Record<SectionKey, number[]> => {
        let remaining = render_limit();
        const take = (key: SectionKey): number[] => {
            if (is_collapsed(key)) {
                return [];
            }
            const ids = data()[key].slice(0, remaining);
            remaining -= ids.length;
            return ids;
        };
        return {
            participants: take("participants"),
            users_matching_view: take("users_matching_view"),
            others: take("others"),
        };
    });

    // The arrow keys in the filter move a cursor through the users
    // of the expanded sections, as the web app's user_cursor. It
    // shows once the user types or presses an arrow key.
    const navigable_ids = createMemo(() =>
        section_keys.flatMap((key) => (is_collapsed(key) ? [] : data()[key])),
    );
    const [cursor, set_cursor] = createSignal<number | undefined>(undefined);
    const [is_highlight_visible, set_is_highlight_visible] = createSignal(
        (previous = false) => view_key() === undefined && previous,
    );
    const highlighted_user_id = (): number | undefined =>
        is_highlight_visible() ? cursor() : undefined;

    function move_cursor_to(user_id: number | undefined): void {
        set_cursor(user_id);
        // The rows drawn are the first render_limit users the cursor
        // moves through, so the cursor's row is drawn too.
        const index = user_id === undefined ? -1 : navigable_ids().indexOf(user_id);
        if (index >= render_limit()) {
            set_render_limit(index + buddy_list_chunk_size);
        }
    }

    function reset_cursor(): void {
        move_cursor_to(navigable_ids()[0]);
    }

    function step_cursor(step: 1 | -1): void {
        const ids = navigable_ids();
        const current = cursor();
        if (current === undefined || !ids.includes(current)) {
            reset_cursor();
            set_is_highlight_visible(true);
            return;
        }
        // The first press shows the cursor where it is.
        if (!is_highlight_visible()) {
            set_is_highlight_visible(true);
            return;
        }
        const next = ids[ids.indexOf(current) + step];
        if (next !== undefined) {
            move_cursor_to(next);
        }
    }

    function row_element(user_id: number): HTMLElement | undefined {
        return (
            scroll_container?.querySelector<HTMLElement>(
                `.buddy-row[data-user-id="${CSS.escape(String(user_id))}"]`,
            ) ?? undefined
        );
    }

    createEffect(
        () => highlighted_user_id(),
        (user_id) => {
            if (user_id !== undefined) {
                row_element(user_id)?.scrollIntoView({block: "nearest"});
            }
        },
    );

    // As the web app's clear_search, after the user opens a
    // conversation from the list.
    function clear_filter(): void {
        set_filter_text("");
        set_is_highlight_visible(false);
        filter_input?.blur();
    }

    function render_more_if_needed(list: HTMLElement): void {
        const {scrollTop, scrollHeight, clientHeight} = list;
        if (scrollHeight - scrollTop - clientHeight <= clientHeight) {
            set_render_limit((limit) => limit + buddy_list_chunk_size);
        }
    }

    // As buddy_data.user_is_unsubscribed_participant: known only
    // once all of the channel's subscribers have loaded.
    const is_unsubscribed_participant = (user_id: number): boolean => {
        const id = channel_id();
        const subscribers = id === undefined ? undefined : state.channel_subscribers[id];
        return subscribers?.status === "loaded" && subscribers.subscribed[user_id] !== true;
    };

    const toggle = (key: SectionKey): void => {
        set_collapsed((previous) => ({...previous, [key]: !previous[key]}));
    };

    const matching_view_empty_message = (): string | undefined => {
        if (is_searching()) {
            return $t({defaultMessage: "No matching users."});
        }
        if (!data().is_channel_view) {
            return undefined;
        }
        return data().counts.participants > 0
            ? $t({defaultMessage: "No other subscribers."})
            : $t({defaultMessage: "No subscribers."});
    };
    const users_matching_view_tooltip = (): string => {
        const count = data().counts.users_matching_view;
        const id = channel_id();
        if (id === undefined) {
            return participants_text(count);
        }
        // Without the list of subscribers, the server's count of them
        // is all that is known.
        const total = find_channel(state, id)?.subscriber_count;
        if (subscribers_status() === "failed" && total !== undefined) {
            return $t(
                {
                    defaultMessage:
                        "{N, plural, one {# total subscriber} other {# total subscribers}}",
                },
                {N: total},
            );
        }
        return $t(
            {defaultMessage: "{N, plural, one {# other subscriber} other {# other subscribers}}"},
            {N: count},
        );
    };
    // As the web app's render_view_user_list_links: where the list is
    // short of users who have been away for long, a link to them all.
    const is_shortened = (key: SectionKey): boolean =>
        !is_searching() && data()[key].length < data().counts[key];
    const view_all_subscribers = (): {label: string; href: string} | undefined => {
        const id = channel_id();
        const channel = id === undefined ? undefined : find_channel(state, id);
        if (
            channel === undefined ||
            !is_shortened("users_matching_view") ||
            !has_metadata_access(state, channel)
        ) {
            return undefined;
        }
        return {
            label: $t({defaultMessage: "View all subscribers"}),
            href: channel_settings_hash(channel, "subscribers"),
        };
    };
    const view_all_users = (): {label: string; href: string} | undefined =>
        is_shortened("others")
            ? {label: $t({defaultMessage: "View all users"}), href: "#organization/users"}
            : undefined;
    const search_empty_message = (): string | undefined =>
        is_searching() ? $t({defaultMessage: "No matching users."}) : undefined;

    return (
        <div class="right-sidebar">
            <div class="right-sidebar-top">
                <label class="user-filter">
                    <SearchIcon class="user-filter-icon" />
                    <input
                        ref={(element) => {
                            filter_input = element;
                            props.filter_input_ref?.(element);
                        }}
                        class="user-filter-input"
                        type="search"
                        placeholder={$t({defaultMessage: "Filter users"})}
                        aria-label={$t({defaultMessage: "Filter users"})}
                        autocomplete="off"
                        value={filter_text()}
                        onFocus={() => {
                            reset_cursor();
                        }}
                        onBlur={() => {
                            set_cursor(undefined);
                        }}
                        onInput={(event) => {
                            const text = event.currentTarget.value;
                            set_filter_text(text);
                            set_is_highlight_visible(text.trim() !== "");
                        }}
                        onKeyDown={(event) => {
                            switch (event.key) {
                                case "Escape":
                                    // Escape clears the filter first, as in
                                    // the web app; with no filter it closes
                                    // the sidebar overlay.
                                    if (filter_text() !== "") {
                                        event.stopPropagation();
                                        set_filter_text("");
                                        set_is_highlight_visible(false);
                                    }
                                    return;
                                case "ArrowDown":
                                case "ArrowUp":
                                    event.preventDefault();
                                    step_cursor(event.key === "ArrowDown" ? 1 : -1);
                                    return;
                                case "Enter": {
                                    event.preventDefault();
                                    const user_id = cursor();
                                    if (user_id !== undefined) {
                                        open_narrow(state, {kind: "dm", user_ids: [user_id]});
                                        clear_filter();
                                    }
                                    return;
                                }
                                case "Tab": {
                                    // After the arrow keys, Tab goes to the
                                    // cursor's row.
                                    const user_id = highlighted_user_id();
                                    const row =
                                        user_id === undefined ? undefined : row_element(user_id);
                                    if (row !== undefined && !event.shiftKey) {
                                        event.preventDefault();
                                        row.focus();
                                    }
                                    return;
                                }
                            }
                        }}
                    />
                </label>
                <BuddyListMenuButton />
            </div>
            <div
                ref={(element) => {
                    scroll_container = element;
                }}
                class="buddy-list"
                onScroll={(event) => {
                    render_more_if_needed(event.currentTarget);
                }}
                onKeyDown={(event) => {
                    move_focus_with_arrow_key(event, {
                        rows: [...event.currentTarget.querySelectorAll<HTMLElement>(".buddy-row")],
                        row_beside: (element) =>
                            element
                                .closest(".buddy-list-item")
                                ?.querySelector<HTMLElement>(".buddy-row"),
                    });
                }}
            >
                <Switch>
                    <Match when={subscribers_status() === "loading"}>
                        <p class="buddy-list-loading">{$t({defaultMessage: "Loading…"})}</p>
                    </Match>
                    <Match when={data().hide_headers}>
                        <BuddySection
                            header={undefined}
                            user_ids={shown().others}
                            empty_message={search_empty_message()}
                            view_all={view_all_users()}
                            dm_user_ids={dm_user_ids()}
                            highlighted_user_id={highlighted_user_id()}
                            on_open={clear_filter}
                        />
                    </Match>
                    <Match when={true}>
                        <Show when={data().counts.participants > 0}>
                            <BuddySection
                                header={{
                                    title: $t({defaultMessage: "This conversation"}),
                                    count: data().counts.participants,
                                    tooltip: participants_text(data().counts.participants),
                                    collapsed: is_collapsed("participants"),
                                    on_toggle() {
                                        toggle("participants");
                                    },
                                }}
                                user_ids={shown().participants}
                                is_unsubscribed_participant={is_unsubscribed_participant}
                                empty_message={search_empty_message()}
                                dm_user_ids={dm_user_ids()}
                                highlighted_user_id={highlighted_user_id()}
                                on_open={clear_filter}
                            />
                        </Show>
                        <BuddySection
                            header={{
                                title: data().is_channel_view
                                    ? $t({defaultMessage: "This channel"})
                                    : $t({defaultMessage: "This conversation"}),
                                count: data().counts.users_matching_view,
                                tooltip: users_matching_view_tooltip(),
                                collapsed: is_collapsed("users_matching_view"),
                                on_toggle() {
                                    toggle("users_matching_view");
                                },
                            }}
                            user_ids={shown().users_matching_view}
                            empty_message={matching_view_empty_message()}
                            view_all={view_all_subscribers()}
                            dm_user_ids={dm_user_ids()}
                            highlighted_user_id={highlighted_user_id()}
                            on_open={clear_filter}
                        />
                        <Show when={data().counts.others > 0}>
                            <BuddySection
                                header={{
                                    title: $t({defaultMessage: "Others"}),
                                    count: data().counts.others,
                                    tooltip: $t(
                                        {
                                            defaultMessage:
                                                "{N, plural, one {# other user} other {# other users}}",
                                        },
                                        {N: data().counts.others},
                                    ),
                                    collapsed: is_collapsed("others"),
                                    on_toggle() {
                                        toggle("others");
                                    },
                                }}
                                user_ids={shown().others}
                                empty_message={search_empty_message()}
                                view_all={view_all_users()}
                                dm_user_ids={dm_user_ids()}
                                highlighted_user_id={highlighted_user_id()}
                                on_open={clear_filter}
                            />
                        </Show>
                    </Match>
                </Switch>
                <Show when={can_invite_to_organization(state)}>
                    <a class="buddy-list-invite-link" href={invite_hash}>
                        {$t({defaultMessage: "Invite to organization"})}
                    </a>
                </Show>
            </div>
        </div>
    );
}
