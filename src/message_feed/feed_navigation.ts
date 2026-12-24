// Moving the feed's selected message with the keyboard, and keeping
// it on screen as the user scrolls, as zulip/zulip's
// web/src/navigate.ts and message_viewport.ts (Apache-2.0). The
// geometry lives in message_selection.ts; this reads the rows on
// screen and scrolls the virtualized list.

import type {Accessor} from "solid-js";
import {onSettled} from "solid-js";
import type {VListHandle} from "virtua/solid";

import {hotkey_priority, use_hotkeys} from "../hotkeys/hotkey_dispatcher.ts";

import type {FeedSelection, RenderedRow, VisibleArea} from "./message_selection.ts";
import {
    adjacent_message_id,
    autoscroll_distance,
    is_long_message,
    page_scroll_amount,
    passed_message_ids,
    recenter_scroll_delta,
    selection_in_view,
    uncovering_scroll_delta,
} from "./message_selection.ts";

// The list counts as scrolled to an end within this distance, to
// absorb subpixel rounding.
const AT_EDGE_TOLERANCE_PX = 2;
// The list draws and measures what a scroll brings in within this
// time.
const DRAWING_MS = 500;

// What moving in the feed needs of its virtualized list.
export type NavigableList = Pick<
    VListHandle,
    "scrollBy" | "scrollOffset" | "scrollSize" | "scrollToIndex" | "viewportSize"
>;

export type FeedNavigationOptions = {
    selection: FeedSelection;
    message_ids: Accessor<readonly number[]>;
    // The index in the list of the block that holds a message.
    block_index: (message_id: number) => number | undefined;
    // The feed's element, and its list while it shows messages.
    root: () => HTMLElement | undefined;
    list: () => NavigableList | undefined;
    // Stops the feed moving to the message it opened at, so that it
    // does not undo the user's moves.
    stop_positioning: () => void;
    // Whether the feed has the narrow's newest (1) or oldest (-1)
    // message, and loads it in place of what it has.
    has_end: (direction: 1 | -1) => boolean;
    load_end: (direction: 1 | -1) => Promise<void>;
    // Scrolls the list to its end or its start.
    scroll_to_end: (direction: 1 | -1) => void;
    // Whether the feed still scrolls to its place, such as to what was
    // added at its end or after it changed size, so that where it is
    // now does not say what the user looks at.
    is_place_settling: () => boolean;
    // Whether the user scrolls, other than with a key.
    is_user_scrolling: () => boolean;
    // Marks messages as read, where the narrow allows it. The message
    // that the selection left, if any, is one that the user has seen.
    mark_as_read: (message_ids: number[], left_message_id?: number) => Promise<void>;
    // Marks the feed as read if its newest message is on screen, for
    // keys that may not scroll it.
    process_visible: () => void;
    // Reads out the selected message, after a key moved in the feed.
    announce_selection: () => void;
};

export type FeedNavigation = {
    // Selects a message, scrolling it into view if asked to.
    select: (message_id: number, options: {scroll: boolean}) => void;
    // Scrolls a message into view, without selecting it.
    show: (message_id: number) => void;
    // Call when the list scrolled.
    on_scroll: () => void;
    // Selects the last message and scrolls to the bottom, as End.
    to_bottom: () => void;
    // How far to scroll to show what was added this far below the
    // screen, keeping the selected message on it. moved: how much of
    // it the list has scrolled already.
    distance_to_follow: (options: {below: number; moved: number}) => number;
    // Call when the compose box has opened below the feed.
    uncover_selected: () => void;
};

// Elements that Space and Enter activate.
function is_activatable(element: Element | null): boolean {
    return element !== null && element.closest("a, button, [role='button'], summary") !== null;
}

export function create_feed_navigation(options: FeedNavigationOptions): FeedNavigation {
    const {selection} = options;

    function scroller(): HTMLElement | undefined {
        return options.root()?.querySelector<HTMLElement>(".message-feed-list") ?? undefined;
    }

    function row_element(message_id: number): HTMLElement | undefined {
        return (
            options
                .root()
                ?.querySelector<HTMLElement>(
                    `.message-row[data-message-id="${CSS.escape(String(message_id))}"]`,
                ) ?? undefined
        );
    }

    // The scroller's area, less the recipient header stuck to its top,
    // as Zulip's message_viewport_info.
    function visible_area(element: HTMLElement): VisibleArea {
        const rect = element.getBoundingClientRect();
        let top = rect.top;
        for (const header of element.querySelectorAll(".recipient-header")) {
            const header_rect = header.getBoundingClientRect();
            if (header_rect.top <= rect.top + 1 && header_rect.bottom > rect.top) {
                top = header_rect.bottom;
                break;
            }
        }
        return {top, bottom: rect.bottom};
    }

    function at_top(list: NavigableList): boolean {
        return list.scrollOffset <= AT_EDGE_TOLERANCE_PX;
    }

    function at_bottom(list: NavigableList): boolean {
        return list.scrollOffset >= list.scrollSize - list.viewportSize - AT_EDGE_TOLERANCE_PX;
    }

    // The message that was just scrolled into view. While it is the
    // selected one, it stays there, rather than the selection moving to
    // what is on screen: the messages drawn above it may be taller than
    // the list guessed, which pushes it down.
    let placed: {message_id: number; until: number} | undefined;

    // Scrolls a selected row into view, as Zulip's recenter_view.
    // Returns false when the row is not rendered.
    function recenter(message_id: number, max_delta = Infinity): boolean {
        const list = options.list();
        const element = scroller();
        const row = row_element(message_id);
        if (list === undefined || element === undefined || row === undefined) {
            return false;
        }
        const rect = row.getBoundingClientRect();
        const delta = recenter_scroll_delta(
            {top: rect.top, height: rect.height},
            visible_area(element),
        );
        // A jump of more than a page would skip what the user wanted
        // to read; the arrow keys then page through the message.
        if (delta !== 0 && Math.abs(delta) <= max_delta) {
            placed = {message_id, until: performance.now() + DRAWING_MS};
            list.scrollBy(delta);
        }
        return true;
    }

    // A focused control, such as after its menu closed, would take
    // Enter for the message that the selection left.
    function leave_message_control(): void {
        const focused = document.activeElement;
        if (
            focused instanceof HTMLElement &&
            focused.matches(".message-control") &&
            focused.closest(".message-row") !== null
        ) {
            focused.blur();
        }
    }

    // The message to scroll to once its row is drawn.
    let shown_id: number | undefined;

    // Moves the selection, reading the messages it moves past, as
    // Zulip's message_selected handler.
    function move_selection(message_id: number): void {
        const previous_id = selection.current_id();
        shown_id = undefined;
        selection.set_selected_id(message_id);
        if (message_id !== previous_id) {
            leave_message_control();
        }
        const passed = passed_message_ids(options.message_ids(), previous_id, message_id);
        if (passed.length > 0) {
            void options.mark_as_read(passed, previous_id);
        }
    }

    function show(message_id: number): void {
        shown_id = undefined;
        if (recenter(message_id)) {
            return;
        }
        // The row is not rendered: scroll its block into view first.
        const index = options.block_index(message_id);
        const list = options.list();
        if (index !== undefined && list !== undefined) {
            shown_id = message_id;
            list.scrollToIndex(index, {align: "center"});
            requestAnimationFrame(() => {
                if (shown_id === message_id) {
                    recenter(message_id);
                }
            });
        }
    }

    function select(message_id: number, {scroll}: {scroll: boolean}): void {
        move_selection(message_id);
        if (scroll) {
            show(message_id);
        }
    }

    function page(direction: 1 | -1): void {
        const list = options.list();
        const element = scroller();
        if (list === undefined || element === undefined) {
            return;
        }
        const ids = options.message_ids();
        if (direction === 1 ? at_bottom(list) : at_top(list)) {
            const edge_id = direction === 1 ? ids.at(-1) : ids[0];
            if (edge_id !== undefined) {
                move_selection(edge_id);
            }
            if (direction === 1) {
                options.process_visible();
            }
            return;
        }
        list.scrollBy(direction * page_scroll_amount(visible_area(element)));
    }

    // The arrow keys and j and k, as Zulip's navigate.up and down.
    function move(direction: 1 | -1): void {
        const list = options.list();
        const element = scroller();
        const selected_id = selection.current_id();
        if (list === undefined || element === undefined || selected_id === undefined) {
            return;
        }
        const area = visible_area(element);
        const row = row_element(selected_id)?.getBoundingClientRect();
        // A tall message shows its hidden part before the selection
        // moves on.
        if (
            row !== undefined &&
            is_long_message(row, area) &&
            (direction === 1 ? row.bottom > area.bottom : row.top < area.top)
        ) {
            page(direction);
            return;
        }
        const next_id = adjacent_message_id(options.message_ids(), selected_id, direction);
        if (next_id === undefined) {
            // At the newest message, the feed scrolls to its end, as
            // Zulip's down(with_centering).
            if (direction === 1) {
                options.scroll_to_end(1);
                options.process_visible();
            }
            return;
        }
        move_selection(next_id);
        if (!recenter(next_id, page_scroll_amount(area))) {
            select(next_id, {scroll: true});
        }
    }

    // Home and End, as Zulip's navigate.to_home and to_end: a feed
    // that does not have the narrow's oldest or newest messages loads
    // them first.
    let end_request = 0;
    async function to_end(direction: 1 | -1): Promise<void> {
        end_request += 1;
        const this_request = end_request;
        if (!options.has_end(direction)) {
            try {
                await options.load_end(direction);
            } catch {
                // The feed keeps what it showed; pressing the key
                // again retries.
                return;
            }
            // The list draws the new messages in the next frame.
            await new Promise((resolve) => requestAnimationFrame(resolve));
            if (this_request !== end_request) {
                return;
            }
        }
        const ids = options.message_ids();
        const edge_id = direction === 1 ? ids.at(-1) : ids[0];
        if (edge_id === undefined || options.list() === undefined) {
            return;
        }
        move_selection(edge_id);
        options.scroll_to_end(direction);
        if (direction === 1) {
            options.process_visible();
        }
    }

    use_hotkeys({
        keys: [
            "ArrowDown",
            "J",
            "ArrowUp",
            "K",
            "Home",
            "End",
            "Shift+G",
            "PageDown",
            "Shift+J",
            " ",
            "PageUp",
            "Shift+K",
            "Shift+ ",
        ],
        priority: hotkey_priority.feed,
        run(key) {
            if (options.list() === undefined || options.message_ids().length === 0) {
                return false;
            }
            if ((key === " " || key === "Shift+ ") && is_activatable(document.activeElement)) {
                return false;
            }
            options.stop_positioning();
            placed = undefined;
            switch (key) {
                case "ArrowDown":
                case "J":
                    move(1);
                    break;
                case "ArrowUp":
                case "K":
                    move(-1);
                    break;
                case "Home":
                    void to_end(-1);
                    break;
                case "End":
                case "Shift+G":
                    void to_end(1);
                    break;
                case "PageDown":
                case "Shift+J":
                case " ":
                    page(1);
                    break;
                default:
                    page(-1);
            }
            options.announce_selection();
            return true;
        },
    });

    // Keeps the selection on screen after a scroll, once a frame.
    let scroll_frame: number | undefined;
    function on_scroll(): void {
        scroll_frame ??= requestAnimationFrame(() => {
            keep_selection_in_view(10);
        });
    }
    function keep_selection_in_view(frames_left: number): void {
        scroll_frame = undefined;
        if (options.is_place_settling()) {
            on_scroll();
            return;
        }
        const list = options.list();
        const element = scroller();
        const selected_id = selection.current_id();
        if (list === undefined || element === undefined || selected_id === undefined) {
            return;
        }
        if (options.is_user_scrolling()) {
            placed = undefined;
        }
        if (placed?.message_id === selected_id && performance.now() < placed.until) {
            const {until} = placed;
            show(selected_id);
            // Not for longer, however often it moves.
            placed = {message_id: selected_id, until};
            return;
        }
        const rows: RenderedRow[] = [];
        for (const row of element.querySelectorAll<HTMLElement>(".message-row[data-message-id]")) {
            const rect = row.getBoundingClientRect();
            rows.push({id: Number(row.dataset["messageId"]), top: rect.top, height: rect.height});
        }
        rows.sort((a, b) => a.id - b.id);
        const new_id = selection_in_view(rows, selected_id, visible_area(element), {
            at_top: at_top(list),
            at_bottom: at_bottom(list),
        });
        if (new_id !== undefined) {
            move_selection(new_id);
            // After a jump, such as with a dragged scroll bar, the
            // rows on screen are drawn now, and get their real
            // heights only once the list measured them.
            if (frames_left > 0) {
                scroll_frame = requestAnimationFrame(() => {
                    keep_selection_in_view(frames_left - 1);
                });
            }
        }
    }

    onSettled(() => () => {
        if (scroll_frame !== undefined) {
            cancelAnimationFrame(scroll_frame);
        }
    });

    return {
        select,
        show,
        on_scroll,
        to_bottom() {
            void to_end(1);
        },
        distance_to_follow({below, moved}) {
            const element = scroller();
            const selected_id = selection.current_id();
            const row = selected_id === undefined ? undefined : row_element(selected_id);
            const row_top = row?.getBoundingClientRect().top;
            return element === undefined
                ? 0
                : autoscroll_distance({
                      below,
                      selected_top: row_top === undefined ? undefined : row_top + moved,
                      area: visible_area(element),
                  });
        },
        uncover_selected() {
            const element = scroller();
            const selected_id = selection.current_id();
            const row = selected_id === undefined ? undefined : row_element(selected_id);
            if (element === undefined || row === undefined) {
                return;
            }
            const {top, height} = row.getBoundingClientRect();
            const delta = uncovering_scroll_delta({top, height}, visible_area(element));
            if (delta > 0) {
                options.list()?.scrollBy(delta);
            }
        },
    };
}
