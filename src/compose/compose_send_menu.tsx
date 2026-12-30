// The hint before the Send button for the key that sends, and the three
// dots after that button, with a menu to schedule the message and to
// switch the enter_sends setting, as in zulip/zulip's
// send_later_popover.hbs (Apache-2.0).

import type {JSX} from "@solidjs/web";
import {Portal} from "@solidjs/web";
import {Show, createSignal, flush} from "solid-js";

import {IconButton} from "../controls/icon_button.tsx";
import {$t} from "../i18n.ts";
import {MoreVerticalIcon} from "../icons.tsx";
import type {PopoverAnchor} from "../popovers/popover.tsx";
import {Popover, focus_first_item} from "../popovers/popover.tsx";
import type {ScheduleChoice} from "../scheduled_messages/schedule_options.tsx";
import {SendLaterPages} from "../scheduled_messages/schedule_options.tsx";

import type {SendMenuSchedule} from "./send_menu_main_page.tsx";
import {SendMenuMainPage, modifier_enter} from "./send_menu_main_page.tsx";
import "./compose_send_menu.css";

export function EnterSendsMenu(props: {
    enter_sends: boolean;
    is_mac: boolean;
    on_change: (enter_sends: boolean) => void;
    schedule?: SendMenuSchedule;
    // Keeps the message as a draft and empties the box, while it has
    // a message to keep.
    on_new_message?: (() => void) | undefined;
    // The number of drafts to the box's recipient, where the box itself
    // has no room for the link to them.
    draft_count?: number | undefined;
}): JSX.Element {
    const [anchor, set_anchor] = createSignal<PopoverAnchor | undefined>(undefined);
    const [is_scheduling, set_is_scheduling] = createSignal(false);
    let button: HTMLButtonElement | undefined;
    let page_element: HTMLDivElement | undefined;

    function open_menu(): void {
        set_is_scheduling(false);
        set_anchor(button);
    }

    function close_menu(): void {
        set_anchor(undefined);
    }

    function choose(enter_sends: boolean): void {
        if (enter_sends !== props.enter_sends) {
            props.on_change(enter_sends);
        }
    }

    function schedule(choice: ScheduleChoice): void {
        close_menu();
        props.schedule?.on_schedule(choice);
    }

    // As the web app's open_schedule_message_menu, what is wrong with the
    // message shows before the user chooses a time.
    function choose_time(): void {
        if (props.schedule?.can_schedule() === true) {
            set_is_scheduling(true);
            flush();
            focus_first_item(() => page_element);
        } else {
            close_menu();
        }
    }

    function schedule_for(timestamp: number): void {
        schedule({timestamp, below_minimum: false});
    }

    function start_new_message(): void {
        close_menu();
        props.on_new_message?.();
    }

    return (
        <>
            <span class="compose-send-hint">
                {$t(
                    {defaultMessage: "Press {shortcut} to send"},
                    {shortcut: props.enter_sends ? "Enter" : modifier_enter(props.is_mac)},
                )}
            </span>
            <div class="compose-send-menu">
                <IconButton
                    ref={(element) => {
                        button = element;
                    }}
                    class="compose-send-options"
                    label={$t({defaultMessage: "Send options"})}
                    icon={MoreVerticalIcon}
                    size="bar"
                    aria-haspopup="menu"
                    aria-expanded={anchor() === undefined ? "false" : "true"}
                    onClick={() => {
                        if (anchor() === undefined) {
                            open_menu();
                        } else {
                            close_menu();
                        }
                    }}
                />
                {/* Keyed, since what an item does may take the menu away before
                    it closes itself. */}
                <Show when={anchor()} keyed>
                    {(current) => (
                        // Out of the message box, whose keys send.
                        <Portal>
                            <Popover
                                anchor={current}
                                placement="bottom-end"
                                label={
                                    is_scheduling()
                                        ? $t({defaultMessage: "Send later"})
                                        : $t({defaultMessage: "Send options"})
                                }
                                role={is_scheduling() ? "dialog" : "menu"}
                                class="compose-send-menu-list"
                                on_close={close_menu}
                            >
                                <div
                                    ref={(element) => {
                                        page_element = element;
                                    }}
                                    class="compose-send-menu-page"
                                >
                                    <Show
                                        when={is_scheduling()}
                                        fallback={
                                            <SendMenuMainPage
                                                enter_sends={props.enter_sends}
                                                is_mac={props.is_mac}
                                                on_choose_enter_sends={choose}
                                                schedule={props.schedule}
                                                on_choose_time={choose_time}
                                                on_schedule_for={schedule_for}
                                                on_new_message={
                                                    props.on_new_message === undefined
                                                        ? undefined
                                                        : start_new_message
                                                }
                                                draft_count={props.draft_count}
                                            />
                                        }
                                    >
                                        <SendLaterPages
                                            heading={$t({defaultMessage: "Send later"})}
                                            twenty_four_hour_time={
                                                props.schedule?.twenty_four_hour_time === true
                                            }
                                            submit_label_at={(time) =>
                                                $t({defaultMessage: "Send {time}"}, {time})
                                            }
                                            on_choose={schedule}
                                            reader_times={props.schedule?.reader_times}
                                        >
                                            <Show when={props.schedule?.without_files}>
                                                {(words) => (
                                                    <p class="send-later-note">{words()}</p>
                                                )}
                                            </Show>
                                        </SendLaterPages>
                                    </Show>
                                </div>
                            </Popover>
                        </Portal>
                    )}
                </Show>
            </div>
        </>
    );
}
