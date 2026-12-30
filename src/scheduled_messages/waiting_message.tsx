// A card above the compose box for the message that was just
// scheduled: when it goes out, what it says, and ways to change the
// time and to take it back, in place of zulip/zulip's
// success_message_scheduled_banner.hbs (Apache-2.0).

import "./waiting_message.css";

import type {JSX} from "@solidjs/web";
import {Portal} from "@solidjs/web";
import {Show, createEffect, createSignal, createUniqueId} from "solid-js";

import {Button} from "../controls/button.tsx";
import {IconButton} from "../controls/icon_button.tsx";
import {time_format_options} from "../dates.ts";
import {$t, intl} from "../i18n.ts";
import {CloseIcon} from "../icons.tsx";
import {Popover} from "../popovers/popover.tsx";
import {use_app} from "../state/app_context.ts";
import type {ScheduledMessage} from "../state/types.ts";

import {ReaderTimes} from "./reader_times.tsx";
import type {ScheduleChoice} from "./schedule_options.tsx";
import {MinimumDelayNote, SendLaterPages} from "./schedule_options.tsx";
import {scheduled_message_recipient} from "./scheduled_messages_data.ts";

export type WaitingMessageInfo = {
    // As it was scheduled, until the server's event brings it.
    message: ScheduledMessage;
    // Whether the user picked a time sooner than the server allows, so
    // that it was moved later.
    below_minimum: boolean;
};

function is_same_month(a: Date, b: Date): boolean {
    return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth();
}

// The message as text, without the marks of its Markdown. An image
// alone leaves no text.
function text_of(message: ScheduledMessage): string {
    const {body} = new DOMParser().parseFromString(message.rendered_content, "text/html");
    // Math is there three times. Its TeX is what reads as text.
    for (const math of body.querySelectorAll(":scope .katex")) {
        math.replaceWith(math.querySelector(":scope annotation")?.textContent ?? "");
    }
    const text = body.textContent.trim();
    return text === "" ? message.content : text;
}

// The day as on a page of a calendar: "Fri 18" this month, and
// "Jan 12" in another.
function DayTile(props: {time: Date}): JSX.Element {
    return (
        <span
            class="waiting-message-day"
            role="img"
            aria-label={intl.formatDate(props.time, {
                weekday: "long",
                day: "numeric",
                month: "long",
                year: "numeric",
            })}
        >
            <span class="waiting-message-day-name">
                {intl.formatDate(
                    props.time,
                    is_same_month(new Date(), props.time) ? {weekday: "short"} : {month: "short"},
                )}
            </span>
            {intl.formatDate(props.time, {day: "numeric"})}
        </span>
    );
}

export function WaitingMessage(props: {
    waiting: WaitingMessageInfo;
    on_change: (choice: ScheduleChoice) => void;
    on_cancel: () => void;
    // Whether the focus was in the card, and goes with it.
    on_close: (had_focus: boolean) => void;
}): JSX.Element {
    const {state} = use_app();
    const [anchor, set_anchor] = createSignal<HTMLElement | undefined>(undefined);
    const title_id = createUniqueId();
    let card: HTMLDivElement | undefined;
    let change_button: HTMLButtonElement | undefined;

    const message = (): ScheduledMessage => {
        const {message: scheduled} = props.waiting;
        return state.scheduled_messages[scheduled.scheduled_message_id] ?? scheduled;
    };
    const time = (): Date => new Date(message().scheduled_delivery_timestamp * 1000);
    const twenty_four_hour_time = (): boolean => state.user_settings.twenty_four_hour_time;

    // As the web app's banner, it goes once its message is sent, or
    // deleted from the scheduled messages view. One that failed no
    // longer goes out, which the line above the box is about.
    createEffect(
        () => {
            const id = props.waiting.message.scheduled_message_id;
            const scheduled = state.scheduled_messages[id];
            return {
                id,
                waits: scheduled !== undefined && !scheduled.failed,
                is_menu_open: anchor() !== undefined,
            };
        },
        (current, earlier) => {
            if (earlier?.id === current.id && earlier.waits && !current.waits) {
                props.on_close(
                    current.is_menu_open || card?.contains(document.activeElement) === true,
                );
            }
        },
    );

    return (
        <div
            ref={(element) => {
                card = element;
            }}
            class="waiting-message"
            role="status"
        >
            <DayTile time={time()} />
            <div class="waiting-message-text">
                <div id={title_id} class="waiting-message-title">
                    {$t(
                        {defaultMessage: "Goes out at {time}"},
                        {
                            time: intl.formatTime(
                                time(),
                                time_format_options(twenty_four_hour_time()),
                            ),
                        },
                    )}
                </div>
                <div dir="auto" class="waiting-message-content">
                    {text_of(message())}
                </div>
                <Show when={props.waiting.below_minimum}>
                    <MinimumDelayNote />
                </Show>
            </div>
            <div class="waiting-message-actions">
                <Button
                    ref={(element: HTMLButtonElement) => {
                        change_button = element;
                    }}
                    variant="plain"
                    size="small"
                    class="waiting-message-change"
                    aria-describedby={title_id}
                    aria-haspopup="dialog"
                    aria-expanded={anchor() === undefined ? "false" : "true"}
                    onClick={() => {
                        set_anchor((current) =>
                            current === undefined ? change_button : undefined,
                        );
                    }}
                >
                    {$t({defaultMessage: "Change"})}
                </Button>
                <Button
                    variant="plain"
                    size="small"
                    class="waiting-message-cancel"
                    aria-describedby={title_id}
                    onClick={() => {
                        props.on_cancel();
                    }}
                >
                    {$t({defaultMessage: "Cancel"})}
                </Button>
            </div>
            <IconButton
                class="waiting-message-dismiss"
                label={$t({defaultMessage: "Dismiss"})}
                icon={CloseIcon}
                size="small"
                onClick={() => {
                    props.on_close(true);
                }}
            />
            <Show when={anchor()} keyed>
                {(current) => (
                    <Portal>
                        <Popover
                            anchor={current}
                            placement="bottom-end"
                            label={$t({defaultMessage: "Send later"})}
                            role="dialog"
                            class="waiting-message-times"
                            on_close={() => {
                                set_anchor(undefined);
                            }}
                        >
                            <SendLaterPages
                                heading={$t({defaultMessage: "Send later"})}
                                initial={time()}
                                twenty_four_hour_time={twenty_four_hour_time()}
                                reader_times={(new_time) => (
                                    <ReaderTimes
                                        recipient={scheduled_message_recipient(message())}
                                        time={new_time()}
                                    />
                                )}
                                submit_label_at={(send_later_time) =>
                                    $t({defaultMessage: "Send {time}"}, {time: send_later_time})
                                }
                                on_choose={(choice) => {
                                    set_anchor(undefined);
                                    change_button?.focus();
                                    props.on_change(choice);
                                }}
                            />
                        </Popover>
                    </Portal>
                )}
            </Show>
        </div>
    );
}
