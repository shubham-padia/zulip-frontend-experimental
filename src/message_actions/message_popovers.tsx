// The popovers of a message: the message actions menu, as Zulip's
// message_actions_popover.ts with the items of popover_menus_data.ts,
// and the emoji picker for adding a reaction, as its
// emoji_picker.ts. Each opens by the control it opened from, else by
// the message, moves with it when the feed scrolls, and closes on
// Escape, a press outside or once the message is out of view.

import "./message_actions.css";
import type {JSX} from "@solidjs/web";
import {Portal} from "@solidjs/web";
import {For, Match, Show, Switch, createEffect, createMemo, flush, untrack} from "solid-js";

import {has_mac_keyboard} from "../compose/compose_textarea.ts";
import {is_typing_target} from "../hotkeys/hotkey_dispatcher.ts";
import {hotkey_name} from "../hotkeys/hotkey_name.ts";
import {$t} from "../i18n.ts";
import {create_media_query} from "../layout/media_query.ts";
import {message_condense} from "../message_feed/condense.ts";
import type {PopoverAnchor} from "../popovers/popover.tsx";
import {Popover, PopoverMenuSeparator, focus_first_item} from "../popovers/popover.tsx";
import {PopoverConfirm} from "../popovers/popover_confirm.tsx";
import {RemindMenu} from "../reminders/remind_menu.tsx";
import {use_app} from "../state/app_context.ts";
import type {Message} from "../state/types.ts";

import {ForwardSheet} from "./forward_sheet.tsx";
import type {MenuPoint, MenuView, MessageActions} from "./message_actions.ts";
import {shows_readers} from "./message_actions.ts";
import {hides_first_control} from "./message_controls.tsx";
import {MessageMenuItem} from "./message_menu_item.tsx";
import {menu_items} from "./message_menu_items.tsx";
import {MessageSheet} from "./message_sheet.tsx";
import {ReactionPicker} from "./reaction_picker.tsx";
import {ReportMenu} from "./report_menu.tsx";

// Where popovers are sheets, as in popover_sheet.ts.
const PHONE_QUERY = "(width < 768px)";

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

function MenuContent(props: {
    message: Message;
    view: MenuView;
    // What the menu opened by.
    anchor: PopoverAnchor;
    message_actions: MessageActions;
}): JSX.Element {
    const app = use_app();
    const condense = message_condense(app);
    const groups = createMemo(() =>
        menu_items(props.message, app.state, props.message_actions, condense),
    );
    const is_phone = create_media_query(() => PHONE_QUERY);
    return (
        <Switch>
            <Match when={props.view.kind === "items" && is_phone()}>
                <MessageSheet
                    message={props.message}
                    groups={groups()}
                    anchor={props.anchor}
                    message_actions={props.message_actions}
                />
            </Match>
            <Match when={props.view.kind === "items"}>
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
                                    <MessageMenuItem
                                        item={item()}
                                        message={props.message}
                                        message_actions={props.message_actions}
                                        anchor={props.anchor}
                                        hotkey={item().hotkey}
                                        danger={item().danger === true}
                                    />
                                )}
                            </For>
                        </>
                    )}
                </For>
            </Match>
            <Match when={props.view.kind === "remind"}>
                <RemindMenu message_id={props.message.id} message_actions={props.message_actions} />
            </Match>
            <Match when={props.view.kind === "report"}>
                <ReportMenu message={props.message} message_actions={props.message_actions} />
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
    // Constants, for after an item closed the menu and its props are
    // gone.
    const control = untrack(() => props.anchor);
    const message_actions = untrack(() => props.message_actions);
    // The menu moves with the row, as the controls slide in as the
    // pointer comes over it.
    const row = (): HTMLElement =>
        props.anchor.closest<HTMLElement>(".message-row") ?? props.anchor;
    // Where the point is in the row.
    const offset = untrack(() => {
        const corner = row().getBoundingClientRect();
        return props.point === undefined
            ? undefined
            : {x: props.point.x - corner.left, y: props.point.y - corner.top};
    });
    const anchor = createMemo((): PopoverAnchor =>
        offset === undefined ? props.anchor : {element: row(), ...offset},
    );
    let content: HTMLDivElement | undefined;

    // A new page of the menu focuses its first control, as the menu
    // did. Showing who has read the message is no new page.
    const view_kind = createMemo(() => props.view.kind);
    createEffect(
        view_kind,
        (kind) => {
            if (kind === "remind") {
                // As the web app, the reminder's note comes first.
                const note = content?.querySelector<HTMLElement>(
                    ":scope .remind-menu-note textarea",
                );
                if (note !== null && note !== undefined) {
                    note.focus();
                    return;
                }
            }
            focus_first_item(() => content);
        },
        {defer: true},
    );

    // An item chosen from the keyboard gives the focus back, unless it
    // moved the focus itself, such as to a dialog, or the menu now asks
    // a question.
    function return_focus(by_keyboard: boolean): void {
        flush();
        if (
            by_keyboard &&
            message_actions.menu() === undefined &&
            (document.activeElement === null || document.activeElement === document.body)
        ) {
            message_actions.return_focus(control);
        }
    }

    return (
        <Portal>
            <Popover
                anchor={anchor()}
                placement={offset === undefined ? "bottom-end" : "bottom-start"}
                label={$t({defaultMessage: "Message actions"})}
                role={props.view.kind === "items" ? "menu" : "dialog"}
                class="message-menu"
                return_focus={return_focus}
                closes_on_key={(event) =>
                    // As in the web app, Shift+V closes what it opened.
                    shows_readers(message_actions) &&
                    !is_typing_target(event.target) &&
                    hotkey_name(event, has_mac_keyboard()) === "Shift+V"
                }
                on_close={(reason) => {
                    // What an item does closes the menu, or shows a
                    // question in it.
                    if (reason !== "item") {
                        message_actions.close_menu();
                    }
                }}
            >
                <div
                    ref={(element) => {
                        content = element;
                    }}
                    class="message-menu-content"
                    data-message-id={props.message.id}
                >
                    <MenuContent
                        message={props.message}
                        view={props.view}
                        anchor={anchor()}
                        message_actions={props.message_actions}
                    />
                </div>
            </Popover>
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
            <Show when={props.message_actions.forwarding()} keyed>
                {(forwarded) => (
                    <Show when={props.root()}>
                        {(root) => (
                            <ForwardSheet
                                forwarded={forwarded}
                                anchor={root()}
                                message_actions={props.message_actions}
                            />
                        )}
                    </Show>
                )}
            </Show>
        </>
    );
}
