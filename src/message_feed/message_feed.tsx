import type {JSX} from "@solidjs/web";
import {
    For,
    Match,
    Show,
    Switch,
    createEffect,
    createMemo,
    createSignal,
    flush,
    onCleanup,
    onSettled,
    untrack,
} from "solid-js";
import {VList} from "virtua/solid";
import type {VListHandle} from "virtua/solid";

import {create_selection_announcer} from "../a11y/selection_announcer.ts";
import {focus_once} from "../a11y/skip_link.tsx";
import {error_text} from "../api/error_text.ts";
import {create_today} from "../clock.ts";
import {create_compose_fade} from "../compose/compose_fade.ts";
import {compose_controller} from "../compose/compose_state.ts";
import {Button} from "../controls/button.tsx";
import {has_next_unread_topic, next_unread_direct_message} from "../hotkeys/next_unread.ts";
import {
    go_to_next_unread_direct_message,
    go_to_next_unread_topic,
} from "../hotkeys/next_unread_navigation.ts";
import {$t} from "../i18n.ts";
import {UnplugIcon} from "../icons.tsx";
import {is_keyboard_used} from "../keyboard_used.ts";
import {is_touch_screen} from "../layout/media_query.ts";
import {ConversationName, NarrowTitle} from "../layout/narrow_title.tsx";
import {SheetTitle} from "../layout/sheet_title.tsx";
import {FeedMessageIdsContext} from "../lightbox/feed_media.ts";
import {EditLastMessageHotkey} from "../message_actions/edit_last_message.tsx";
import {MessageActionsContext, create_message_actions} from "../message_actions/message_actions.ts";
import {use_message_click} from "../message_actions/message_click.ts";
import {message_edits} from "../message_actions/message_edits.ts";
import {use_message_hotkeys} from "../message_actions/message_hotkeys.ts";
import {MessagePopovers} from "../message_actions/message_popovers.tsx";
import {use_message_right_click} from "../message_actions/message_right_click.ts";
import {use_message_touch} from "../message_actions/message_touch.ts";
import {
    ToolbarEmojisContext,
    create_toolbar_emojis,
} from "../message_actions/toolbar_reactions.tsx";
import {is_conversation_view, is_dm_feed, narrow_place} from "../narrow_place.ts";
import type {Narrow} from "../narrow_url.ts";
import {narrow_to_hash} from "../narrow_url.ts";
import {use_user_card_hotkeys} from "../popovers/user_card_hotkeys.ts";
import {follow_shown_view} from "../routing/beside_inbox.ts";
import {open_message, open_narrow_near} from "../routing/open_view.ts";
import {use_app} from "../state/app_context.ts";
import {find_channel} from "../state/channel_info.ts";
import {client_activity} from "../state/client_activity.ts";
import {loaded_date_anchor_message_id, narrow_anchor_date} from "../state/date_anchor.ts";
import {on_messages_moved} from "../state/message_moves.ts";
import {contains_no_partial_conversations, narrow_terms} from "../state/narrow_filter.ts";
import {narrow_key} from "../state/narrow_key.ts";
import {make_narrow_url_context} from "../state/narrow_url_context.ts";
import type {ChannelInfo, Message, SearchMatch} from "../state/types.ts";
import {array_compare} from "../util.ts";
import {CenteredPageButtons} from "../views/centered_page.tsx";
import {ErrorPage} from "../views/error_page.tsx";

import {pass_on_clicks_while_scrolling} from "./clicks_while_scrolling.ts";
import {message_condense} from "./condense.ts";
import type {ConversationStart} from "./conversation_start.ts";
import {conversation_start} from "./conversation_start.ts";
import {ConversationStartLine} from "./conversation_start_line.tsx";
import {copy_context, install_copy_handler} from "./copy_messages.ts";
import {DateDivider} from "./date_divider.tsx";
import {EmptyNarrowNotice} from "./empty_narrow_help.tsx";
import {track_empty_space} from "./empty_space.ts";
import {EndOfResultsNotice, HistoryLimitNotice} from "./end_of_results_notice.tsx";
import type {FeedDialogsHost} from "./feed_dialogs_host.tsx";
import {create_feed_dialogs_host} from "./feed_dialogs_host.tsx";
import {feed_end} from "./feed_end.ts";
import {create_feed_navigation} from "./feed_navigation.ts";
import {register_feed_place} from "./feed_place.ts";
import {create_feed_reveal} from "./feed_reveal.ts";
import {
    conversation_unread_count,
    first_unread_message_id,
    opening_message_id,
} from "./first_unread.ts";
import {view_after_move} from "./follow_moved_messages.ts";
import {keep_block_heights, kept_block_heights} from "./kept_block_heights.ts";
import {create_loading_older_notice} from "./loading_older_notice.ts";
import {MarkReadBanner, MarkedAsReadBanner} from "./mark_read_banner.tsx";
import {MessageFeedLoading} from "./message_feed_loading.tsx";
import {group_messages} from "./message_groups.ts";
import type {RecipientBlock, SenderRun} from "./message_groups.ts";
import {MessageRow} from "./message_row.tsx";
import "./message_selection.css";
import {feed_selection, updated_selection} from "./message_selection.ts";
import {create_revealed_messages} from "./muted_messages.tsx";
import type {RevealedMessages} from "./muted_messages.tsx";
import {last_visible_id_up_to, visible_message_ids} from "./muted_topics.ts";
import {create_new_messages} from "./new_messages.ts";
import {NewMessagesTag} from "./new_messages_tag.tsx";
import {create_older_unreads} from "./older_unreads.ts";
import {OlderUnreadsBanner} from "./older_unreads_banner.tsx";
import type {MessagePlace} from "./opening_place.ts";
import {
    create_place_keeper,
    id_that_keeps_place,
    message_offset,
    open_next_feed_at,
    recipient_header_height_px,
    take_opening_place,
} from "./opening_place.ts";
import type {NotMarkingReason} from "./read_policy.ts";
import {not_marking_reason} from "./read_policy.ts";
import {create_read_tracker} from "./read_tracker.ts";
import type {ReadTracker} from "./read_tracker.ts";
import {RecipientHeader} from "./recipient_header.tsx";
import {create_scroll_to_bottom_button} from "./scroll_to_bottom_button.ts";
import type {ScrollToBottomButtonMode} from "./scroll_to_bottom_button.tsx";
import {ScrollToBottomButtonView} from "./scroll_to_bottom_button.tsx";
import {ScrollToDateButton} from "./scroll_to_date_button.tsx";
import {create_selected_messages} from "./selected_messages.ts";
import {SubscriptionChangeText, SubscriptionNote} from "./subscription_note.tsx";
import {format_recipient_date} from "./time_format.ts";
import type {TopicEdits} from "./topic_edits.ts";
import {create_topic_edits} from "./topic_edits.ts";
import {TrailingBookend} from "./trailing_bookend.tsx";
import {TypingNotifications} from "./typing_notifications.tsx";
import {create_used_messages} from "./used_messages.ts";
import {create_view_reading, unread_count_in_view} from "./view_reading.ts";
import "./message_feed.css";

// Older messages load once the top of the feed is this close, and
// newer ones once its bottom is.
const LOAD_OLDER_THRESHOLD_PX = 600;
// A message of two lines, with its sender.
const ESTIMATED_MESSAGE_HEIGHT_PX = 70;
// The feed counts as scrolled to the bottom within this distance,
// to absorb subpixel rounding.
const AT_BOTTOM_TOLERANCE_PX = 2;
// Scrolling this soon after a wheel, touch or pointer event counts as
// the user's own, rather than the keyboard's or the feed's.
const USER_SCROLL_WINDOW_MS = 300;
// For this long after the feed scrolls to its end, unless the user
// moves, the list may still measure the blocks there and move them.
const END_SETTLES_MS = 500;
// How long the line of a quote is held in its place after it opens.
const QUOTE_SETTLES_MS = 300;

// The list's last item, after the blocks, whose keys are message
// ids: the typing line, which scrolls with the messages, as in
// Frosted and the web app.
const TYPING_ITEM = -1;
// Before it, the end of a channel's feed, once the newest message is
// loaded.
const BOOKEND_ITEM = -2;

function TrackedMessageRow(props: {
    message: Message;
    include_sender: boolean;
    reactions_first: boolean;
    selected: boolean;
    read_tracker: ReadTracker;
    revealed_messages: RevealedMessages;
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
            reactions_first={props.reactions_first}
            selected={props.selected}
            match_content={props.search_match?.match_content}
            revealed_messages={props.revealed_messages}
            ref={(element) => {
                row = element;
            }}
        />
    );
}

function BlockView(props: {
    block: RecipientBlock;
    // The feed's first block sits at the top of the sheet, with no
    // gap above its header.
    first: boolean;
    // The block ends beside the button that floats at the feed's end.
    beside_button: boolean;
    // Where the conversation begins, once that is loaded.
    conversation_start: ConversationStart | undefined;
    // The block is a continued one at the top of the screen, so it
    // shows its conversation's header, stuck there.
    stuck: boolean;
    narrow: Narrow;
    now: Date;
    selected_id: number | undefined;
    // The user is composing to another conversation.
    faded: boolean;
    read_tracker: ReadTracker;
    revealed_messages: RevealedMessages;
    // The server's search highlights, by message id.
    search_matches: Record<number, SearchMatch> | undefined;
    topic_edits: TopicEdits;
    // The bar beside unread messages goes on from the block above, or
    // into the one below.
    bar_from_above: boolean;
    bar_goes_below: boolean;
    // What the tag above the first new message says.
    new_message_count: number;
    // Watches the block's size, until the returned function runs.
    observe_size: (element: Element) => () => void;
}): JSX.Element {
    const {state} = use_app();
    const header = (): JSX.Element => (
        <Show
            when={
                !is_conversation_view(props.narrow) && state.messages[props.block.header_message_id]
            }
        >
            {(header_message) => (
                <RecipientHeader
                    message={header_message()}
                    narrow={props.narrow}
                    match_topic={
                        props.search_matches?.[props.block.header_message_id]?.match_subject
                    }
                    topic_edits={props.topic_edits}
                    date={
                        <Show when={first_message()}>
                            {(message) => (
                                <ScrollToDateButton
                                    class="recipient-header-date"
                                    timestamp={message().timestamp}
                                    year_changed={props.block.sender_runs[0]?.year_changed === true}
                                    now={props.now}
                                    narrow={props.narrow}
                                />
                            )}
                        </Show>
                    }
                />
            )}
        </Show>
    );
    const first_message = (): Message | undefined => {
        const message_id = props.block.sender_runs[0]?.message_ids[0];
        return message_id === undefined ? undefined : state.messages[message_id];
    };
    // The header above the block's first messages shows their day.
    const has_date_divider = (run: SenderRun): boolean =>
        run.date_divider &&
        (props.block.continued ||
            is_conversation_view(props.narrow) ||
            run.message_ids[0] !== props.block.sender_runs[0]?.message_ids[0]);
    const start_above = (run: SenderRun): ConversationStart | undefined =>
        props.conversation_start?.message_id === run.message_ids[0]
            ? props.conversation_start
            : undefined;
    const new_count_above = (run: SenderRun): number | undefined =>
        run.starts_new_messages ? props.new_message_count : undefined;
    const channel_of = (message_id: number): ChannelInfo | undefined => {
        const message = state.messages[message_id];
        return message?.type === "stream" ? find_channel(state, message.stream_id) : undefined;
    };
    let section: HTMLElement | undefined;
    onSettled(() => (section === undefined ? undefined : props.observe_size(section)));
    return (
        <section
            ref={(element) => {
                section = element;
            }}
            class={[
                "recipient-block",
                {
                    "recipient-block-dm": state.messages[props.block.key]?.type === "private",
                    "recipient-block-first": props.first,
                    "recipient-block-beside-button": props.beside_button,
                    "recipient-block-continued": props.block.continued,
                    "recipient-block-continues": props.block.continues,
                    "recipient-block-faded": props.faded,
                    "recipient-block-bar-from-above": props.bar_from_above,
                    "recipient-block-bar-goes-below": props.bar_goes_below,
                },
            ]}
        >
            <Show when={channel_of(props.block.key)}>
                {(channel) => (
                    <Show when={props.block.subscription_change}>
                        {(change) => <SubscriptionNote change={change()} channel={channel()} />}
                    </Show>
                )}
            </Show>
            <Show when={props.block.continued} fallback={header()}>
                <Show when={props.stuck}>
                    <div class="recipient-block-stuck-header">{header()}</div>
                </Show>
            </Show>
            <div
                class="recipient-block-messages"
                role="list"
                aria-label={$t({defaultMessage: "Messages"})}
            >
                {/* Rows are keyed by message id, so regrouping keeps
                    the rows already on screen. */}
                <For each={props.block.sender_runs} keyed={(run) => run.message_ids[0]}>
                    {(run) => (
                        <>
                            <Show when={channel_of(run().message_ids[0]!)}>
                                {(channel) => (
                                    <Show when={run().subscription_change}>
                                        {(change) => (
                                            <div class="subscription-divider" role="listitem">
                                                <SubscriptionChangeText
                                                    change={change()}
                                                    channel={channel()}
                                                />
                                            </div>
                                        )}
                                    </Show>
                                )}
                            </Show>
                            <Show
                                when={
                                    has_date_divider(run())
                                        ? state.messages[run().message_ids[0]!]
                                        : undefined
                                }
                            >
                                {(first_message) => (
                                    <Show
                                        when={start_above(run())}
                                        fallback={
                                            <DateDivider
                                                timestamp={first_message().timestamp}
                                                year_changed={run().year_changed}
                                                now={props.now}
                                                narrow={props.narrow}
                                                new_message_count={new_count_above(run())}
                                            />
                                        }
                                    >
                                        {(start) => (
                                            <ConversationStartLine
                                                kind={start().kind}
                                                timestamp={first_message().timestamp}
                                                now={props.now}
                                                narrow={props.narrow}
                                                new_message_count={new_count_above(run())}
                                            />
                                        )}
                                    </Show>
                                )}
                            </Show>
                            <Show when={run().starts_new_messages && !has_date_divider(run())}>
                                <NewMessagesTag count={props.new_message_count} />
                            </Show>
                            <For each={run().message_ids}>
                                {(message_id, index) => (
                                    <Show when={state.messages[message_id]}>
                                        {(message) => (
                                            <TrackedMessageRow
                                                message={message()}
                                                include_sender={index() === 0 && !run().continued}
                                                reactions_first={
                                                    props.narrow.kind === "my_reactions"
                                                }
                                                selected={props.selected_id === message_id}
                                                read_tracker={props.read_tracker}
                                                revealed_messages={props.revealed_messages}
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

function NarrowFeed(props: {
    narrow: Narrow;
    // The message a link names.
    anchor_message_id: number | undefined;
    // Where the feed opens instead, such as where the user left it.
    opening_place: MessagePlace | undefined;
    dialogs: FeedDialogsHost;
}): JSX.Element {
    const {state, actions} = use_app();
    const now = create_today();

    const feed_key = untrack(() => narrow_key(props.narrow));
    const narrow_messages = createMemo(() => state.narrows[narrow_key(props.narrow)]);
    const message_ids = createMemo(
        () => visible_message_ids(props.narrow, narrow_messages()?.message_ids ?? [], state),
        {equals: array_compare},
    );
    // The message above the first one that the user missed while the
    // connection was lost. Undefined where they missed none that shows.
    const caught_up_from_id = (): number | undefined => {
        const narrow = narrow_messages();
        const from_id = last_visible_id_up_to(message_ids(), narrow?.caught_up_from_id);
        const to_id = last_visible_id_up_to(message_ids(), narrow?.caught_up_to_id);
        return from_id === to_id ? undefined : from_id;
    };
    const revealed_messages = create_revealed_messages(state);
    // Not yet while the feed only shows messages held from before. Once
    // the end is loaded, it stays so while older messages load.
    const is_end_loaded = createMemo((was_loaded: boolean | undefined): boolean => {
        const narrow = narrow_messages();
        return narrow?.found_newest === true && (was_loaded === true || !narrow.loading);
    });
    const {
        new_messages,
        is_new,
        restore: restore_new_messages,
    } = create_new_messages({
        state,
        message_ids,
        is_oldest_loaded: () => narrow_messages()?.found_oldest === true,
        is_newest_loaded: is_end_loaded,
        // What the user missed while the connection was lost does not
        // arrive as they watch. Nor does watching read a message where
        // the user marks them as read.
        is_watched: (last_id) =>
            at_bottom &&
            not_marking() === undefined &&
            client_activity(state).is_active &&
            document.hasFocus() &&
            caught_up_from_id() !== last_id,
        unread_count: () => conversation_unread_count(state, props.narrow),
        first_unread_id: () =>
            conversation_unread_count(state, props.narrow) === undefined
                ? undefined
                : first_unread_message_id(state, props.narrow),
    });
    const blocks = createMemo(() =>
        group_messages(
            message_ids(),
            state.messages,
            narrow_terms(props.narrow, state.current_user_id).some(
                ({operator, negated}) => operator === "channel" && negated !== true,
            ),
            new_messages().first_id,
            contains_no_partial_conversations(props.narrow),
        ),
    );
    // What the tag above the first new message says: how many there are
    // in the conversation below it, as a feed's cards hold one each.
    const new_message_count = createMemo(() => {
        const {first_id, count} = new_messages();
        if (
            first_id === undefined ||
            conversation_unread_count(state, props.narrow) !== undefined
        ) {
            return count;
        }
        const first_block = blocks().find((block) =>
            block.sender_runs.some((run) => run.starts_new_messages),
        );
        return blocks()
            .filter((block) => block.header_message_id === first_block?.header_message_id)
            .flatMap((block) => block.sender_runs.flatMap((run) => run.message_ids))
            .filter((message_id) => is_new(message_id)).length;
    });
    const start = createMemo(() => conversation_start(state, props.narrow));
    const block_index = (message_id: number): number =>
        blocks().findIndex((block) =>
            block.sender_runs.some((run) => run.message_ids.includes(message_id)),
        );
    const topic_edits = create_topic_edits(
        state,
        (message_id) => blocks()[block_index(message_id)]?.header_message_id,
    );
    const block_keys = createMemo(() => blocks().map((block) => block.key), {
        equals: array_compare,
    });
    const block_by_key = createMemo(() => new Map(blocks().map((block) => [block.key, block])));
    // Whether the bar beside unread messages goes on from the block above,
    // where a long conversation is cut.
    const is_bar_continued = (key: number): boolean => {
        const index = blocks().findIndex((block) => block.key === key);
        const last_id_above = blocks()[index - 1]?.sender_runs.at(-1)?.message_ids.at(-1);
        return (
            last_id_above !== undefined &&
            blocks()[index]?.continued === true &&
            state.unread_message_ids[last_id_above] === true &&
            state.unread_message_ids[key] === true
        );
    };
    const is_bar_continued_below = (key: number): boolean => {
        const key_below = block_keys()[block_keys().indexOf(key) + 1];
        return key_below !== undefined && is_bar_continued(key_below);
    };
    const channel_id = createMemo(() => narrow_place(props.narrow).channel_id);
    const list_items = createMemo(() => [
        ...block_keys(),
        ...(channel_id() !== undefined && narrow_messages()?.found_newest === true
            ? [BOOKEND_ITEM]
            : []),
        TYPING_ITEM,
    ]);

    // Until it has measured enough blocks, the list guesses their
    // height to tell how many fill the screen. Its own guess is so low
    // that it would first draw several screens of messages.
    const estimated_block_height = (): number =>
        untrack(
            () =>
                recipient_header_height_px(state, props.narrow) +
                (ESTIMATED_MESSAGE_HEIGHT_PX * message_ids().length) / Math.max(1, blocks().length),
        );

    let has_kept_heights = false;
    const initial_heights = (): VListHandle["cache"] => {
        const kept = untrack(() => kept_block_heights(state, feed_key, list_items()));
        has_kept_heights = kept !== undefined;
        return kept ?? [[], estimated_block_height()];
    };

    // Loading older messages adds blocks before the first one, and
    // the list then keeps its position from the end, so what is on
    // screen stays still.
    let previous_ids: readonly number[] = [];
    const prepended = createMemo(() => {
        const ids = [...message_ids()];
        const result =
            previous_ids.length > 0 &&
            ids.at(-1) === previous_ids.at(-1) &&
            ids[0] !== previous_ids[0];
        previous_ids = ids;
        return result;
    });

    const [loading_older, set_loading_older] = createSignal(false);
    const [is_at_top, set_at_top] = createSignal(false);
    const loading_older_shown = create_loading_older_notice({
        is_loading: loading_older,
        is_at_top,
    });

    const opening_place = untrack(() => props.opening_place);
    const open_at_id =
        opening_place?.message_id ??
        untrack(() => opening_message_id(state, props.narrow, props.anchor_message_id));

    // Loads the narrow, or tries again after a failure. The state
    // records a failure, for this feed and any other of the narrow.
    async function load(): Promise<void> {
        try {
            await (open_at_id === undefined
                ? actions.load_narrow(props.narrow)
                : actions.load_narrow(props.narrow, open_at_id));
        } catch {
            // See above.
        }
    }

    onSettled(() => {
        void load();
    });

    // Solid's compiler assigns this from the list's ref, while the
    // list is mounted.
    let list!: VListHandle;
    // As list, and still set after the list goes away.
    let last_list: VListHandle | undefined;
    onCleanup(() => {
        if (last_list !== undefined) {
            keep_block_heights(state, feed_key, untrack(list_items), last_list.cache);
        }
    });
    let root: HTMLDivElement | undefined;
    let strip_area: HTMLDivElement | undefined;
    const used_messages = create_used_messages(() => root);
    const selected_messages = create_selected_messages(() => root);
    const kept_blocks = createMemo(
        () => {
            const kept = new Set([...used_messages()].map((id) => block_index(id)));
            const [first = -1, last = -1] = selected_messages().map((id) => block_index(id));
            for (let index = first; index <= last; index += 1) {
                kept.add(index);
            }
            kept.delete(-1);
            return [...kept];
        },
        {equals: array_compare},
    );
    let block_count = 0;
    let at_bottom = true;
    // The same, for the button, which follows it.
    const [rests_at_bottom, set_rests_at_bottom] = createSignal(true);
    function set_at_bottom(value: boolean): void {
        at_bottom = value;
        set_rests_at_bottom(value);
    }
    // True while the feed moves to a message and holds it in its place,
    // such as the one a link names.
    let positioning = false;
    // Where the feed was scrolled to before what was added below, which
    // keep_at_bottom has yet to handle.
    let rest_offset = 0;
    let last_offset = 0;
    let end_settles_until = 0;
    // Waits to show the selected message after the feed changed size.
    let resize_frame: number | undefined;
    let scrolled_to_start = false;
    let auto_loaded_before: number | undefined;

    const can_load_older = createMemo(() => {
        const narrow = narrow_messages();
        return narrow !== undefined && !narrow.found_oldest && !narrow.loading && !loading_older();
    });
    const can_load_newer = createMemo(() => {
        const narrow = narrow_messages();
        return narrow !== undefined && !narrow.found_newest && !narrow.loading;
    });

    // Only a feed that reaches the newest message follows new ones.
    // Below an older message, the bottom loads newer ones instead.
    const is_newest_loaded = (): boolean => narrow_messages()?.found_newest === true;
    const is_oldest_loaded = createMemo(() => narrow_messages()?.found_oldest === true);

    // A "date" term opens the view at the day's first message.
    const anchor_date = createMemo(() => narrow_anchor_date(props.narrow, state));

    // A link to a message, or the first unread one, opens the view at
    // it, selected, as in the web app. If the message is not in the
    // view, the next one is selected, or the last.
    const anchor_target = createMemo((): number | undefined => {
        const anchor = open_at_id;
        const ids = message_ids();
        const narrow = narrow_messages();
        const date = anchor_date();
        if (anchor === undefined && date !== undefined) {
            return narrow?.loading === false && ids.length > 0
                ? (loaded_date_anchor_message_id(props.narrow, date, state) ?? ids.at(-1))
                : undefined;
        }
        // Ids from before the narrow loaded around the anchor may not
        // reach it.
        if (
            anchor === undefined ||
            narrow === undefined ||
            (narrow.loading && !ids.includes(anchor)) ||
            ids.length === 0 ||
            (!narrow.found_oldest && anchor < ids[0]!) ||
            (!narrow.found_newest && anchor > ids.at(-1)!)
        ) {
            return undefined;
        }
        return ids.find((id) => id >= anchor) ?? ids.at(-1);
    });

    // Loads wait until the feed is at a linked message: messages
    // added above it would move it.
    async function load_older_near_top(can_load: boolean): Promise<void> {
        if (
            !can_load ||
            positioning ||
            list === undefined ||
            list.scrollOffset > LOAD_OLDER_THRESHOLD_PX
        ) {
            return;
        }
        set_at_top(list.scrollOffset <= 0);
        set_loading_older(true);
        try {
            // Effects call this too. The request takes the state as it
            // is when it starts.
            await untrack(async () => actions.load_older(props.narrow));
        } catch {
            // Scrolling to the top again retries.
        } finally {
            set_loading_older(false);
        }
    }

    const selection = feed_selection(state);
    const compose_fade = create_compose_fade(state);
    async function mark_as_read(message_ids: readonly number[]): Promise<void> {
        try {
            await actions.mark_as_read([...message_ids]);
        } catch {
            // The messages are unread again, and reading them again
            // retries.
        }
    }
    function can_be_read(message_id: number): boolean {
        return (
            state.unread_message_ids[message_id] === true &&
            state.messages[message_id]?.is_local_echo === false
        );
    }
    const selection_owner = selection.take((message_id) => {
        if (can_be_read(message_id) && current_not_marking_reason() === undefined) {
            void mark_as_read([message_id]);
        }
    });
    // The narrow once, since MessageFeed opens a new feed for another
    // narrow, and the actions only need its key and its operands.
    const message_actions = create_message_actions({
        narrow: untrack(() => props.narrow),
        state,
        actions,
        selection,
        revealed_messages,
    });
    onSettled(() => {
        props.dialogs.show(message_actions);
    });
    use_message_hotkeys(message_actions, message_ids, state, actions);
    use_user_card_hotkeys(message_actions, state);
    use_message_touch(() => root, message_actions);
    use_message_right_click(() => root, state, message_actions);

    // A conversation opened at a message marks nothing as read until
    // the user has seen its first unread message, so that the unread
    // messages above the linked one stay unread, as the web app's
    // maybe_resume_reading_for_near_view.
    // Once, as a new anchor opens a new feed.
    const at_message = untrack(() => props.anchor_message_id !== undefined);
    const [near_gate_pending, set_near_gate_pending] = createSignal(
        at_message && untrack(() => is_conversation_view(props.narrow)),
    );
    // The server's unread data can miss the oldest unread messages,
    // which the messages themselves, once all loaded, make up for.
    const knows_first_unread = (): boolean => !state.old_unreads_missing || is_oldest_loaded();
    // With nothing left to read, messages that arrive are read as in
    // any other view.
    createEffect(
        () =>
            near_gate_pending() &&
            narrow_messages() !== undefined &&
            knows_first_unread() &&
            first_unread_message_id(state, props.narrow) === undefined,
        (is_all_read) => {
            if (is_all_read) {
                set_near_gate_pending(false);
            }
        },
    );
    function check_near_gate(is_seen: (message_id: number) => boolean): void {
        if (!near_gate_pending() || !knows_first_unread()) {
            return;
        }
        const first_unread = first_unread_message_id(state, props.narrow);
        if (first_unread !== undefined && is_seen(first_unread)) {
            set_near_gate_pending(false);
            // The signal reads the new value after a flush.
            flush();
        }
    }
    const older_unreads = create_older_unreads({
        narrow: () => props.narrow,
        opened_at_id: open_at_id,
        at_message,
        is_on_screen(message_id) {
            const row = root?.querySelector(
                `:scope [data-message-id="${CSS.escape(String(message_id))}"]`,
            );
            return (
                root !== undefined &&
                row !== null &&
                row !== undefined &&
                row.getBoundingClientRect().top >= root.getBoundingClientRect().top
            );
        },
    });
    // After the user marks messages as unread, the feed leaves them
    // unread until the user leaves it or marks the view as read.
    const current_not_marking_reason = (): NotMarkingReason | undefined =>
        not_marking_reason({
            narrow: props.narrow,
            at_message,
            policy: state.user_settings.web_mark_read_on_scroll_policy,
            reading_prevented:
                message_actions.reading_prevented() ||
                near_gate_pending() ||
                older_unreads.first_unread_id() !== undefined,
        });
    const not_marking = createMemo(current_not_marking_reason);
    const [banner_wanted, set_banner_wanted] = createSignal(false);
    const [banner_dismissed, set_banner_dismissed] = createSignal(false);
    const has_unread_messages = createMemo(() =>
        message_ids().some((message_id) => state.unread_message_ids[message_id] === true),
    );
    const banner_reason = createMemo(() => {
        const reason = not_marking();
        return banner_wanted() && !banner_dismissed() && has_unread_messages() ? reason : undefined;
    });

    const read_tracker = create_read_tracker({
        is_unread: can_be_read,
        async mark_as_read(message_ids) {
            await actions.mark_as_read(message_ids);
        },
        note_visible(visible) {
            const older_unread_id = older_unreads.first_unread_id();
            if (older_unread_id !== undefined && visible.has(older_unread_id)) {
                older_unreads.clear();
                flush();
            }
            // Once the feed is at or above the first unread message,
            // no unread message is left above it.
            const first_visible_id = Math.min(...visible);
            check_near_gate((message_id) => message_id >= first_visible_id);
        },
        can_mark_messages_read: () => current_not_marking_reason() === undefined,
        is_end_visible(message_id) {
            const row = root?.querySelector(
                `:scope .message-row[data-message-id="${CSS.escape(String(message_id))}"]`,
            );
            const feed = row?.closest(".message-feed-list");
            return (
                row !== null &&
                row !== undefined &&
                feed !== null &&
                feed !== undefined &&
                Math.floor(row.getBoundingClientRect().bottom) <=
                    feed.getBoundingClientRect().bottom
            );
        },
        on_unread_not_marked() {
            set_banner_wanted(true);
        },
        newest_loaded_ids: () => (is_newest_loaded() ? message_ids() : undefined),
    });
    onCleanup(() => {
        read_tracker.dispose();
    });
    // As the web app's process_newly_unread_messages.
    createEffect(
        () => message_actions.reading_prevented() && has_unread_messages(),
        (stay_unread) => {
            if (stay_unread) {
                set_banner_wanted(true);
            }
        },
    );
    // The newest messages can be on screen before the feed knows that
    // no newer ones follow.
    createEffect(is_newest_loaded, (is_loaded) => {
        if (is_loaded) {
            read_tracker.refresh();
        }
    });
    // Such as after the user changed the setting elsewhere.
    createEffect(not_marking, (reason) => {
        if (reason === undefined) {
            read_tracker.refresh();
        }
    });

    // The keyboard's focus stays in the strip as its button changes.
    let strip_had_focus = false;
    function note_strip_focus(): void {
        strip_had_focus = strip_area?.querySelector(":focus-visible") instanceof HTMLElement;
    }
    const view_reading = create_view_reading({
        state,
        actions,
        narrow: untrack(() => props.narrow),
        on_mark() {
            note_strip_focus();
            set_banner_wanted(false);
            set_near_gate_pending(false);
            older_unreads.clear();
            message_actions.resume_reading();
        },
        on_undo(message_ids) {
            note_strip_focus();
            restore_new_messages(message_ids);
            message_actions.prevent_reading();
            // At once, for the focus to go to.
            set_banner_wanted(true);
        },
        on_mark_failed(error) {
            note_strip_focus();
            set_banner_wanted(true);
            message_actions.show_notice(
                error_text(error, $t({defaultMessage: "Could not mark the messages as read."})),
                "failed",
            );
        },
        on_undo_failed(error) {
            message_actions.show_notice(
                error_text(error, $t({defaultMessage: "Could not mark the messages as unread."})),
                "failed",
            );
        },
    });
    createEffect(view_reading.marked, () => {
        if (strip_had_focus) {
            strip_had_focus = false;
            strip_area?.querySelector("button")?.focus();
        }
    });
    const announce_selection = create_selection_announcer(state, selection.current_id);
    // While keys move the selection or the focus, the selected message
    // shows the controls, and not the one under the pointer.
    const [selects_with_keys, set_selects_with_keys] = createSignal(false);
    const toolbar_emojis = create_toolbar_emojis(state, selects_with_keys);
    let pointer = {x: 0, y: 0};
    // Scrolling under a pointer that rests may send this event too.
    function note_pointer_move({clientX: x, clientY: y}: PointerEvent): void {
        if (x !== pointer.x || y !== pointer.y) {
            pointer = {x, y};
            set_selects_with_keys(false);
        }
    }
    // A message with the focus is the selected one.
    function note_focus(event: FocusEvent): void {
        if (
            is_keyboard_used() &&
            event.target instanceof Element &&
            event.target.closest(".message-row") !== null
        ) {
            set_selects_with_keys(true);
        }
    }
    const navigation = create_feed_navigation({
        selection,
        message_ids,
        block_index(message_id) {
            const index = blocks().findIndex((block) =>
                block.sender_runs.some((run) => run.message_ids.includes(message_id)),
            );
            return index === -1 ? undefined : index;
        },
        announce_selection() {
            set_selects_with_keys(true);
            announce_selection();
        },
        root: () => root,
        list: () => list,
        stop_positioning: note_user_move,
        process_visible() {
            read_tracker.refresh();
        },
        is_place_settling: () =>
            positioning ||
            bottom_frame !== undefined ||
            resize_frame !== undefined ||
            has_unmeasured_size() ||
            performance.now() < end_settles_until,
        has_end: (direction) =>
            direction === 1 ? is_newest_loaded() : narrow_messages()?.found_oldest === true,
        async load_end(direction) {
            await actions.load_narrow_edge(props.narrow, direction === 1 ? "newest" : "oldest");
        },
        scroll_to_end(direction) {
            if (direction === 1) {
                set_at_bottom(true);
                scroll_to_bottom();
            } else {
                set_at_bottom(false);
                list.scrollToIndex(0, {align: "start"});
            }
        },
        async mark_as_read(message_ids, left_message_id) {
            const unread_ids = message_ids.filter((message_id) => can_be_read(message_id));
            // Moving past the first unread message reads it, as
            // seeing it does.
            if (left_message_id !== undefined) {
                check_near_gate((message_id) => message_id === left_message_id);
            }
            // The same policy as scrolling: the user's
            // web_mark_read_on_scroll_policy, and the view's own.
            if (unread_ids.length === 0) {
                return;
            }
            if (current_not_marking_reason() !== undefined) {
                set_banner_wanted(true);
                return;
            }
            await mark_as_read(unread_ids);
        },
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
    // The server tells of a move before the state shows it, while the
    // selection is still where the user left it.
    onCleanup(
        on_messages_moved((move) => {
            const next = view_after_move(props.narrow, state, selection.current_id(), move);
            if (next === undefined) {
                return;
            }
            const selected_id = selection.current_id();
            if (selected_id !== undefined && narrow_key(next.narrow) !== narrow_key(props.narrow)) {
                props.dialogs.keep_open_for_next_feed();
                message_edits(state).keep_focus();
                open_next_feed_at(next.narrow, {
                    message_id: selected_id,
                    offset: message_offset(selected_id),
                });
            }
            const hash = narrow_to_hash(next.narrow, make_narrow_url_context(state));
            follow_shown_view(hash, {replace: next.replace});
        }),
    );
    // As in Zulip, clicking a message replies to it, or from a view
    // that may lack parts of its conversation, such as a search, goes
    // to it there. A tap only selects it.
    use_message_click(
        () => root,
        (message_id, {with_mouse}) => {
            if (!message_ids().includes(message_id)) {
                return false;
            }
            navigation.select(message_id, {scroll: false});
            const message = state.messages[message_id];
            if (
                !with_mouse ||
                message === undefined ||
                message_actions.edit_mode(message_id) !== undefined
            ) {
                return false;
            }
            if (contains_no_partial_conversations(props.narrow)) {
                // Spectators only read, so a click is not a reply.
                if (state.is_spectator) {
                    return false;
                }
                message_actions.reply(message_id);
                return true;
            }
            if (!message.is_local_echo) {
                open_message(state, message);
            }
            return false;
        },
    );

    async function load_newer_near_bottom(can_load: boolean): Promise<void> {
        if (
            !can_load ||
            positioning ||
            list === undefined ||
            list.scrollSize - list.viewportSize - list.scrollOffset > LOAD_OLDER_THRESHOLD_PX
        ) {
            return;
        }
        try {
            await actions.load_newer(props.narrow);
        } catch {
            // Scrolling to the bottom again retries.
        }
    }

    let scroll_button_element: HTMLButtonElement | undefined;
    const scroll_button = create_scroll_to_bottom_button({
        is_hovered: () => scroll_button_element?.matches(":hover") === true,
    });
    // As in the web app, a conversation read to its end offers the next
    // one with unread messages. An arrow that the last feed showed
    // stays while this one loads, so that it does not flicker.
    const may_offer_next_conversation = createMemo(
        (previous: boolean = untrack(feed_end(state).offers_next_conversation)) => {
            const loaded = narrow_messages();
            if (loaded?.found_newest === true) {
                return message_ids().length > 0;
            }
            return previous && loaded?.failed !== true && loaded?.loading !== false;
        },
    );
    const next_conversation_mode = createMemo((): ScrollToBottomButtonMode | undefined => {
        if (!may_offer_next_conversation()) {
            return undefined;
        }
        const {narrow} = props;
        if (narrow.kind === "channel" || narrow.kind === "topic") {
            return has_next_unread_topic(state, narrow) ? "next_unread_topic" : undefined;
        }
        if (narrow.kind === "dm" || is_dm_feed(narrow)) {
            return next_unread_direct_message(state, narrow) === undefined
                ? undefined
                : "next_unread_direct_message";
        }
        return undefined;
    });
    const scroll_button_mode = (): ScrollToBottomButtonMode | undefined => {
        if (state_view() === "messages" && scroll_button.shown()) {
            return "scroll_to_bottom";
        }
        return rests_at_bottom() ? next_conversation_mode() : undefined;
    };
    let offers_next_conversation = false;
    createEffect(
        () => rests_at_bottom() && next_conversation_mode() !== undefined,
        (offers) => {
            offers_next_conversation = offers;
        },
    );
    // Whether by scrolling or with the keyboard.
    let user_move_until = 0;
    function note_user_move(): void {
        user_move_until = performance.now() + USER_SCROLL_WINDOW_MS;
        end_settles_until = 0;
        follows_new_messages = false;
        leaves_new_messages_below = false;
        stop_positioning();
    }
    let user_scroll_until = 0;
    // The user's own scrolling also ends the move to a linked
    // message, which would undo it.
    function note_user_input(): void {
        set_selects_with_keys(false);
        user_scroll_until = performance.now() + USER_SCROLL_WINDOW_MS;
        user_resized = undefined;
        note_user_move();
    }
    // As in the web app, keyboard users scroll with keys, so any key
    // but a modifier combination hides the button.
    function on_keydown(event: KeyboardEvent): void {
        if (!event.shiftKey && !event.ctrlKey && !event.metaKey) {
            scroll_button.hide();
        }
    }
    const user_input_events = ["wheel", "touchmove", "pointerdown"] as const;
    onSettled(() => {
        const feed = root;
        const unregister_end = feed_end(state).register({
            is_above_end: () => !rests_at_bottom() || !is_newest_loaded(),
            scroll_to_end: navigation.to_bottom,
            offers_next_conversation: () => offers_next_conversation,
        });
        document.addEventListener("keydown", on_keydown);
        for (const type of user_input_events) {
            feed?.addEventListener(type, note_user_input, {passive: true});
        }
        return () => {
            unregister_end();
            document.removeEventListener("keydown", on_keydown);
            for (const type of user_input_events) {
                feed?.removeEventListener(type, note_user_input);
            }
            scroll_button.dispose();
        };
    });

    // The continued block whose conversation's header is stuck to the
    // top of the feed. A header scrolls away with the end of its own
    // block, so the next block's header takes its place one header's
    // height before that.
    const [stuck_key, set_stuck_key] = createSignal<number | undefined>(undefined);
    function update_stuck_header(): void {
        const top = list.scrollOffset;
        const items = blocks();
        const header_height = untrack(() => recipient_header_height_px(state, props.narrow));
        const next = items[list.findItemIndex(top + header_height)];
        const block = next?.continued === true ? next : items[list.findItemIndex(top)];
        set_stuck_key(block?.continued === true ? block.key : undefined);
    }

    // Whether the feed changed size with the window, which the list does
    // not know yet, nor so where it ends.
    function has_unmeasured_size(): boolean {
        const viewport = root?.querySelector(".message-feed-list");
        return (
            list !== undefined &&
            viewport !== null &&
            viewport !== undefined &&
            Math.abs(viewport.clientHeight - list.viewportSize) > 1
        );
    }

    // The list also calls this while an effect scrolls it, so it runs
    // untracked.
    function on_scroll(offset: number): void {
        if (list === undefined) {
            return;
        }
        update_stuck_header();
        set_at_top(offset <= 0);
        if (bottom_frame === undefined) {
            rest_offset = offset;
        }
        // While the feed moves to a linked message, the list is still
        // measuring its blocks, and can seem to be at the bottom.
        if (!positioning) {
            navigation.on_scroll();
            if (performance.now() < user_move_until) {
                read_tracker.refresh();
            } else {
                read_tracker.check();
            }
            place_keeper.place_changed();
            // The list itself moves while it measures what was added
            // at the end, until keep_at_bottom scrolls there.
            if (bottom_frame === undefined || performance.now() < user_move_until) {
                const is_at_end =
                    offset >= list.scrollSize - list.viewportSize - AT_BOTTOM_TOLERANCE_PX;
                if (!is_at_end) {
                    if (
                        at_bottom &&
                        performance.now() >= end_settles_until &&
                        !has_unmeasured_size()
                    ) {
                        set_at_bottom(false);
                    }
                } else if (offset > last_offset || performance.now() >= user_move_until) {
                    // Not after the user moved up, when the list only
                    // seems to end here, as it got shorter while it
                    // measured what is drawn now. It then goes back to
                    // where the user moved.
                    set_at_bottom(true);
                }
            }
            const above_bottom = !at_bottom || !is_newest_loaded();
            if (performance.now() < user_scroll_until) {
                scroll_button.note_user_scroll(above_bottom);
            } else {
                scroll_button.update(above_bottom);
            }
        }
        last_offset = offset;
        void load_older_near_top(can_load_older());
        void load_newer_near_bottom(can_load_newer());
    }

    // Scrolls to the end of the typing line, the list's last item.
    // Effects call it and scroll_to_message, which read the list as
    // it is now, untracked, as no computation depends on them.
    function scroll_to_bottom(): void {
        if (list !== undefined) {
            end_settles_until = performance.now() + END_SETTLES_MS;
            list.scrollToIndex(untrack(list_items).length - 1, {align: "end"});
        }
    }

    // Whether the feed is at its end, or will be once it has scrolled
    // this much further.
    function is_scrolled_to_bottom(distance = 0): boolean {
        const viewport = root?.querySelector(".message-feed-list");
        return (
            viewport !== null &&
            viewport !== undefined &&
            viewport.scrollHeight - viewport.clientHeight - viewport.scrollTop - distance <
                AT_BOTTOM_TOLERANCE_PX
        );
    }

    // How far a message's row is below the middle of the feed, or below
    // the offset from its top. Undefined while the list doesn't draw it.
    function distance_from_place(
        message_id: number,
        offset: number | undefined,
    ): {row_top: number; delta: number; viewport: Element} | undefined {
        const row = document.querySelector<HTMLElement>(
            `.message-feed-list [data-message-id="${CSS.escape(String(message_id))}"]`,
        );
        const viewport = row?.closest(".message-feed-list");
        if (row === null || viewport === null || viewport === undefined) {
            return undefined;
        }
        const row_top = row.getBoundingClientRect().top - viewport.getBoundingClientRect().top;
        // A row taller than the view shows its start.
        const place = offset ?? Math.max(0, (viewport.clientHeight - row.offsetHeight) / 2);
        return {row_top, delta: row_top - place, viewport};
    }

    // Scrolling to the block draws it. The row is then centered, and
    // kept there while the list measures the blocks around it, which
    // can move it, until it stays still for some frames. With an
    // offset, it goes that far below the top of the feed instead. A
    // message on screen needs no scroll to its block first.
    let center_frame: number | undefined;
    let center_target: {message_id: number; offset: number | undefined} | undefined;
    function scroll_to_message(
        message_id: number,
        offset: number | undefined,
        is_on_screen = false,
    ): void {
        // Messages that arrive above it meanwhile move its block.
        const scroll_to_block = (): void => {
            list.scrollToIndex(
                untrack(() => block_index(message_id)),
                {align: "start"},
            );
        };
        if (list === undefined || untrack(() => block_index(message_id)) === -1) {
            return;
        }
        if (center_frame !== undefined) {
            cancelAnimationFrame(center_frame);
        }
        positioning = true;
        center_target = {message_id, offset};
        if (!is_on_screen) {
            scroll_to_block();
        }
        let frames_left = 60;
        let still_frames = 0;
        let previous_row_top: number | undefined;
        // The last scroll event comes in the next frame.
        const finish = (): void => {
            center_frame = requestAnimationFrame(() => {
                center_frame = undefined;
                finish_positioning();
            });
        };
        const center = (): void => {
            center_frame = undefined;
            // The list goes away while the feed loads another part.
            if (list === undefined) {
                positioning = false;
                return;
            }
            const distance = distance_from_place(message_id, offset);
            if (distance === undefined) {
                still_frames = 0;
                scroll_to_block();
            } else {
                const {row_top, delta, viewport} = distance;
                // Near an end of the feed, the row stops short of its
                // place. Trying again would let the list undo the
                // user's scrolling: it repeats a scroll when it
                // measures more blocks soon after. Away from the ends,
                // a row that is back where it was needs it again, as
                // the list measured a block late.
                const room =
                    delta < 0
                        ? viewport.scrollTop
                        : viewport.scrollHeight - viewport.clientHeight - viewport.scrollTop;
                if (Math.abs(delta) < 2 || (row_top === previous_row_top && room < 2)) {
                    still_frames += 1;
                } else {
                    still_frames = 0;
                    list.scrollBy(delta);
                }
                previous_row_top = row_top;
            }
            frames_left -= 1;
            if (frames_left > 0 && still_frames < 10) {
                center_frame = requestAnimationFrame(center);
            } else {
                finish();
            }
        };
        center_frame = requestAnimationFrame(center);
    }
    onCleanup(() => {
        if (center_frame !== undefined) {
            cancelAnimationFrame(center_frame);
            center_frame = undefined;
        }
    });

    // At the bottom, the feed stays there instead.
    onSettled(() =>
        register_feed_place(() => {
            // While a message still moves to its place, such as when the
            // sidebar is shown and hidden in quick succession, it goes
            // on to the same place.
            if (center_frame !== undefined && center_target !== undefined) {
                const {message_id, offset} = center_target;
                return () => {
                    scroll_to_message(message_id, offset, true);
                };
            }
            const message_id = selection.current_id();
            const offset = message_id === undefined ? undefined : message_offset(message_id);
            if (at_bottom || positioning || message_id === undefined || offset === undefined) {
                return undefined;
            }
            return () => {
                scroll_to_message(message_id, offset, true);
            };
        }),
    );

    // Once the feed has its oldest message, the notices above that take
    // room, which would move the messages on screen.
    createEffect(
        () => {
            if (!is_oldest_loaded()) {
                return undefined;
            }
            // A message that still moves to its place, such as in a feed
            // that just opened, is not yet in it, and goes on to there.
            if (center_frame !== undefined) {
                return undefined;
            }
            return untrack(() => {
                const message_id = selection.current_id();
                const offset = message_id === undefined ? undefined : message_offset(message_id);
                return message_id === undefined || offset === undefined
                    ? undefined
                    : {message_id, offset};
            });
        },
        (place) => {
            const notices = root?.querySelector(".message-feed-start-notices");
            if (place === undefined || notices === null || notices === undefined) {
                return undefined;
            }
            // The list has usually measured them by then, before they show.
            const observer = new ResizeObserver(() => {
                observer.disconnect();
                const distance = distance_from_place(place.message_id, place.offset);
                if (!at_bottom && distance !== undefined) {
                    list.scrollBy(distance.delta);
                    scroll_to_message(place.message_id, place.offset, true);
                }
            });
            observer.observe(notices);
            return () => {
                observer.disconnect();
            };
        },
    );

    // As the web app's resize_handler, a feed that changed size with the
    // window shows the selected message again if it left the view, but
    // not for the keyboard of a touch screen, which leaves the width.
    // The list measures its blocks before the next frame.
    onSettled(() => {
        if (root === undefined) {
            return undefined;
        }
        let width: number | undefined;
        const show_selected = (): void => {
            resize_frame = undefined;
            const message_id = selection.current_id();
            if (message_id === undefined || positioning || list === undefined) {
                return;
            }
            const row = root?.querySelector<HTMLElement>(
                `[data-message-id="${CSS.escape(String(message_id))}"]`,
            );
            // A feed at the bottom may still have to scroll there again.
            const left_to_scroll = at_bottom
                ? list.scrollSize - list.viewportSize - list.scrollOffset
                : 0;
            const offset = message_offset(message_id);
            const top = offset === undefined ? undefined : offset - left_to_scroll;
            // Not too close to an edge either, where the next scroll
            // would select another message.
            const header_height = recipient_header_height_px(state, props.narrow);
            const margin = (list.viewportSize - header_height) / 10;
            const is_in_view =
                top !== undefined &&
                top + (row?.offsetHeight ?? 0) >= header_height + margin &&
                top <= list.viewportSize - (at_bottom ? 1 : margin);
            if (!is_in_view) {
                set_at_bottom(false);
                scroll_to_message(message_id, undefined);
            }
        };
        const observer = new ResizeObserver(([entry]) => {
            const new_width = entry?.contentRect.width;
            if (width !== undefined && (new_width !== width || !is_touch_screen())) {
                resize_frame ??= requestAnimationFrame(show_selected);
            }
            width = new_width;
        });
        observer.observe(root);
        return () => {
            observer.disconnect();
            if (resize_frame !== undefined) {
                cancelAnimationFrame(resize_frame);
            }
        };
    });

    // The strip above the messages takes its room from the feed's top.
    // The feed scrolls by as much, so that the messages stay in their
    // place on the screen, but never hides the selected one under it.
    onSettled(() => {
        if (strip_area === undefined) {
            return undefined;
        }
        let height = strip_area.offsetHeight;
        const observer = new ResizeObserver(() => {
            const change = (strip_area?.offsetHeight ?? 0) - height;
            height += change;
            if (change === 0 || positioning || list === undefined) {
                return;
            }
            const message_id = selection.current_id();
            const offset = message_id === undefined ? undefined : message_offset(message_id);
            const room =
                offset === undefined
                    ? change
                    : Math.max(0, offset - recipient_header_height_px(state, props.narrow));
            if (at_bottom && change <= room) {
                scroll_to_bottom();
            } else {
                list.scrollBy(Math.min(change, room));
            }
        });
        observer.observe(strip_area);
        return () => {
            observer.disconnect();
        };
    });

    const reveal = create_feed_reveal(() => root?.querySelector<HTMLElement>(".message-feed-list"));

    const place_keeper = create_place_keeper({
        state,
        narrow: untrack(() => props.narrow),
        current_place() {
            const selected_id = selection.current_id();
            const message_id =
                selected_id === undefined
                    ? undefined
                    : id_that_keeps_place(untrack(message_ids), selected_id);
            return positioning || !scrolled_to_start || message_id === undefined
                ? undefined
                : {message_id, offset: message_offset(message_id)};
        },
    });
    createEffect(
        () => selection.selected_id(),
        () => {
            place_keeper.place_changed();
        },
    );

    // The feed then knows whether it is at the bottom, and loads what
    // the scroll events it ignored would have loaded.
    function finish_positioning(): void {
        positioning = false;
        // The list goes away with the last message.
        if (list === undefined) {
            return;
        }
        place_keeper.place_changed();
        set_at_bottom(
            list.scrollOffset >= list.scrollSize - list.viewportSize - AT_BOTTOM_TOLERANCE_PX,
        );
        void load_older_near_top(can_load_older());
        void load_newer_near_bottom(can_load_newer());
    }

    // The tag above the new messages moves once the user has read them
    // and more come below the screen. What they read stays in place.
    const first_new_id = createMemo(() => new_messages().first_id);
    createEffect(
        () => {
            const has_tag = first_new_id() !== undefined;
            return untrack(() => {
                const message_id = selection.current_id();
                const offset = message_id === undefined ? undefined : message_offset(message_id);
                return {message_id, offset, has_tag};
            });
        },
        ({message_id, offset, has_tag}, previous) => {
            // Where it comes or goes, that is with other messages, which
            // the list itself keeps in place.
            if (
                previous?.has_tag === true &&
                has_tag &&
                message_id !== undefined &&
                offset !== undefined &&
                scrolled_to_start &&
                !positioning &&
                !at_bottom
            ) {
                scroll_to_message(message_id, offset, true);
            }
        },
    );

    // The box takes its place from the feed, once it is laid out.
    createEffect(
        () => compose_controller(state).snapshot().open,
        (is_open, was_open) => {
            if (!is_open || was_open !== false) {
                return undefined;
            }
            const frame = requestAnimationFrame(() => {
                if (!positioning) {
                    navigation.uncover_selected();
                }
            });
            return () => {
                cancelAnimationFrame(frame);
            };
        },
    );

    // The user's own moves, such as with the keyboard, end the move
    // to the message, which would undo them.
    function stop_positioning(): void {
        if (center_frame !== undefined) {
            cancelAnimationFrame(center_frame);
            center_frame = undefined;
            finish_positioning();
        }
    }

    // A narrow opens at its newest message, or at the message a link
    // names, and follows new messages while the feed is scrolled to
    // the bottom.
    createEffect(
        () => ({
            count: block_keys().length,
            first: message_ids()[0],
            last: message_ids().at(-1),
            can_load: can_load_older(),
            oldest_loaded: is_oldest_loaded(),
            target: anchor_target(),
            date: anchor_date(),
        }),
        ({count, first, last, can_load, oldest_loaded, target, date}, previous) => {
            block_count = count;
            if (count === 0) {
                scrolled_to_start = false;
                return;
            }
            last_list = list;
            if (!scrolled_to_start) {
                if (open_at_id === undefined && date === undefined) {
                    scrolled_to_start = true;
                    set_at_bottom(true);
                    scroll_to_bottom();
                    reveal.show_once_placed(() => has_kept_heights && is_scrolled_to_bottom());
                } else if (target === undefined) {
                    // Wait for the messages around the anchor.
                    return;
                } else {
                    scrolled_to_start = true;
                    set_at_bottom(false);
                    selection.set_selected_id(target);
                    const offset =
                        target === opening_place?.message_id ? opening_place.offset : undefined;
                    scroll_to_message(target, offset);
                    reveal.show_once_placed(() => {
                        const distance = has_kept_heights
                            ? distance_from_place(target, offset)
                            : undefined;
                        return distance !== undefined && Math.abs(distance.delta) < 2;
                    });
                }
            } else if (at_bottom && untrack(is_newest_loaded) && last !== previous?.last) {
                // The list may still repeat a scroll to the end while it
                // measures blocks, such as after a reaction, and would
                // go on to the new messages.
                list.cancelScroll();
                if (previous?.last !== undefined && previous.last === untrack(caught_up_from_id)) {
                    // As in the web app, the user goes on from where
                    // they were, rather than past what they missed.
                    set_at_bottom(false);
                } else if (untrack(() => sent_by_user_after(previous?.last))) {
                    // As in the web app, the user sees what they sent.
                    follows_new_messages = false;
                    scroll_to_bottom();
                } else {
                    follows_new_messages = true;
                    leaves_new_messages_below = is_user_occupied();
                    keep_at_bottom();
                }
            } else if (at_bottom && first !== previous?.first) {
                // Older messages came. The list repeats its last scroll
                // while it still measures blocks, to an index that
                // would now be of a block in the middle of the feed.
                scroll_to_bottom();
            }
            // A feed shorter than its viewport cannot be scrolled up
            // to load more. Try once for each oldest message, so a load
            // that brings nothing does not repeat forever. Older ones may
            // still come once the oldest was loaded, such as by a move.
            if (oldest_loaded) {
                auto_loaded_before = undefined;
            }
            if (can_load && !positioning && first !== auto_loaded_before) {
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
    // As in the web app, new messages do not move the feed while the
    // user is away or in a menu.
    let leaves_new_messages_below = false;
    // Whether others' messages came since the user last moved in the
    // feed. Until then, the feed just stays at its bottom, such as
    // while the messages it opened with load their images.
    let follows_new_messages = false;
    function is_user_occupied(): boolean {
        return (
            !client_activity(state).is_active ||
            document.querySelector(
                ".popover-menu:popover-open, .app-left-column-open, .app-right-column-open",
            ) !== null
        );
    }
    function sent_by_user_after(message_id: number | undefined): boolean {
        return message_ids().some(
            (id) =>
                (message_id === undefined || id > message_id) &&
                state.messages[id]?.sender_id === state.current_user_id,
        );
    }
    // Scrolls to the end, after new messages only as far as the
    // selected message stays on screen.
    function follow_end(): void {
        if (!follows_new_messages) {
            scroll_to_bottom();
            return;
        }
        // The list has moved down already where what was added is in
        // the block that fills the screen.
        const moved = Math.max(0, list.scrollOffset - rest_offset);
        const below = list.scrollSize - list.viewportSize - list.scrollOffset + moved;
        if (below <= AT_BOTTOM_TOLERANCE_PX) {
            // Such as before the list has measured what was added.
            return;
        }
        const distance = leaves_new_messages_below
            ? 0
            : navigation.distance_to_follow({below, moved});
        if (below - distance > AT_BOTTOM_TOLERANCE_PX) {
            set_at_bottom(false);
        }
        // Not scrollToIndex, which would go on to follow what comes in
        // the next moments, however much that is. Nor scrollBy, which
        // does not hold the place when the list moves down again as it
        // measures messages that came since.
        if (distance !== moved) {
            list.scrollTo(list.scrollOffset + distance - moved);
        }
    }
    // A row the user shows more or less of changes size where the
    // user is reading it. As in the web app, the feed then does not
    // move to the bottom, and once the row has its new size, knows
    // whether it is still at the bottom, and shows the row from its
    // top if part of it is off the screen, such as after "Show less"
    // at the end of a long message. The line of a quote that opens stays
    // in its place instead, for as long as the list may still move it.
    let user_resized:
        {message_id: number; still?: {element: Element; top: number; until: number}} | undefined;
    function keep_at_bottom(): void {
        bottom_frame ??= requestAnimationFrame(() => {
            bottom_frame = undefined;
            if (list !== undefined) {
                update_stuck_header();
            }
            if (user_resized?.still !== undefined && performance.now() > user_resized.still.until) {
                user_resized = undefined;
            }
            if (user_resized !== undefined) {
                const {message_id, still} = user_resized;
                if (still === undefined) {
                    user_resized = undefined;
                }
                if (!positioning) {
                    let moved: number | undefined;
                    if (still === undefined) {
                        moved = navigation.recenter(message_id);
                    } else {
                        const line_moved = still.element.getBoundingClientRect().top - still.top;
                        moved =
                            still.element.isConnected && Math.abs(line_moved) > 1 ? line_moved : 0;
                        if (moved !== 0) {
                            list.scrollBy(moved);
                        }
                    }
                    if (moved === undefined && block_index(message_id) !== -1) {
                        // The browser moved to the end as the message
                        // got shorter, so far from it that the list
                        // doesn't draw it. It takes some frames to get
                        // back, in which the feed may not follow its end.
                        set_at_bottom(false);
                        scroll_to_message(message_id, undefined);
                    } else {
                        // The list only scrolls a moment later.
                        set_at_bottom(is_scrolled_to_bottom(moved));
                    }
                }
            } else if (at_bottom && is_newest_loaded() && block_count > 0) {
                follow_end();
            }
            if (list !== undefined) {
                rest_offset = list.scrollOffset;
            }
        });
    }
    onCleanup(
        message_condense({state, actions}).on_user_change((message_id, still) => {
            if (!message_ids().includes(message_id)) {
                return;
            }
            user_resized = {
                message_id,
                ...(still !== undefined && {
                    still: {
                        element: still,
                        top: still.getBoundingClientRect().top,
                        until: performance.now() + QUOTE_SETTLES_MS,
                    },
                }),
            };
            // A resize from before the change would end the wait
            // before the row has its new size.
            if (bottom_frame !== undefined) {
                cancelAnimationFrame(bottom_frame);
                bottom_frame = undefined;
            }
        }),
    );
    // The blocks are watched, not the list's content element: the
    // list resizes that element while it handles its own resize
    // callbacks for the blocks' items, which would report the same
    // loop error for an observer of the content.
    // The blocks' refs use it before the feed settles.
    // eslint-disable-next-line solid/prefer-onSettled-for-side-effects
    const block_observer = new ResizeObserver(keep_at_bottom);
    function observe_block_size(element: Element): () => void {
        block_observer.observe(element);
        return () => {
            block_observer.unobserve(element);
        };
    }
    // The day of the conversation's first message here.
    function recipient_date(message_id: number): string {
        const block = blocks().find((candidate) =>
            candidate.sender_runs.some((run) => run.message_ids.includes(message_id)),
        );
        const message = block && state.messages[block.header_message_id];
        return block === undefined || message === undefined
            ? ""
            : format_recipient_date(message.timestamp, now(), block.year_changed).text;
    }
    onSettled(() =>
        root === undefined
            ? undefined
            : install_copy_handler(root, copy_context(state, recipient_date)),
    );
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

    // The message whose conversation the title names, with its actions.
    const title_message = createMemo(() => {
        const block = is_conversation_view(props.narrow) ? blocks()[0] : undefined;
        return block && state.messages[block.header_message_id];
    });

    createEffect(
        () => state_view() === "messages",
        (has_list) => {
            const scroller = has_list
                ? root?.querySelector<HTMLElement>(".message-feed-list")
                : undefined;
            if (!scroller) {
                return undefined;
            }
            const stop_tracking = track_empty_space(scroller);
            const stop_passing_on = pass_on_clicks_while_scrolling(scroller);
            return () => {
                stop_tracking();
                stop_passing_on();
            };
        },
    );

    return (
        <MessageActionsContext value={message_actions}>
            <ToolbarEmojisContext value={toolbar_emojis}>
                <FeedMessageIdsContext value={message_ids}>
                    <div
                        ref={(element) => {
                            root = element;
                        }}
                        class={[
                            "message-feed",
                            {
                                "message-feed-cards":
                                    !is_conversation_view(props.narrow) && state_view() !== "empty",
                                // The message of an open menu is the
                                // selected one too.
                                "message-feed-selects-with-keys":
                                    selects_with_keys() ||
                                    message_actions.menu() !== undefined ||
                                    message_actions.reaction_picker() !== undefined,
                                "message-feed-opening": !reveal.is_shown(),
                            },
                        ]}
                        data-narrow-kind={props.narrow.kind}
                        onPointerMove={note_pointer_move}
                        onFocusIn={note_focus}
                    >
                        <SheetTitle>
                            <Show
                                when={title_message()}
                                fallback={<NarrowTitle narrow={props.narrow} />}
                            >
                                {(message) => (
                                    <>
                                        <ConversationName narrow={props.narrow} />
                                        <RecipientHeader
                                            message={message()}
                                            narrow={props.narrow}
                                            topic_edits={topic_edits}
                                            is_title={true}
                                        />
                                    </>
                                )}
                            </Show>
                        </SheetTitle>
                        <div
                            ref={(element) => {
                                strip_area = element;
                            }}
                            class="message-feed-strip-area"
                        >
                            <Switch>
                                {/* Also where nothing is left, as in a list of
                                unread messages. */}
                                <Match when={view_reading.marked()}>
                                    {(marked) => (
                                        <MarkedAsReadBanner
                                            marked={marked()}
                                            on_undo={view_reading.undo}
                                            on_done={view_reading.forget}
                                        />
                                    )}
                                </Match>
                                <Match when={state_view() === "messages" && banner_reason()}>
                                    {(reason) => (
                                        <MarkReadBanner
                                            reason={reason()}
                                            unread_count={unread_count_in_view(state, props.narrow)}
                                            on_mark_as_read={view_reading.mark}
                                            on_dismiss={() => {
                                                note_strip_focus();
                                                set_banner_dismissed(true);
                                                flush();
                                                const messages = root?.querySelector<HTMLElement>(
                                                    ":scope .message-feed-list",
                                                );
                                                if (strip_had_focus && messages) {
                                                    focus_once(messages);
                                                }
                                                strip_had_focus = false;
                                            }}
                                        />
                                    )}
                                </Match>
                            </Switch>
                        </div>
                        <Show when={state_view() === "messages"}>
                            <VList
                                ref={list}
                                class="message-feed-list"
                                // Over the list's own "block", for the CSS
                                // that keeps a short feed at the bottom.
                                style={{display: "flex"}}
                                data={list_items()}
                                itemSize={estimated_block_height()}
                                cache={initial_heights()}
                                shift={prepended()}
                                keepMounted={kept_blocks()}
                                onScroll={(offset) => {
                                    untrack(() => {
                                        on_scroll(offset);
                                    });
                                }}
                                onResize={() => {
                                    keep_at_bottom();
                                    void load_older_near_top(can_load_older());
                                    void load_newer_near_bottom(can_load_newer());
                                }}
                            >
                                {(key) =>
                                    key === BOOKEND_ITEM ? (
                                        <Show when={channel_id()}>
                                            {(id) => (
                                                <TrailingBookend
                                                    narrow={props.narrow}
                                                    channel_id={id()}
                                                    message_ids={message_ids()}
                                                    beside_button={
                                                        next_conversation_mode() !== undefined
                                                    }
                                                    observe_size={observe_block_size}
                                                />
                                            )}
                                        </Show>
                                    ) : key === TYPING_ITEM ? (
                                        <>
                                            <TypingNotifications
                                                narrow={props.narrow}
                                                observe_size={observe_block_size}
                                            />
                                            <ToastRoom observe_size={observe_block_size} />
                                        </>
                                    ) : (
                                        <>
                                            <Show
                                                when={
                                                    is_oldest_loaded() &&
                                                    !loading_older_shown() &&
                                                    key === block_keys()[0]
                                                }
                                            >
                                                <div class="message-feed-start-notices">
                                                    <EndOfResultsNotice narrow={props.narrow} />
                                                    <Show when={narrow_messages()?.history_limited}>
                                                        <HistoryLimitNotice />
                                                    </Show>
                                                </div>
                                            </Show>
                                            <Show when={block_by_key().get(key)}>
                                                {(block) => (
                                                    <BlockView
                                                        block={block()}
                                                        first={key === block_keys()[0]}
                                                        beside_button={
                                                            key === block_keys().at(-1) &&
                                                            next_conversation_mode() !== undefined
                                                        }
                                                        conversation_start={start()}
                                                        stuck={key === stuck_key()}
                                                        topic_edits={topic_edits}
                                                        narrow={props.narrow}
                                                        now={now()}
                                                        selected_id={selection.selected_id()}
                                                        faded={compose_fade.is_faded(
                                                            block().header_message_id,
                                                        )}
                                                        read_tracker={read_tracker}
                                                        revealed_messages={revealed_messages}
                                                        search_matches={
                                                            narrow_messages()?.search_matches
                                                        }
                                                        bar_from_above={is_bar_continued(key)}
                                                        bar_goes_below={is_bar_continued_below(key)}
                                                        new_message_count={new_message_count()}
                                                        observe_size={observe_block_size}
                                                    />
                                                )}
                                            </Show>
                                        </>
                                    )
                                }
                            </VList>
                            <Show when={loading_older_shown()}>
                                <div class="message-feed-loading-older" role="status">
                                    {$t({defaultMessage: "Loading…"})}
                                </div>
                            </Show>
                        </Show>
                        {/* At the list's end, above the banners. */}
                        <div class="scroll-to-bottom-button-place">
                            <ScrollToBottomButtonView
                                mode={scroll_button_mode()}
                                ref={(element) => {
                                    scroll_button_element = element;
                                }}
                                on_click={() => {
                                    switch (scroll_button_mode()) {
                                        case "next_unread_topic":
                                            go_to_next_unread_topic(state, props.narrow, {
                                                only_followed_topics: false,
                                            });
                                            break;
                                        case "next_unread_direct_message":
                                            go_to_next_unread_direct_message(state, props.narrow);
                                            break;
                                        default:
                                            scroll_button.hide();
                                            navigation.to_bottom();
                                    }
                                }}
                            />
                        </div>
                        <Show
                            when={
                                state_view() === "loading" ||
                                (state_view() === "messages" && !reveal.is_shown())
                            }
                        >
                            <MessageFeedLoading />
                        </Show>
                        <Show when={state_view() === "error"}>
                            <ErrorPage
                                icon={UnplugIcon}
                                is_alert
                                title={$t({defaultMessage: "Messages could not be loaded."})}
                            >
                                <CenteredPageButtons>
                                    <Button
                                        variant="secondary"
                                        class="message-feed-retry"
                                        onClick={() => {
                                            void load();
                                        }}
                                    >
                                        {$t({defaultMessage: "Retry"})}
                                    </Button>
                                </CenteredPageButtons>
                            </ErrorPage>
                        </Show>
                        <Show when={state_view() === "empty"}>
                            <Show
                                when={narrow_messages()?.history_limited}
                                fallback={<EmptyNarrowNotice narrow={props.narrow} />}
                            >
                                <HistoryLimitNotice />
                            </Show>
                        </Show>
                        <Show when={older_unreads.first_unread_id()}>
                            {(message_id) => (
                                <OlderUnreadsBanner
                                    on_jump={() => {
                                        open_narrow_near(state, props.narrow, message_id());
                                    }}
                                />
                            )}
                        </Show>
                        <Show when={state_view() !== "messages"}>
                            <TypingNotifications narrow={props.narrow} />
                        </Show>
                        <MessagePopovers message_actions={message_actions} root={() => root} />
                        <EditLastMessageHotkey
                            state={state}
                            message_actions={message_actions}
                            message_ids={message_ids}
                            marks_as_read={() => current_not_marking_reason() === undefined}
                            select_and_scroll={(message_id) => {
                                navigation.select(message_id, {scroll: true});
                            }}
                        />
                    </div>
                </FeedMessageIdsContext>
            </ToolbarEmojisContext>
        </MessageActionsContext>
    );
}

// A feed opens where the user left it or came from, or else at the
// message a link names. The feed opens once; a new anchor opens a new
// feed.
function OpenedFeed(props: {
    narrow: Narrow;
    anchor_message_id: number | undefined;
    dialogs: FeedDialogsHost;
}): JSX.Element {
    const {state} = use_app();
    const opening_place = untrack(() =>
        take_opening_place(state, props.narrow, props.anchor_message_id),
    );
    return (
        <NarrowFeed
            narrow={props.narrow}
            anchor_message_id={props.anchor_message_id}
            opening_place={opening_place}
            dialogs={props.dialogs}
        />
    );
}

// The messages of a narrow, oldest first, in a virtualized list of
// recipient blocks.
// Moves the newest messages up while a toast would cover them.
function ToastRoom(props: {observe_size: (element: Element) => () => void}): JSX.Element {
    let room: HTMLDivElement | undefined;
    onSettled(() => (room === undefined ? undefined : props.observe_size(room)));
    return (
        <div
            ref={(element) => {
                room = element;
            }}
            class="message-feed-toast-room"
        />
    );
}

export function MessageFeed(props: {
    narrow: Narrow;
    // The message to open the feed at, as a link to it names.
    anchor_message_id?: number | undefined;
}): JSX.Element {
    const [times_reopened, set_times_reopened] = createSignal(0);
    const dialogs = create_feed_dialogs_host();
    // As the web app's hashchange.ts: a link to the message this view
    // was opened at, such as a quote's "said", changes no hash, so
    // the feed is told to go to the message again.
    onSettled(() => {
        const on_click = (event: MouseEvent): void => {
            const link = event.target instanceof Element ? event.target.closest("a") : null;
            const message_id = props.anchor_message_id;
            if (
                message_id === undefined ||
                link?.hash !== window.location.hash ||
                !link.hash.includes("/near/") ||
                event.ctrlKey ||
                event.metaKey ||
                event.shiftKey
            ) {
                return;
            }
            open_next_feed_at(props.narrow, {message_id});
            set_times_reopened((count) => count + 1);
        };
        document.addEventListener("click", on_click);
        return () => {
            document.removeEventListener("click", on_click);
        };
    });
    // A new narrow, or a link to another message, gets a fresh feed,
    // with its own scroll position and loading state.
    const feed_key = (): string =>
        `${narrow_key(props.narrow)} ${props.anchor_message_id ?? ""} ${times_reopened()}`;
    return (
        <>
            <Show when={feed_key()} keyed>
                {(_key) => (
                    <OpenedFeed
                        narrow={props.narrow}
                        anchor_message_id={props.anchor_message_id}
                        dialogs={dialogs}
                    />
                )}
            </Show>
            {dialogs.view()}
        </>
    );
}
