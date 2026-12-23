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

import {trap_tab} from "../focus_trap.ts";
import {$t} from "../i18n.ts";
import {message_condense} from "../message_feed/condense.ts";
import {MenuHotkey, PopoverMenuSeparator} from "../popovers/popover.tsx";
import {PopoverConfirm} from "../popovers/popover_confirm.tsx";
import {end_popover, focus_popover, place_popover} from "../popovers/popover_sheet.ts";
import {RemindMenu} from "../reminders/remind_menu.tsx";
import {use_app} from "../state/app_context.ts";
import type {Message} from "../state/types.ts";

import type {MenuPoint, MenuView, MessageActions} from "./message_actions.ts";
import {hides_first_control} from "./message_controls.tsx";
import {menu_items} from "./message_menu_items.tsx";
import {EDGE, ReactionPicker, follow_anchor, place} from "./reaction_picker.tsx";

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

function menu_buttons(menu: HTMLElement): HTMLElement[] {
    return [
        ...menu.querySelectorAll<HTMLElement>(
            ":scope [role=menuitem], :scope .popover-confirm button",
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
                    {/* Kept by position: a change to the message, such as an
                        edit, builds the groups anew, and must not take the
                        focused item away. */}
                    <For each={groups()} keyed={false}>
                        {(group, index) => (
                            <>
                                <Show when={index > 0}>
                                    <PopoverMenuSeparator />
                                </Show>
                                <For each={group()} keyed={(item) => item.key}>
                                    {(item) => (
                                        <button
                                            type="button"
                                            role="menuitem"
                                            class={[
                                                "popover-menu-item",
                                                `message-menu-${item().key}`,
                                                {
                                                    "popover-menu-item-danger":
                                                        item().danger === true,
                                                },
                                            ]}
                                            onClick={() => {
                                                item().run();
                                            }}
                                        >
                                            {item().icon({class: "popover-menu-item-icon"})}
                                            <span class="popover-menu-item-label">
                                                {item().label}
                                            </span>
                                            <Show when={item().hotkey}>
                                                {(keys) => <MenuHotkey keys={keys()} />}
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
                <PopoverConfirm
                    question={$t({defaultMessage: "Delete message?"})}
                    detail={$t({
                        defaultMessage: "Deleting a message permanently removes it for everyone.",
                    })}
                    help_url="/help/delete-a-message#delete-a-message-completely"
                    confirm_label={$t({defaultMessage: "Delete"})}
                    danger
                    on_cancel={() => {
                        props.message_actions.close_menu();
                    }}
                    on_confirm={() => {
                        props.message_actions.delete_message(props.message.id);
                    }}
                />
            </Match>
            <Match when={props.view.kind === "confirm_unread" ? props.view : undefined}>
                {(view) => (
                    <PopoverConfirm
                        question={
                            view().count === undefined
                                ? $t({defaultMessage: "Mark messages as unread?"})
                                : $t(
                                      {defaultMessage: "Mark {display_count} messages as unread?"},
                                      {display_count: view().count},
                                  )
                        }
                        detail={$t({
                            defaultMessage: "Messages in multiple conversations may be affected.",
                        })}
                        confirm_label={$t({defaultMessage: "Confirm"})}
                        on_cancel={() => {
                            props.message_actions.close_menu();
                        }}
                        on_confirm={() => {
                            props.message_actions.confirm_mark_as_unread(props.message.id);
                        }}
                    />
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
    let focus_opener: (() => void) | undefined;
    // Before the item acts, which can close the menu for good, and its
    // props with it.
    function note_opener(): void {
        const {anchor, message_actions} = props;
        focus_opener = () => {
            message_actions.return_focus(anchor);
        };
    }
    function return_focus(event: MouseEvent): void {
        flush();
        if (
            event.detail === 0 &&
            (document.activeElement === null || document.activeElement === document.body)
        ) {
            focus_opener?.();
        }
    }

    return (
        <Portal>
            <div
                ref={(element) => {
                    popover = element;
                    element.addEventListener("click", note_opener, {capture: true});
                }}
                class="popover-menu message-menu"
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
                      hides_first_control()
                          ? ".message-control-menu"
                          : ".message-control-react, .message-control-menu",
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
