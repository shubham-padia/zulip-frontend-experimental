// Who has read a message, in its menu. The item says how many have, as
// soon as the server has told, and opens their names beside it, or on a
// phone below it. A person in the list opens their user card.

import "../popovers/popover.css";
import "./readers_menu_item.css";

import type {JSX} from "@solidjs/web";
import {For, Match, Show, Switch, createMemo, createSignal, onSettled, untrack} from "solid-js";

import {error_text} from "../api/error_text.ts";
import {FilterField} from "../controls/filter_field.tsx";
import {LoadError, LoadingIndicator} from "../controls/load_status.tsx";
import {is_typing_target} from "../hotkeys/hotkey_dispatcher.ts";
import {$t} from "../i18n.ts";
import {ChevronDownIcon, ChevronRightIcon} from "../icons.tsx";
import {create_media_query, is_touch_screen} from "../layout/media_query.ts";
import {reading_order_key} from "../layout/page_direction.ts";
import {name_matches_search_term} from "../left_sidebar/channel_sort.ts";
import type {PopoverAnchor} from "../popovers/popover.tsx";
import {MenuHotkey, Popover} from "../popovers/popover.tsx";
import {toggle_popover} from "../popovers/popover_state.ts";
import {use_app} from "../state/app_context.ts";
import type {Message} from "../state/types.ts";
import {use_channel_subscribers} from "../state/use_channel_subscribers.ts";
import {UserPicture} from "../user_picture/user_picture.tsx";
import {LazyRows} from "../views/lazy_rows.tsx";

import type {MessageActions} from "./message_actions.ts";
import {shows_readers} from "./message_actions.ts";
import type {MenuItem} from "./message_menu_items.tsx";
import type {ReadReceiptUser} from "./read_receipts.ts";
import {
    READ_RECEIPTS_POLLING_INTERVAL_MS,
    count_possible_readers,
    is_notification_bot_message,
    read_receipt_users,
} from "./read_receipts.ts";

// A list with more people has a filter, and scrolls.
const MAX_READERS_WITHOUT_FILTER = 9;

type Receipts = {
    // Undefined until the first response.
    user_ids: number[] | undefined;
    // The server's reason for the last failure, if it failed and
    // gave one.
    error: {detail: string} | undefined;
};

// The message's readers, asked for again every minute.
function create_receipts(message: () => Message): () => Receipts {
    const {actions} = use_app();
    const [receipts, set_receipts] = createSignal<Receipts>({
        user_ids: undefined,
        error: undefined,
    });
    onSettled(() => {
        const {id, is_bot_message} = untrack(() => ({
            id: message().id,
            is_bot_message: is_notification_bot_message(message()),
        }));
        if (is_bot_message) {
            return undefined;
        }
        let disposed = false;
        let request_count = 0;
        async function fetch_receipts(): Promise<void> {
            request_count += 1;
            const request = request_count;
            try {
                const user_ids = await actions.get_read_receipts(id);
                if (!disposed && request === request_count) {
                    set_receipts({user_ids, error: undefined});
                }
            } catch (error) {
                if (!disposed && request === request_count) {
                    set_receipts((current) => ({
                        user_ids: current.user_ids,
                        error: {detail: error_text(error, "")},
                    }));
                }
            }
        }
        void fetch_receipts();
        const timer = setInterval(() => {
            void fetch_receipts();
        }, READ_RECEIPTS_POLLING_INTERVAL_MS);
        return () => {
            disposed = true;
            clearInterval(timer);
        };
    });
    return receipts;
}

function Readers(props: {
    users: readonly ReadReceiptUser[];
    // Whether they are drawn in the menu itself, as its items.
    in_menu: boolean;
    on_choose: (user_id: number) => void;
}): JSX.Element {
    const [filter, set_filter] = createSignal("");
    const is_long = (): boolean => props.users.length > MAX_READERS_WITHOUT_FILTER;
    const shown = createMemo(() =>
        is_long() && filter().trim() !== ""
            ? props.users.filter((user) => name_matches_search_term(user.full_name, filter()))
            : props.users,
    );
    let list: HTMLDivElement | undefined;
    let filter_input: HTMLInputElement | undefined;
    onSettled(() => {
        // After the popover has moved the focus into itself, where the
        // names may come later.
        queueMicrotask(() => {
            if (list?.closest(".readers-popover")?.contains(document.activeElement) === true) {
                // On a touch screen, the field would open the keyboard.
                const field = is_touch_screen() ? undefined : filter_input;
                (field ?? list.querySelector<HTMLElement>(":scope .reader"))?.focus();
            }
        });
    });
    return (
        <>
            <Show when={is_long()}>
                <div
                    class="readers-filter"
                    onKeyDown={(event) => {
                        if (event.key === "ArrowDown") {
                            event.preventDefault();
                            list?.querySelector<HTMLElement>(":scope .reader")?.focus();
                        }
                    }}
                >
                    <FilterField
                        value={filter()}
                        placeholder={$t({defaultMessage: "Filter users"})}
                        label={$t({defaultMessage: "Filter users"})}
                        input_ref={(element) => {
                            filter_input = element;
                        }}
                        on_input={set_filter}
                    />
                </div>
            </Show>
            <div
                ref={(element) => {
                    list = element;
                }}
                class={["readers-list", {"readers-list-long": is_long()}]}
                data-lazy-scroller=""
            >
                {/* The last one is there for the End key. */}
                <LazyRows
                    each={shown()}
                    row_key={(user) => user.user_id}
                    always_draw={(user) => user.user_id === shown().at(-1)?.user_id}
                >
                    {(user) => (
                        <button
                            type="button"
                            class="popover-menu-item reader"
                            role={props.in_menu ? "menuitem" : undefined}
                            data-user-id={user().user_id}
                            data-tooltip={user().full_name}
                            data-tooltip-truncated=""
                            onClick={() => {
                                props.on_choose(user().user_id);
                            }}
                        >
                            <UserPicture class="reader-picture" user_id={user().user_id} />
                            <span dir="auto" class="popover-menu-item-label">
                                {user().full_name}
                            </span>
                        </button>
                    )}
                </LazyRows>
                <Show when={shown().length === 0}>
                    <p class="readers-note" role="status">
                        {$t({defaultMessage: "No matching users."})}
                    </p>
                </Show>
            </div>
        </>
    );
}

// The names in a phone's sheet, which scrolls to them as they open.
function ReadersBelow(props: {label: string; children: JSX.Element}): JSX.Element {
    let element: HTMLDivElement | undefined;
    onSettled(() => {
        element?.scrollIntoView({block: "nearest"});
    });
    return (
        <div
            ref={(new_element) => {
                element = new_element;
            }}
            class="readers-below"
            role="group"
            aria-label={props.label}
        >
            {props.children}
        </div>
    );
}

// Alt with an arrow key is the browser's Back or Forward.
function is_plain_key(event: KeyboardEvent, key: string): boolean {
    return (
        reading_order_key(event.key) === key && !event.altKey && !event.ctrlKey && !event.metaKey
    );
}

function no_readers_text(): string {
    return $t({defaultMessage: "No one has read this message yet."});
}

export function ReadersMenuItem(props: {
    item: MenuItem;
    message: Message;
    message_actions: MessageActions;
    // What the menu opened by, where a reader's card then opens.
    anchor: PopoverAnchor;
    // On a computer, whose menu shows them.
    hotkey: string | undefined;
}): JSX.Element {
    const {state} = use_app();
    const receipts = create_receipts(() => props.message);
    const is_bot_message = (): boolean => is_notification_bot_message(props.message);
    use_channel_subscribers(() =>
        props.message.type === "stream" && !is_bot_message() ? [props.message.stream_id] : [],
    );
    const users = createMemo(() => read_receipt_users(receipts().user_ids ?? [], state));
    // Both numbers come together, so that the text changes once.
    const are_recipients_loading = (): boolean => {
        const {message} = props;
        if (message.type === "private") {
            return false;
        }
        const status = state.channel_subscribers[message.stream_id]?.status;
        return status === undefined || status === "loading";
    };
    const summary = createMemo(() => {
        const user_ids = receipts().user_ids;
        if (user_ids === undefined || user_ids.length === 0 || are_recipients_loading()) {
            return undefined;
        }
        const total = count_possible_readers(props.message, user_ids, state);
        return total === undefined
            ? $t({defaultMessage: "Read by {count, number}"}, {count: user_ids.length})
            : $t(
                  {defaultMessage: "Read by {count, number} of {total, number}"},
                  {count: user_ids.length, total},
              );
    });
    const label = (): string => summary() ?? props.item.label;

    const is_sheet = create_media_query(() => "(width < 768px)");
    // Beside the item, the names wait until the menu itself is open.
    const [is_menu_open, set_is_menu_open] = createSignal(false);
    onSettled(() => {
        queueMicrotask(() => {
            set_is_menu_open(true);
        });
    });
    const is_open = (): boolean => shows_readers(props.message_actions);
    const is_menu_for_readers = (): boolean => {
        const view = props.message_actions.menu()?.view;
        return view?.kind === "items" && view.is_for_readers === true;
    };
    let button: HTMLButtonElement | undefined;

    function close(): void {
        props.message_actions.set_menu_view({kind: "items"});
    }

    function open_card(user_id: number): void {
        const {anchor, message_actions} = props;
        message_actions.close_menu();
        toggle_popover({kind: "user_card", user_id, anchor, placement: "bottom-end"});
    }

    const content = (): JSX.Element => (
        <Switch fallback={<LoadingIndicator />}>
            <Match when={is_bot_message()}>
                <p class="readers-note">
                    {$t({
                        defaultMessage:
                            "Read receipts are not available for Notification Bot messages.",
                    })}
                </p>
            </Match>
            <Match when={receipts().error !== undefined || receipts().user_ids !== undefined}>
                <Show when={receipts().error}>
                    {(error) => (
                        <LoadError
                            class="readers-error"
                            message={$t({defaultMessage: "Failed to load read receipts."})}
                            detail={error().detail}
                        />
                    )}
                </Show>
                <Show
                    when={users().length > 0}
                    fallback={
                        <Show when={receipts().user_ids !== undefined}>
                            <p class="readers-note" role="status">
                                {no_readers_text()}
                            </p>
                        </Show>
                    }
                >
                    <Readers users={users()} in_menu={is_sheet()} on_choose={open_card} />
                </Show>
            </Match>
        </Switch>
    );

    return (
        <Show
            // Open names stay, to say there that no one has read it.
            when={receipts().user_ids?.length !== 0 || is_open()}
            fallback={
                <div
                    class={`popover-menu-item readers-none message-menu-${props.item.key}`}
                    role="menuitem"
                    aria-disabled="true"
                    data-keep-open=""
                >
                    {props.item.icon({class: "popover-menu-item-icon"})}
                    <span dir="auto" class="popover-menu-item-label">
                        {no_readers_text()}
                    </span>
                </div>
            }
        >
            <button
                ref={(element) => {
                    button = element;
                }}
                type="button"
                class={`popover-menu-item readers-item message-menu-${props.item.key}`}
                role="menuitem"
                aria-haspopup={is_sheet() ? undefined : "dialog"}
                aria-expanded={is_open() ? "true" : "false"}
                data-tooltip={summary() === undefined ? undefined : props.item.label}
                data-tooltip-hotkey={props.hotkey}
                data-tooltip-slow=""
                data-keep-open=""
                onClick={() => {
                    props.item.run();
                }}
                onKeyDown={(event) => {
                    if (!is_sheet() && !is_open() && is_plain_key(event, "ArrowRight")) {
                        event.preventDefault();
                        props.item.run();
                    }
                }}
            >
                {props.item.icon({class: "popover-menu-item-icon"})}
                <span dir="auto" class="popover-menu-item-label">
                    {label()}
                </span>
                <Show
                    when={summary() !== undefined && !is_sheet()}
                    fallback={
                        <Show when={props.hotkey}>
                            {(hotkey) => <MenuHotkey keys={hotkey()} />}
                        </Show>
                    }
                >
                    <span class="readers-pictures" aria-hidden="true">
                        <For
                            each={users().slice(
                                0,
                                users().length > MAX_READERS_WITHOUT_FILTER ? 2 : 3,
                            )}
                            keyed={(user) => user.user_id}
                        >
                            {(user) => (
                                <UserPicture class="readers-picture" user_id={user().user_id} />
                            )}
                        </For>
                    </span>
                </Show>
                <Show when={is_sheet()} fallback={<ChevronRightIcon class="readers-chevron" />}>
                    <ChevronDownIcon class="readers-chevron" />
                </Show>
            </button>
            <Show when={is_open() && is_menu_open()}>
                <Show
                    when={!is_sheet() && button}
                    fallback={<ReadersBelow label={label()}>{content()}</ReadersBelow>}
                >
                    {(anchor) => (
                        <Popover
                            anchor={anchor()}
                            placement="right-start"
                            label={label()}
                            role="dialog"
                            class="readers-popover"
                            leaves_escape={is_menu_for_readers()}
                            closes_on_key={(event) =>
                                !is_typing_target(event.target) && is_plain_key(event, "ArrowLeft")
                            }
                            on_close={(reason) => {
                                // A reader closes the whole menu.
                                if (reason !== "item") {
                                    close();
                                }
                            }}
                        >
                            {content()}
                        </Popover>
                    )}
                </Show>
            </Show>
        </Show>
    );
}
