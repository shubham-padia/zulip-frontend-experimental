// Where to forward a message, on a phone: a sheet with the message, a
// field to look for a place, and the places, which send the message
// with one tap. Opened, it covers half the screen; typing, scrolling
// or a swipe up pulls it up. On a computer, the message box asks.

import "./forward_sheet.css";

import type {JSX} from "@solidjs/web";
import {Portal} from "@solidjs/web";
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

import {ChannelTile} from "../channels/channel_tile.tsx";
import type {QuoteOptions} from "../compose/compose_reply.ts";
import {ConversationPictures} from "../conversation_pictures.tsx";
import {$t} from "../i18n.ts";
import {EditIcon, SearchIcon} from "../icons.tsx";
import {is_keyboard_used} from "../keyboard_used.ts";
import {is_user_muted} from "../muted_users.ts";
import {Popover} from "../popovers/popover.tsx";
import {create_recent_conversations} from "../recent_view/recent_view_data.ts";
import {message_text} from "../rendered_markdown/message_text.ts";
import {use_app} from "../state/app_context.ts";
import {get_channel_info} from "../state/channel_info.ts";
import {with_plain_users} from "../state/plain_state.ts";
import type {MessageRecipient} from "../state/types.ts";
import {MatchedQuery, MatchedText} from "../typeahead/matched_text.tsx";
import {create_recency_snapshot} from "../typeahead/people_ranking.ts";
import type {TypeaheadNavigation} from "../typeahead/typeahead_list.tsx";
import {
    TypeaheadOption,
    create_typeahead_navigation,
    scroll_to_option,
    typeahead_option_id,
} from "../typeahead/typeahead_list.tsx";

import {
    add_new_places,
    forward_place_key,
    forward_place_name,
    get_forward_places,
} from "./forward_places.ts";
import type {MessageActions} from "./message_actions.ts";

// A finger that moves less may still be a tap.
const PULL_SLOP_PX = 8;
// Beside the feed's edges, on a wide screen.
const FEED_INSET_PX = 16;

function ForwardedMessage(props: {forwarded: QuoteOptions}): JSX.Element {
    const {state} = use_app();
    const first = (): QuoteOptions["messages"][0] => props.forwarded.messages[0];
    const is_muted = (): boolean => is_user_muted(state, first().sender_id);
    const name = (): string => {
        const count = props.forwarded.messages.length;
        if (count > 1) {
            return $t(
                {defaultMessage: "{count, plural, one {# message} other {# messages}}"},
                {count},
            );
        }
        return is_muted()
            ? $t({defaultMessage: "Muted user"})
            : (state.users[first().sender_id]?.full_name ?? first().sender_full_name);
    };
    return (
        <div class="forward-sheet-quote">
            <div dir="auto" class="forward-sheet-quote-name">
                {name()}
            </div>
            <div dir="auto" class="forward-sheet-quote-text">
                {is_muted()
                    ? $t({defaultMessage: "Message from a muted user."})
                    : (props.forwarded.quote_markdown ?? message_text(first()))}
            </div>
        </div>
    );
}

function PlaceRow(props: {place: MessageRecipient}): JSX.Element {
    const {state} = use_app();
    const channel = createMemo(() =>
        props.place.kind === "channel"
            ? get_channel_info(state, props.place.channel_id)
            : undefined,
    );
    const user_ids = (): readonly number[] =>
        props.place.kind === "dm" ? props.place.user_ids : [];
    return (
        <>
            <Show
                when={channel()}
                fallback={
                    <ConversationPictures class="forward-sheet-picture" user_ids={user_ids()} />
                }
            >
                {(shown) => <ChannelTile class="forward-sheet-picture" channel={shown()} />}
            </Show>
            <span class="forward-sheet-lines">
                <span
                    dir="auto"
                    class={[
                        "forward-sheet-name",
                        {
                            "forward-sheet-empty-topic":
                                props.place.kind === "channel" && props.place.topic === "",
                        },
                    ]}
                >
                    <MatchedText text={forward_place_name(props.place, state)} />
                </span>
                <span dir="auto" class="forward-sheet-detail">
                    <Show
                        when={channel()}
                        fallback={
                            user_ids().length > 1
                                ? $t({defaultMessage: "Group conversation"})
                                : $t({defaultMessage: "Direct message"})
                        }
                    >
                        {(shown) => (
                            <>
                                {"# "}
                                <MatchedText text={shown().name} />
                            </>
                        )}
                    </Show>
                </span>
            </span>
        </>
    );
}

// The height of the keyboard on the screen, which most phones put over
// the page.
function follow_keyboard_height(sheet: HTMLElement): () => void {
    const viewport = window.visualViewport;
    if (viewport === null || viewport === undefined) {
        return () => undefined;
    }
    const update = (): void => {
        const covered = window.innerHeight - viewport.height - viewport.offsetTop;
        sheet.style.setProperty("--height-of-keyboard", `${Math.max(0, covered)}px`);
    };
    update();
    // No observer sees the part of the page that is on the screen.
    /* eslint-disable unicorn/prefer-observer-apis */
    viewport.addEventListener("resize", update);
    viewport.addEventListener("scroll", update);
    /* eslint-enable unicorn/prefer-observer-apis */
    return () => {
        viewport.removeEventListener("resize", update);
        viewport.removeEventListener("scroll", update);
    };
}

export function ForwardSheet(props: {
    forwarded: QuoteOptions;
    // The feed, in whose corner it opens if the phone is turned and so
    // has room.
    feed: HTMLElement;
    message_actions: MessageActions;
}): JSX.Element {
    const {state, actions} = use_app();
    const list_id = createUniqueId();
    const [query, set_query] = createSignal("");
    const [is_pulled_up, set_is_pulled_up] = createSignal(false);
    const [has_history, set_has_history] = createSignal(false);
    let content: HTMLDivElement | undefined;
    let input: HTMLInputElement | undefined;

    const from = untrack(() => props.forwarded.messages[0]);
    const searched_state = with_plain_users(state);
    const recent_conversations = create_recent_conversations(state);
    const recency = create_recency_snapshot(state);
    // They stay where they are while messages, history and topics
    // arrive, as a tap sends to the one under the finger.
    const listed = createMemo<{query: string; places: MessageRecipient[]}>((before) => {
        const typed = query();
        has_history();
        Object.keys(state.fetched_topics);
        const found = untrack(() =>
            get_forward_places({
                state: searched_state,
                conversations: recent_conversations(),
                get_recency: recency.get,
                query: typed,
                from,
                load_channel_topics: actions.load_channel_topics,
            }),
        );
        return {
            query: typed,
            places:
                before?.query === typed
                    ? add_new_places(before.places, found, state.current_user_id)
                    : found,
        };
    });
    // And the message box, last.
    const options = createMemo((): (MessageRecipient | undefined)[] => [
        ...listed().places,
        undefined,
    ]);

    // Enter only sends to a place that the user moved to with the arrow
    // keys, as it would be a slip after typing.
    const base_navigation = create_typeahead_navigation(options);
    const [key_moved, set_key_moved] = createSignal(() => {
        options();
        return false;
    });
    const navigation: TypeaheadNavigation = {
        ...base_navigation,
        active_index: () => (key_moved() ? base_navigation.active_index() : -1),
    };
    createEffect(
        () => navigation.active_index(),
        (index) => {
            if (index !== -1) {
                scroll_to_option(list_id, index);
            }
        },
    );

    async function load_history(): Promise<void> {
        try {
            await actions.load_recent_view_history();
            set_has_history(true);
        } catch {
            // It lists the conversations that it knows.
        }
    }

    onSettled(() => {
        void load_history();
        if (is_keyboard_used()) {
            // After the popover took the focus.
            queueMicrotask(() => {
                input?.focus();
            });
        }
        const sheet = content?.closest<HTMLElement>(".popover-menu");
        return sheet === null || sheet === undefined ? undefined : follow_keyboard_height(sheet);
    });

    function on_field_keydown(event: KeyboardEvent): void {
        // Tab goes on to the list, and Escape closes the sheet.
        if (event.key === "Tab" || event.key === "Escape") {
            return;
        }
        const was_unmarked = navigation.active_index() === -1;
        const result = base_navigation.handle_key(event);
        if (result === "moved") {
            event.preventDefault();
            if (was_unmarked) {
                base_navigation.set_active_index(
                    event.key === "ArrowUp" ? options().length - 1 : 0,
                );
            }
            set_key_moved(true);
        } else if (result === "select") {
            event.preventDefault();
            const index = navigation.active_index();
            if (index !== -1) {
                props.message_actions.forward_to(options()[index]);
            }
        }
    }

    let touch_start_y: number | undefined;

    return (
        <Portal>
            <Popover
                // A point, as presses on an element that is the anchor do not
                // close it.
                anchor={{element: props.feed, x: FEED_INSET_PX, y: FEED_INSET_PX}}
                placement="bottom-start"
                label={$t({defaultMessage: "Forward message"})}
                role="dialog"
                class={is_pulled_up() ? "forward-sheet forward-sheet-pulled-up" : "forward-sheet"}
                return_focus={() => undefined}
                on_close={() => {
                    props.message_actions.stop_forwarding();
                }}
            >
                <div
                    ref={(element) => {
                        content = element;
                    }}
                    class="forward-sheet-content"
                    onTouchStart={(event) => {
                        touch_start_y = event.touches[0]?.clientY;
                    }}
                    onTouchMove={(event) => {
                        const y = event.touches[0]?.clientY;
                        if (
                            y !== undefined &&
                            touch_start_y !== undefined &&
                            touch_start_y - y > PULL_SLOP_PX
                        ) {
                            set_is_pulled_up(true);
                        }
                    }}
                    onWheel={(event) => {
                        if (event.deltaY > 0) {
                            set_is_pulled_up(true);
                        }
                    }}
                >
                    <ForwardedMessage forwarded={props.forwarded} />
                    <label class="forward-sheet-field">
                        <SearchIcon class="forward-sheet-field-icon" />
                        <input
                            ref={(element) => {
                                input = element;
                            }}
                            type="text"
                            class="forward-sheet-input"
                            role="combobox"
                            aria-expanded="true"
                            aria-autocomplete="list"
                            aria-controls={list_id}
                            aria-activedescendant={
                                navigation.active_index() === -1
                                    ? undefined
                                    : typeahead_option_id(list_id, navigation.active_index())
                            }
                            aria-label={$t({defaultMessage: "Forward to"})}
                            placeholder={$t({defaultMessage: "Forward to"})}
                            autocomplete="off"
                            value={query()}
                            onFocus={() => {
                                set_is_pulled_up(true);
                            }}
                            onInput={(event) => {
                                set_query(event.currentTarget.value);
                            }}
                            onKeyDown={on_field_keydown}
                        />
                    </label>
                    <div
                        id={list_id}
                        class="forward-sheet-list"
                        role="listbox"
                        aria-label={$t({defaultMessage: "Forward to"})}
                    >
                        <MatchedQuery value={query}>
                            <For
                                each={options()}
                                keyed={(place) =>
                                    place === undefined
                                        ? "message_box"
                                        : forward_place_key(place, state.current_user_id)
                                }
                            >
                                {(place, index) => (
                                    <TypeaheadOption
                                        list_id={list_id}
                                        index={index()}
                                        navigation={navigation}
                                        class={[
                                            "forward-sheet-option",
                                            {
                                                "current-option":
                                                    navigation.active_index() === index(),
                                            },
                                        ]}
                                        on_pick={() => {
                                            props.message_actions.forward_to(place());
                                        }}
                                    >
                                        <Show
                                            when={place()}
                                            fallback={
                                                <>
                                                    <span class="forward-sheet-picture forward-sheet-box-sign">
                                                        <EditIcon class="forward-sheet-box-icon" />
                                                    </span>
                                                    <span class="forward-sheet-lines">
                                                        <span class="forward-sheet-name">
                                                            {$t({
                                                                defaultMessage:
                                                                    "Open in the message box",
                                                            })}
                                                        </span>
                                                        <span class="forward-sheet-detail">
                                                            {$t({
                                                                defaultMessage:
                                                                    "Add a few words, or start a new topic",
                                                            })}
                                                        </span>
                                                    </span>
                                                </>
                                            }
                                        >
                                            {(shown) => <PlaceRow place={shown()} />}
                                        </Show>
                                    </TypeaheadOption>
                                )}
                            </For>
                        </MatchedQuery>
                    </div>
                </div>
            </Popover>
        </Portal>
    );
}
