// The popovers of a message: the message actions menu, as Zulip's
// message_actions_popover.ts with the items of popover_menus_data.ts,
// and the emoji picker for adding a reaction, as its
// emoji_picker.ts. Each opens by the control it opened from, else by
// the message, moves with it when the feed scrolls, and closes on
// Escape, a press outside or once the message is out of view.

import "./message_actions.css";

import type {JSX} from "@solidjs/web";
import {Portal} from "@solidjs/web";
import {For, Match, Show, Switch, createMemo, flush, onCleanup, onSettled, untrack} from "solid-js";

import {paste_context} from "../compose/compose_paste.ts";
import {Button} from "../controls/button.tsx";
import {emoji_reaction_details} from "../emoji/emoji_data.ts";
import type {EmojiData, EmojiDict} from "../emoji/emoji_data.ts";
import {EmojiPicker} from "../emoji/emoji_picker.tsx";
import {use_emoji_data} from "../emoji/use_emoji_data.ts";
import {trap_tab} from "../focus_trap.ts";
import {$t} from "../i18n.ts";
import {
    AlarmClockIcon,
    CollapseIcon,
    EditIcon,
    ExpandIcon,
    EyeIcon,
    EyeOffIcon,
    FlagIcon,
    ForwardIcon,
    HistoryIcon,
    LinkIcon,
    MarkAsUnreadIcon,
    MoveIcon,
    QuoteIcon,
    ReadReceiptsIcon,
    SmilePlusIcon,
    SourceIcon,
    TrashIcon,
} from "../icons.tsx";
import {aligned_left} from "../layout/page_direction.ts";
import {edit_history_access, view_history_label} from "../message_edit_history/edit_history.ts";
import {open_edit_history} from "../message_edit_history/edit_history_overlay.ts";
import {message_condense} from "../message_feed/condense.ts";
import type {MessageCondense} from "../message_feed/condense.ts";
import {end_popover, focus_popover, place_popover} from "../popovers/popover_sheet.ts";
import {RemindMenu} from "../reminders/remind_menu.tsx";
import {reminders_supported} from "../reminders/reminders_data.ts";
import {use_app} from "../state/app_context.ts";
import {
    can_delete_message,
    can_mark_as_unread,
    can_move_message,
    is_content_editable,
    is_in_archived_channel,
} from "../state/message_permissions.ts";
import type {AppState, Message} from "../state/types.ts";

import {can_toggle_link_previews} from "./link_previews.ts";
import type {MenuPoint, MenuView, MessageActions} from "./message_actions.ts";
import {first_control} from "./message_controls.tsx";
import {can_report_messages} from "./message_report.ts";
import type {QuoteMenuTarget} from "./quote_selection.ts";
import {quote_menu_target, selected_quote_target} from "./quote_selection.ts";

const GAP = 4;
const EDGE = 8;

// The element a popover of the message opens by: the control it
// opened from, else the message's control of that kind, else the
// message.
function find_anchor(
    root: HTMLElement | undefined,
    message_id: number,
    control: HTMLElement | undefined,
    selector: string,
): HTMLElement | undefined {
    if (control?.isConnected === true) {
        return control;
    }
    const row = root?.querySelector<HTMLElement>(
        `.message-row[data-message-id="${CSS.escape(String(message_id))}"]`,
    );
    return row?.querySelector<HTMLElement>(selector) ?? row ?? undefined;
}

// Below the anchor, aligned to its end edge, or above it where
// there is more room there.
function place(element: HTMLElement, anchor: HTMLElement): void {
    const rect = anchor.getBoundingClientRect();
    const height = element.offsetHeight;
    const left = aligned_left(rect, element.offsetWidth, "end", EDGE);
    element.style.setProperty("left", `${left}px`);
    const below = window.innerHeight - rect.bottom;
    if (below >= height + GAP + EDGE || below >= rect.top) {
        element.style.setProperty("top", `${rect.bottom + GAP}px`);
    } else {
        element.style.setProperty("top", `${Math.max(EDGE, rect.top - GAP - height)}px`);
    }
}

// At the point, as a context menu: below and to the right of it, or
// above or to the left where there is no room.
function place_at_point(element: HTMLElement, point: MenuPoint): void {
    const width = element.offsetWidth;
    const height = element.offsetHeight;
    const left = Math.min(point.x, window.innerWidth - width - EDGE);
    element.style.setProperty("left", `${Math.max(EDGE, left)}px`);
    const fits_below = point.y + height + EDGE <= window.innerHeight;
    const top = fits_below ? point.y : Math.max(point.y - height, EDGE);
    element.style.setProperty(
        "top",
        `${Math.max(EDGE, Math.min(top, window.innerHeight - height - EDGE))}px`,
    );
}

// Whether part of the anchor is in the feed's visible area.
function is_in_view(anchor: HTMLElement): boolean {
    if (!anchor.isConnected) {
        return false;
    }
    const rect = anchor.getBoundingClientRect();
    const area = anchor.closest(".message-feed-list")?.getBoundingClientRect();
    return rect.bottom >= (area?.top ?? 0) && rect.top <= (area?.bottom ?? window.innerHeight);
}

// Closes the popover on a press outside it and its anchor. A press on
// the anchor is left to the anchor, which toggles the popover. As in
// the web app, a scroll moves the popover with its anchor, and closes
// it once the anchor is out of view: the feed also scrolls by itself,
// such as when a message comes.
function follow_anchor(options: {
    get_popover: () => HTMLElement | undefined;
    get_anchor: () => HTMLElement;
    place: (element: HTMLElement) => void;
    close: () => void;
}): void {
    const {get_popover, get_anchor, close} = options;
    const outside = (target: EventTarget | null): boolean =>
        target instanceof Node &&
        get_popover()?.contains(target) !== true &&
        !get_anchor().contains(target);
    const on_pointerdown = (event: PointerEvent): void => {
        if (outside(event.target)) {
            close();
        }
    };
    const on_scroll = (event: Event): void => {
        const popover = get_popover();
        if (popover === undefined || !outside(event.target)) {
            return;
        }
        if (is_in_view(get_anchor())) {
            place_popover(popover, () => {
                options.place(popover);
            });
        } else {
            close();
        }
    };
    window.addEventListener("pointerdown", on_pointerdown, {capture: true});
    window.addEventListener("scroll", on_scroll, {capture: true});
    onCleanup(() => {
        window.removeEventListener("pointerdown", on_pointerdown, true);
        window.removeEventListener("scroll", on_scroll, true);
    });
}

type MenuItem = {
    key: string;
    label: string;
    hotkey: string | undefined;
    icon: (props: {class: string}) => JSX.Element;
    danger?: boolean;
    run: () => void;
};

// As the web app's get_quote_menu_labels: the items say what they act
// on.
function quote_labels(kind: QuoteMenuTarget["kind"]): {quote: string; forward: string} {
    switch (kind) {
        case "message":
            return {
                quote: $t({defaultMessage: "Quote message"}),
                forward: $t({defaultMessage: "Forward message"}),
            };
        case "selection":
            return {
                quote: $t({defaultMessage: "Quote selection"}),
                forward: $t({defaultMessage: "Forward selection"}),
            };
        // "selected_messages"
        default:
            return {
                quote: $t({defaultMessage: "Quote selected messages"}),
                forward: $t({defaultMessage: "Forward selected messages"}),
            };
    }
}

// The menu's items, in groups, as Zulip's message actions popover
// offers them to the user.
export function menu_items(
    message: Message,
    state: AppState,
    message_actions: MessageActions,
    condense: MessageCondense,
): MenuItem[][] {
    const id = message.id;
    const editable = is_content_editable(state, message);
    // The items act on the selection as it was when the menu opened.
    const quote = quote_menu_target(id, selected_quote_target(paste_context(state)));
    const labels = quote_labels(quote.kind);
    // As the web app, a spectator's menu has only what they can do.
    const has_account = !state.is_spectator;
    const reply: MenuItem[] = [];
    if (has_account) {
        reply.push(
            {
                key: "quote",
                label: labels.quote,
                hotkey: quote.hotkeys_agree ? ">" : undefined,
                icon: QuoteIcon,
                run() {
                    message_actions.quote(quote.target);
                },
            },
            {
                key: "forward",
                label: labels.forward,
                hotkey: quote.hotkeys_agree ? "<" : undefined,
                icon: ForwardIcon,
                run() {
                    message_actions.forward(quote.target);
                },
            },
        );
    }
    const groups: MenuItem[][] = [reply];

    const change: MenuItem[] = [];
    if (editable) {
        change.push({
            key: "edit",
            label: $t({defaultMessage: "Edit message"}),
            hotkey: "E",
            icon: EditIcon,
            run() {
                message_actions.close_menu();
                message_actions.start_edit(id);
            },
        });
    }
    if (can_move_message(state, message)) {
        change.push({
            key: "move",
            label: $t({defaultMessage: "Move messages"}),
            hotkey: "M",
            icon: MoveIcon,
            run() {
                message_actions.start_move(id);
            },
        });
    }
    if (can_delete_message(state, message)) {
        change.push({
            key: "delete",
            label: $t({defaultMessage: "Delete message"}),
            hotkey: undefined,
            icon: TrashIcon,
            danger: true,
            run() {
                message_actions.set_menu_view({kind: "confirm_delete"});
            },
        });
    }
    if (has_account && can_report_messages(state)) {
        change.push({
            key: "report",
            label: $t({defaultMessage: "Report message"}),
            hotkey: undefined,
            icon: FlagIcon,
            run() {
                message_actions.start_report(id);
            },
        });
    }
    groups.push(change);

    // Without the pill's reaction button, the menu offers it, except
    // in archived channels.
    if (
        has_account &&
        !message.is_me_message &&
        !is_in_archived_channel(state, message) &&
        first_control(message, state) !== "react"
    ) {
        groups.push([
            {
                key: "react",
                label: $t({defaultMessage: "Add emoji reaction"}),
                hotkey: ":",
                icon: SmilePlusIcon,
                run() {
                    message_actions.toggle_reaction_picker(id);
                },
            },
        ]);
    }

    const view: MenuItem[] = [];
    if (has_account && can_mark_as_unread(state, message)) {
        view.push({
            key: "unread",
            label: $t({defaultMessage: "Mark as unread from here"}),
            hotkey: "Shift U",
            icon: MarkAsUnreadIcon,
            run() {
                message_actions.mark_as_unread(id);
            },
        });
    }
    if (has_account && reminders_supported(state)) {
        view.push({
            key: "remind",
            label: $t({defaultMessage: "Remind me about this"}),
            hotkey: undefined,
            icon: AlarmClockIcon,
            run() {
                message_actions.set_menu_view({kind: "remind"});
            },
        });
    }
    if (has_account && can_toggle_link_previews(state, message)) {
        view.push({
            key: "link_previews",
            label: message.hide_link_previews
                ? $t({defaultMessage: "Show link previews"})
                : $t({defaultMessage: "Hide link previews"}),
            hotkey: "Shift L",
            icon: message.hide_link_previews ? EyeIcon : EyeOffIcon,
            run() {
                message_actions.toggle_hide_link_previews(id);
            },
        });
    }
    // As Zulip's popover_menus_data, a collapsed or condensed message
    // offers to expand it, and other messages to collapse them; /me
    // messages have no collapsed look.
    if (has_account && !message.is_me_message) {
        // The menu closes before the message changes, so it reads
        // the length once: a height measured while it is open would
        // otherwise draw its items again, and lose their focus.
        const length = untrack(() => condense.length(message));
        const expand = length === "collapsed" || length === "condensed";
        view.push({
            key: expand ? "expand" : "collapse",
            label: expand
                ? $t({defaultMessage: "Expand message"})
                : $t({defaultMessage: "Collapse message"}),
            hotkey: "-",
            icon: expand ? ExpandIcon : CollapseIcon,
            run() {
                message_actions.close_menu();
                condense.toggle_collapse(message);
            },
        });
    }
    groups.push(view);

    const last: MenuItem[] = [];
    if (!editable) {
        last.push({
            key: "source",
            label: $t({defaultMessage: "View original message"}),
            hotkey: "E",
            icon: SourceIcon,
            run() {
                message_actions.close_menu();
                message_actions.start_edit(id);
            },
        });
    }
    if (edit_history_access(state, message) !== undefined) {
        last.push({
            key: "edit_history",
            label: view_history_label(state, message),
            hotkey: "Shift H",
            icon: HistoryIcon,
            run() {
                message_actions.close_menu();
                open_edit_history(state, id);
            },
        });
    }
    if (has_account && state.realm.realm_enable_read_receipts) {
        last.push({
            key: "read_receipts",
            label: $t({defaultMessage: "View read receipts"}),
            hotkey: "Shift V",
            icon: ReadReceiptsIcon,
            run() {
                message_actions.toggle_read_receipts(id);
            },
        });
    }
    last.push({
        key: "copy_link",
        label: $t({defaultMessage: "Copy link to message"}),
        hotkey: "L",
        icon: LinkIcon,
        run() {
            message_actions.copy_link(id);
        },
    });
    groups.push(last);
    return groups.filter((group) => group.length > 0);
}

function Hotkey(props: {keys: string}): JSX.Element {
    return (
        <span class="message-menu-hotkey" aria-hidden="true">
            <For each={props.keys.split(" ")}>{(key) => <kbd>{key}</kbd>}</For>
        </span>
    );
}

function menu_buttons(menu: HTMLElement): HTMLElement[] {
    return [
        ...menu.querySelectorAll<HTMLElement>(
            ":scope [role=menuitem], :scope .message-menu-confirm button",
        ),
    ];
}

function MenuContent(props: {
    message: Message;
    view: MenuView;
    message_actions: MessageActions;
}): JSX.Element {
    const app = use_app();
    const condense = message_condense(app);
    const groups = createMemo(() =>
        menu_items(props.message, app.state, props.message_actions, condense),
    );
    return (
        <Switch>
            <Match when={props.view.kind === "items"}>
                <div
                    role="menu"
                    aria-label={$t({defaultMessage: "Message actions"})}
                    class="message-menu-list"
                >
                    <For each={groups()}>
                        {(group, index) => (
                            <>
                                <Show when={index() > 0}>
                                    <div role="separator" class="message-menu-separator" />
                                </Show>
                                <For each={group} keyed={(item) => item.key}>
                                    {(item) => (
                                        <button
                                            type="button"
                                            role="menuitem"
                                            class={[
                                                "message-menu-item",
                                                `message-menu-${item().key}`,
                                                {
                                                    "message-menu-item-danger":
                                                        item().danger === true,
                                                },
                                            ]}
                                            onClick={() => {
                                                item().run();
                                            }}
                                        >
                                            {item().icon({class: "message-menu-icon"})}
                                            <span class="message-menu-label">{item().label}</span>
                                            <Show when={item().hotkey}>
                                                {(keys) => <Hotkey keys={keys()} />}
                                            </Show>
                                        </button>
                                    )}
                                </For>
                            </>
                        )}
                    </For>
                </div>
            </Match>
            <Match when={props.view.kind === "remind"}>
                <RemindMenu message_id={props.message.id} message_actions={props.message_actions} />
            </Match>
            <Match when={props.view.kind === "confirm_delete"}>
                <div
                    class="message-menu-confirm"
                    role="group"
                    aria-label={$t({defaultMessage: "Delete message?"})}
                >
                    <p class="message-menu-confirm-title">
                        {$t({defaultMessage: "Delete message?"})}
                    </p>
                    <p class="message-menu-confirm-text">
                        {$t({
                            defaultMessage:
                                "Deleting a message permanently removes it for everyone.",
                        })}
                    </p>
                    <div class="message-menu-confirm-buttons">
                        <Button
                            variant="quiet"
                            size="small"
                            onClick={() => {
                                props.message_actions.close_menu();
                            }}
                        >
                            {$t({defaultMessage: "Cancel"})}
                        </Button>
                        <Button
                            variant="danger"
                            size="small"
                            class="message-menu-confirm-delete"
                            onClick={() => {
                                props.message_actions.delete_message(props.message.id);
                            }}
                        >
                            {$t({defaultMessage: "Delete"})}
                        </Button>
                    </div>
                </div>
            </Match>
            <Match when={props.view.kind === "confirm_unread" ? props.view : undefined}>
                {(view) => (
                    <div
                        class="message-menu-confirm"
                        role="group"
                        aria-label={$t({defaultMessage: "Mark messages as unread?"})}
                    >
                        <p class="message-menu-confirm-title">
                            {view().count === undefined
                                ? $t({defaultMessage: "Mark messages as unread?"})
                                : $t(
                                      {defaultMessage: "Mark {display_count} messages as unread?"},
                                      {display_count: view().count},
                                  )}
                        </p>
                        <p class="message-menu-confirm-text">
                            {$t({
                                defaultMessage:
                                    "Messages in multiple conversations may be affected.",
                            })}
                        </p>
                        <div class="message-menu-confirm-buttons">
                            <Button
                                variant="quiet"
                                size="small"
                                onClick={() => {
                                    props.message_actions.close_menu();
                                }}
                            >
                                {$t({defaultMessage: "Cancel"})}
                            </Button>
                            <Button
                                variant="primary"
                                size="small"
                                class="message-menu-confirm-unread"
                                onClick={() => {
                                    props.message_actions.confirm_mark_as_unread(props.message.id);
                                }}
                            >
                                {$t({defaultMessage: "Confirm"})}
                            </Button>
                        </div>
                    </div>
                )}
            </Match>
        </Switch>
    );
}

function MessageMenu(props: {
    message: Message;
    view: MenuView;
    anchor: HTMLElement;
    // Where to open, instead of by the anchor.
    point: MenuPoint | undefined;
    message_actions: MessageActions;
}): JSX.Element {
    let popover: HTMLDivElement | undefined;
    // Where the anchor was as the menu opened at a point.
    const opened_top = untrack(() => props.anchor.getBoundingClientRect().top);
    function place_menu(element: HTMLElement): void {
        if (props.point === undefined) {
            place(element, props.anchor);
        } else {
            const moved = props.anchor.getBoundingClientRect().top - opened_top;
            place_at_point(element, {x: props.point.x, y: props.point.y + moved});
        }
    }
    const close = (focus_anchor: boolean): void => {
        props.message_actions.close_menu();
        if (focus_anchor) {
            props.message_actions.return_focus(props.anchor);
        }
    };
    follow_anchor({
        get_popover: () => popover,
        get_anchor: () => props.anchor,
        place: place_menu,
        close() {
            close(false);
        },
    });
    onCleanup(() => {
        if (popover !== undefined) {
            end_popover(popover);
        }
    });

    function focus_first(): void {
        if (popover === undefined) {
            return;
        }
        const element = popover;
        place_popover(element, () => {
            place_menu(element);
        });
        const buttons = menu_buttons(popover);
        if (props.view.kind === "remind") {
            // As the web app, the reminder's note comes first.
            (popover.querySelector<HTMLElement>(".remind-menu-note") ?? buttons[0])?.focus();
            return;
        }
        // A question focuses its answer, as Frosted's delete question.
        if (props.view.kind === "items") {
            focus_popover(element, buttons[0]);
        } else {
            buttons.at(-1)?.focus();
        }
    }

    function on_keydown(event: KeyboardEvent): void {
        if (popover === undefined) {
            return;
        }
        if (event.key === "Escape") {
            event.preventDefault();
            event.stopPropagation();
            close(true);
            return;
        }
        if (event.key === "Tab") {
            trap_tab(popover, event);
            return;
        }
        // The reminder page's fields take their own keys.
        if (
            event.target instanceof HTMLTextAreaElement ||
            event.target instanceof HTMLInputElement
        ) {
            return;
        }
        const buttons = menu_buttons(popover);
        const index = buttons.findIndex((button) => button === document.activeElement);
        let next: number | undefined;
        switch (event.key) {
            case "ArrowDown":
                next = (index + 1) % buttons.length;
                break;
            case "ArrowUp":
                next = (index <= 0 ? buttons.length : index) - 1;
                break;
            case "Home":
                next = 0;
                break;
            case "End":
                next = buttons.length - 1;
                break;
        }
        if (next !== undefined) {
            event.preventDefault();
            buttons[next]?.focus();
        }
    }

    // An item chosen from the keyboard, which clicks without a press,
    // gives the focus back, unless it moved the focus itself, such as
    // to a dialog.
    function return_focus(event: MouseEvent): void {
        const {anchor, message_actions} = props;
        flush();
        if (
            event.detail === 0 &&
            (document.activeElement === null || document.activeElement === document.body)
        ) {
            message_actions.return_focus(anchor);
        }
    }

    return (
        <Portal>
            <div
                ref={(element) => {
                    popover = element;
                }}
                class="message-menu"
                data-message-id={props.message.id}
                onKeyDown={on_keydown}
                onClick={return_focus}
            >
                {/* A new view, such as a question, places and
                    focuses itself again. */}
                <Show when={props.view} keyed>
                    {(view) => {
                        onSettled(focus_first);
                        return (
                            <MenuContent
                                message={props.message}
                                view={view}
                                message_actions={props.message_actions}
                            />
                        );
                    }}
                </Show>
            </div>
        </Portal>
    );
}

// The emoji the picker names, by its name or an alias.
export function find_emoji(data: EmojiData | undefined, name: string): EmojiDict | undefined {
    if (data === undefined) {
        return undefined;
    }
    const emoji = data.emojis_by_name.get(name);
    if (emoji !== undefined) {
        return emoji;
    }
    return data.emojis_by_name.values().find((candidate) => candidate.aliases.includes(name));
}

function ReactionPicker(props: {
    message_id: number;
    anchor: HTMLElement;
    message_actions: MessageActions;
}): JSX.Element {
    const {state} = use_app();
    const emoji_data = use_emoji_data(state);
    // As the web app's reaction picker, the emoji the user already
    // reacted with are marked, and update as the user picks.
    const reacted_keys = createMemo(
        () =>
            new Set(
                (state.messages[props.message_id]?.reactions ?? [])
                    .filter((reaction) => reaction.user_id === state.current_user_id)
                    .map((reaction) => `${reaction.reaction_type},${reaction.emoji_code}`),
            ),
    );
    const has_reacted = (emoji: EmojiDict): boolean => {
        const {reaction_type, emoji_code} = emoji_reaction_details(emoji);
        return reacted_keys().has(`${reaction_type},${emoji_code}`);
    };
    let popover: HTMLDivElement | undefined;
    const close = (focus_anchor: boolean): void => {
        props.message_actions.close_reaction_picker();
        if (focus_anchor) {
            props.message_actions.return_focus(props.anchor);
        }
    };
    let pressing = false;
    const on_pointerdown = (): void => {
        pressing = true;
        setTimeout(() => {
            pressing = false;
        }, 0);
    };
    onSettled(() => {
        window.addEventListener("pointerdown", on_pointerdown, {capture: true});
        return () => {
            window.removeEventListener("pointerdown", on_pointerdown, true);
        };
    });
    follow_anchor({
        get_popover: () => popover,
        get_anchor: () => props.anchor,
        place(element) {
            place(element, props.anchor);
        },
        close() {
            close(false);
        },
    });
    onCleanup(() => {
        if (popover !== undefined) {
            end_popover(popover);
        }
    });
    return (
        <Portal>
            <div
                ref={(element) => {
                    popover = element;
                    queueMicrotask(() => {
                        place_popover(element, () => {
                            place(element, props.anchor);
                        });
                    });
                }}
                class="message-reaction-picker"
            >
                <EmojiPicker
                    on_select={(emoji_name, keep_open) => {
                        const emoji = find_emoji(emoji_data(), emoji_name);
                        if (!keep_open) {
                            close(true);
                        }
                        if (emoji !== undefined) {
                            props.message_actions.toggle_reaction(
                                props.message_id,
                                emoji_reaction_details(emoji),
                            );
                        }
                    }}
                    is_selected={has_reacted}
                    // Escape returns to the control; a press leaves
                    // the focus where it goes.
                    on_close={() => {
                        close(!pressing);
                    }}
                />
            </div>
        </Portal>
    );
}

// The feed's open popover, if any. The root is the feed, whose rows
// the popovers open by.
export function MessagePopovers(props: {
    message_actions: MessageActions;
    root: () => HTMLElement | undefined;
}): JSX.Element {
    const {state} = use_app();
    const menu = createMemo(() => {
        const current = props.message_actions.menu();
        const message = current === undefined ? undefined : state.messages[current.message_id];
        const anchor =
            current === undefined
                ? undefined
                : find_anchor(
                      props.root(),
                      current.message_id,
                      current.anchor,
                      ".message-control-menu",
                  );
        return current === undefined || message === undefined || anchor === undefined
            ? undefined
            : {message, view: current.view, anchor, point: current.point};
    });
    const picker = createMemo(() => {
        const current = props.message_actions.reaction_picker();
        const anchor =
            current === undefined
                ? undefined
                : find_anchor(
                      props.root(),
                      current.message_id,
                      current.anchor,
                      ".message-control-react, .message-control-menu",
                  );
        return current === undefined || anchor === undefined
            ? undefined
            : {message_id: current.message_id, anchor};
    });
    return (
        <>
            <Show when={menu()?.message.id} keyed>
                {(_id) => (
                    <Show when={menu()}>
                        {(current) => (
                            <MessageMenu
                                message={current().message}
                                view={current().view}
                                anchor={current().anchor}
                                point={current().point}
                                message_actions={props.message_actions}
                            />
                        )}
                    </Show>
                )}
            </Show>
            <Show when={picker()?.message_id} keyed>
                {(_id) => (
                    <Show when={picker()}>
                        {(current) => (
                            <ReactionPicker
                                message_id={current().message_id}
                                anchor={current().anchor}
                                message_actions={props.message_actions}
                            />
                        )}
                    </Show>
                )}
            </Show>
        </>
    );
}
