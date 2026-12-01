import type {JSX} from "@solidjs/web";
import {For, Show, createEffect, createMemo, createSignal, onCleanup, onSettled} from "solid-js";
import {VList} from "virtua/solid";
import type {VListHandle} from "virtua/solid";

import {$t} from "../i18n.ts";
import {DirectMessageIcon} from "../icons.tsx";
import {MessageActionsContext, create_message_actions} from "../message_actions/message_actions.ts";
import {use_message_hotkeys} from "../message_actions/message_hotkeys.ts";
import {MessageNotice} from "../message_actions/message_notice.tsx";
import {MessagePopovers} from "../message_actions/message_popovers.tsx";
import {MoveMessagesDialog} from "../message_actions/move_messages_dialog.tsx";
import type {Narrow} from "../narrow_url.ts";
import {use_app} from "../state/app_context.ts";
import {narrow_key} from "../state/narrow_key.ts";
import type {Message, SearchMatch} from "../state/types.ts";
import {same_ids} from "../util.ts";

import {DateDivider} from "./date_divider.tsx";
import {empty_narrow_banner} from "./empty_narrow.ts";
import {create_feed_navigation} from "./feed_navigation.ts";
import {group_messages} from "./message_groups.ts";
import type {RecipientBlock} from "./message_groups.ts";
import {MessageRow} from "./message_row.tsx";
import "./message_selection.css";
import {feed_selection, updated_selection} from "./message_selection.ts";
import {create_read_tracker} from "./read_tracker.ts";
import type {ReadTracker} from "./read_tracker.ts";
import {RecipientHeader} from "./recipient_header.tsx";
import "./message_feed.css";

// Older messages load once the top of the feed is this close.
const LOAD_OLDER_THRESHOLD_PX = 600;
// The feed counts as scrolled to the bottom within this distance,
// to absorb subpixel rounding.
const AT_BOTTOM_TOLERANCE_PX = 2;

// The current time, updated at each local midnight so that "Today"
// and "Yesterday" stay right.
function create_now(): () => Date {
    const [now, set_now] = createSignal(new Date());
    onSettled(() => {
        let timer: ReturnType<typeof setTimeout>;
        const schedule = (): void => {
            const current = new Date();
            const next_midnight = new Date(
                current.getFullYear(),
                current.getMonth(),
                current.getDate() + 1,
            );
            timer = setTimeout(() => {
                set_now(new Date());
                schedule();
            }, next_midnight.getTime() - current.getTime());
        };
        schedule();
        return () => {
            clearTimeout(timer);
        };
    });
    return now;
}

function TrackedMessageRow(props: {
    message: Message;
    include_sender: boolean;
    selected: boolean;
    read_tracker: ReadTracker;
    search_match: SearchMatch | undefined;
}): JSX.Element {
    let row: HTMLDivElement | undefined;
    onSettled(() => {
        if (row === undefined) {
            return undefined;
        }
        return props.read_tracker.observe(row, props.message.id);
    });
    return (
        <MessageRow
            message={props.message}
            include_sender={props.include_sender}
            selected={props.selected}
            match_content={props.search_match?.match_content}
            ref={(element) => {
                row = element;
            }}
        />
    );
}

function BlockView(props: {
    block: RecipientBlock;
    narrow: Narrow;
    now: Date;
    selected_id: number | undefined;
    read_tracker: ReadTracker;
    // The server's search highlights, by message id.
    search_matches: Record<number, SearchMatch> | undefined;
    // Watches the block's size, until the returned function runs.
    observe_size: (element: Element) => () => void;
}): JSX.Element {
    const {state} = use_app();
    let section: HTMLElement | undefined;
    onSettled(() => (section === undefined ? undefined : props.observe_size(section)));
    return (
        <section
            ref={(element) => {
                section = element;
            }}
            class={[
                "recipient-block",
                {"recipient-block-dm": state.messages[props.block.key]?.type === "private"},
            ]}
        >
            <Show when={state.messages[props.block.key]}>
                {(first_message) => (
                    <RecipientHeader
                        message={first_message()}
                        narrow={props.narrow}
                        date_unchanged={props.block.date_unchanged}
                        year_changed={props.block.year_changed}
                        now={props.now}
                        match_topic={props.search_matches?.[props.block.key]?.match_subject}
                    />
                )}
            </Show>
            <div class="recipient-block-messages">
                {/* Rows are keyed by message id, so regrouping keeps
                    the rows already on screen. */}
                <For each={props.block.sender_runs} keyed={(run) => run.message_ids[0]}>
                    {(run) => (
                        <>
                            <Show
                                when={
                                    run().date_divider
                                        ? state.messages[run().message_ids[0]!]
                                        : undefined
                                }
                            >
                                {(first_message) => (
                                    <DateDivider
                                        timestamp={first_message().timestamp}
                                        year_changed={run().year_changed}
                                        now={props.now}
                                    />
                                )}
                            </Show>
                            <For each={run().message_ids}>
                                {(message_id, index) => (
                                    <Show when={state.messages[message_id]}>
                                        {(message) => (
                                            <TrackedMessageRow
                                                message={message()}
                                                include_sender={index() === 0}
                                                selected={props.selected_id === message_id}
                                                read_tracker={props.read_tracker}
                                                search_match={props.search_matches?.[message_id]}
                                            />
                                        )}
                                    </Show>
                                )}
                            </For>
                        </>
                    )}
                </For>
            </div>
        </section>
    );
}

function NarrowFeed(props: {narrow: Narrow}): JSX.Element {
    const {state, actions} = use_app();
    const now = create_now();

    const narrow_messages = createMemo(() => state.narrows[narrow_key(props.narrow)]);
    const message_ids = createMemo(() => narrow_messages()?.message_ids ?? []);
    const blocks = createMemo(() => group_messages(message_ids(), state.messages));
    const block_keys = createMemo(() => blocks().map((block) => block.key), {
        equals: same_ids,
    });
    const block_by_key = createMemo(() => new Map(blocks().map((block) => [block.key, block])));

    // Loading older messages adds blocks before the first one, and
    // the list then keeps its position from the end, so what is on
    // screen stays still.
    let previous_keys: readonly number[] = [];
    const prepended = createMemo(() => {
        const keys = block_keys();
        const result =
            previous_keys.length > 0 &&
            keys.at(-1) === previous_keys.at(-1) &&
            keys[0] !== previous_keys[0];
        previous_keys = keys;
        return result;
    });

    const [loading_older, set_loading_older] = createSignal(false);

    // Loads the narrow, or tries again after a failure. The state
    // records a failure, for this feed and any other of the narrow.
    async function load(): Promise<void> {
        try {
            await actions.load_narrow(props.narrow);
        } catch {
            // See above.
        }
    }

    onSettled(() => {
        void load();
    });

    // After the user marks messages as unread, the feed leaves them
    // unread until the user leaves it.
    const read_tracker = create_read_tracker({
        is_unread: (message_id) =>
            !message_actions.reading_prevented() &&
            state.unread_message_ids[message_id] === true &&
            state.messages[message_id]?.is_local_echo === false,
        async mark_as_read(message_ids) {
            await actions.mark_as_read(message_ids);
        },
    });
    onCleanup(() => {
        read_tracker.dispose();
    });

    // Solid's compiler assigns this from the list's ref, while the
    // list is mounted.
    // eslint-disable-next-line no-unassigned-vars
    let list!: VListHandle;
    let root: HTMLDivElement | undefined;
    let block_count = 0;
    let at_bottom = true;
    let scrolled_to_start = false;
    let auto_loaded_before: number | undefined;

    const can_load_older = createMemo(() => {
        const narrow = narrow_messages();
        return narrow !== undefined && !narrow.found_oldest && !narrow.loading && !loading_older();
    });

    async function load_older_near_top(can_load: boolean): Promise<void> {
        if (!can_load || list === undefined || list.scrollOffset > LOAD_OLDER_THRESHOLD_PX) {
            return;
        }
        set_loading_older(true);
        try {
            await actions.load_older(props.narrow);
        } catch {
            // Scrolling to the top again retries.
        } finally {
            set_loading_older(false);
        }
    }

    const selection = feed_selection(state);
    const selection_owner = selection.take();
    const message_actions = create_message_actions({
        narrow: props.narrow,
        state,
        actions,
        selection,
    });
    use_message_hotkeys(message_actions, state);
    const navigation = create_feed_navigation({
        selection,
        message_ids,
        block_index(message_id) {
            const index = blocks().findIndex((block) =>
                block.sender_runs.some((run) => run.message_ids.includes(message_id)),
            );
            return index === -1 ? undefined : index;
        },
        root: () => root,
        list: () => list,
    });
    // The selection follows the narrow's messages. It starts afresh
    // in each feed, rather than near the previous narrow's selection.
    let selection_started = false;
    // The narrow's list of IDs is a store array that changes in
    // place, so the effect copies it to track its items.
    createEffect(
        () => [...message_ids()],
        (ids) => {
            const previous = selection_started ? selection.current_id() : undefined;
            selection_started = true;
            selection.set_selected_id(updated_selection(ids, previous));
        },
    );
    onCleanup(() => {
        selection.give_up(selection_owner);
    });
    // As in Zulip, clicking a message selects it, unless the click
    // is on a control, or selects text.
    function on_click(event: MouseEvent): void {
        if (
            !(event.target instanceof Element) ||
            event.target.closest("a, button, input, textarea, summary, [role='button']") !== null ||
            document.getSelection()?.type === "Range"
        ) {
            return;
        }
        const row = event.target.closest<HTMLElement>(".message-row[data-message-id]");
        const message_id = Number(row?.dataset["messageId"]);
        if (row !== null && message_ids().includes(message_id)) {
            navigation.select(message_id, {scroll: false});
        }
    }

    function on_scroll(offset: number): void {
        if (list === undefined) {
            return;
        }
        navigation.on_scroll();
        at_bottom = offset >= list.scrollSize - list.viewportSize - AT_BOTTOM_TOLERANCE_PX;
        void load_older_near_top(can_load_older());
    }

    function scroll_to_bottom(count: number): void {
        if (list !== undefined) {
            list.scrollToIndex(count - 1, {align: "end"});
        }
    }

    // Stage one opens a narrow at its newest message, and follows
    // new messages while the feed is scrolled to the bottom.
    createEffect(
        () => ({
            count: block_keys().length,
            first: message_ids()[0],
            last: message_ids().at(-1),
            can_load: can_load_older(),
        }),
        ({count, first, last, can_load}, previous) => {
            block_count = count;
            if (count === 0) {
                scrolled_to_start = false;
                return;
            }
            if (!scrolled_to_start) {
                scrolled_to_start = true;
                at_bottom = true;
                scroll_to_bottom(count);
            } else if (at_bottom && last !== previous?.last) {
                scroll_to_bottom(count);
            }
            // A feed shorter than its viewport cannot be scrolled up
            // to load more. Try once for each oldest message, so a load
            // that brings nothing does not repeat forever.
            if (can_load && first !== auto_loaded_before) {
                auto_loaded_before = first;
                void load_older_near_top(true);
            }
        },
    );

    // Rows at the bottom grow when an image loads, a reaction is
    // added or a message is edited. A feed scrolled to the bottom
    // stays there. A grown row does not scroll the feed, so at_bottom
    // still holds what the user last saw. The scroll waits for the
    // next frame: scrolling inside a resize callback changes the
    // layout the browser is still reporting, which it reports as a
    // "ResizeObserver loop" error.
    let bottom_frame: number | undefined;
    function keep_at_bottom(): void {
        bottom_frame ??= requestAnimationFrame(() => {
            bottom_frame = undefined;
            if (at_bottom && block_count > 0) {
                scroll_to_bottom(block_count);
            }
        });
    }
    // The blocks are watched, not the list's content element: the
    // list resizes that element while it handles its own resize
    // callbacks for the blocks' items, which would report the same
    // loop error for an observer of the content.
    const block_observer = new ResizeObserver(keep_at_bottom);
    function observe_block_size(element: Element): () => void {
        block_observer.observe(element);
        return () => {
            block_observer.unobserve(element);
        };
    }
    onSettled(() => () => {
        block_observer.disconnect();
        if (bottom_frame !== undefined) {
            cancelAnimationFrame(bottom_frame);
        }
    });

    const state_view = createMemo(() => {
        const narrow = narrow_messages();
        if (message_ids().length > 0) {
            return "messages";
        }
        if (narrow?.failed === true) {
            return "error";
        }
        if (
            narrow === undefined ||
            narrow.loading ||
            !narrow.found_oldest ||
            !narrow.found_newest
        ) {
            return "loading";
        }
        return "empty";
    });

    return (
        <MessageActionsContext value={message_actions}>
            <div
                ref={(element) => {
                    root = element;
                }}
                class="message-feed"
                data-narrow-kind={props.narrow.kind}
                onClick={on_click}
            >
                <Show when={state_view() === "messages"}>
                    <VList
                        ref={list}
                        class="message-feed-list"
                        data={block_keys()}
                        shift={prepended()}
                        onScroll={on_scroll}
                        onResize={() => {
                            keep_at_bottom();
                            void load_older_near_top(can_load_older());
                        }}
                    >
                        {(key) => (
                            <Show when={block_by_key().get(key)}>
                                {(block) => (
                                    <BlockView
                                        block={block()}
                                        narrow={props.narrow}
                                        now={now()}
                                        selected_id={selection.selected_id()}
                                        read_tracker={read_tracker}
                                        search_matches={narrow_messages()?.search_matches}
                                        observe_size={observe_block_size}
                                    />
                                )}
                            </Show>
                        )}
                    </VList>
                    <Show when={loading_older()}>
                        <div class="message-feed-loading-older" role="status">
                            {$t({defaultMessage: "Loading older messages…"})}
                        </div>
                    </Show>
                </Show>
                <Show when={state_view() === "loading"}>
                    <div class="message-feed-status" role="status">
                        <span class="message-feed-spinner" aria-hidden="true" />
                        {$t({defaultMessage: "Loading messages…"})}
                    </div>
                </Show>
                <Show when={state_view() === "error"}>
                    <div class="message-feed-status" role="alert">
                        <p>{$t({defaultMessage: "Messages could not be loaded."})}</p>
                        <button
                            type="button"
                            class="message-feed-retry"
                            onClick={() => {
                                void load();
                            }}
                        >
                            {$t({defaultMessage: "Try again"})}
                        </button>
                    </div>
                </Show>
                <Show when={state_view() === "empty"}>
                    <div class="message-feed-status message-feed-empty">
                        <span class="message-feed-empty-icon-tile">
                            <DirectMessageIcon class="message-feed-empty-icon" />
                        </span>
                        <p class="message-feed-empty-title">
                            {empty_narrow_banner(props.narrow, state).title}
                        </p>
                        <Show when={empty_narrow_banner(props.narrow, state).description}>
                            {(description) => (
                                <p class="message-feed-empty-description">{description()}</p>
                            )}
                        </Show>
                    </div>
                </Show>
                <MessagePopovers message_actions={message_actions} root={() => root} />
                <MoveMessagesDialog message_actions={message_actions} />
                <MessageNotice message_actions={message_actions} />
            </div>
        </MessageActionsContext>
    );
}

// The messages of a narrow, oldest first, in a virtualized list of
// recipient blocks.
export function MessageFeed(props: {narrow: Narrow}): JSX.Element {
    // A new narrow gets a fresh feed, with its own scroll position
    // and loading state.
    return (
        <Show when={narrow_key(props.narrow)} keyed>
            {(_key) => <NarrowFeed narrow={props.narrow} />}
        </Show>
    );
}
