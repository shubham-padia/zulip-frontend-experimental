// What the scheduled messages view and the reminders view share: the
// cards of what the server is to send later, and the list they are in.

import "./scheduled_messages.css";

import type {JSX} from "@solidjs/web";
import {Show, createMemo, merge, omit, onSettled} from "solid-js";

import {IconButton} from "../controls/icon_button.tsx";
import type {IconComponent} from "../icons.tsx";
import {CircleAlertIcon, TrashIcon} from "../icons.tsx";
import {is_touch_screen} from "../layout/media_query.ts";
import {
    format_exact_time,
    format_message_time,
    format_recipient_date,
} from "../message_feed/time_format.ts";
import {RenderedContent} from "../rendered_markdown/rendered_content.tsx";
import {use_app} from "../state/app_context.ts";
import {is_click_in_message, scroll_to_rest_of_card} from "../views/card_list.ts";
import {use_card_view_hotkeys} from "../views/card_view_hotkeys.ts";
import {EmptyState} from "../views/empty_state.tsx";
import {
    focus_first_row,
    focus_row,
    grid_key_of,
    handle_view_keydown,
    navigable_rows,
} from "../views/grid_navigation.ts";
import {LearnMoreStep} from "../views/next_steps.tsx";
import {UnsentMessage} from "../views/unsent_message.tsx";
import {use_view_arrow_focus} from "../views/view_tab_focus.ts";

// The focus moves on from a card that is deleted to the next one, or
// back to the one before when it was the last, as in the web app's
// overlays.
function move_focus_off_card(card: HTMLElement): void {
    const view = card.closest<HTMLElement>(".send-later-view");
    if (view === null || !card.contains(document.activeElement)) {
        return;
    }
    const cards = navigable_rows(view);
    const index = cards.indexOf(card);
    const next = cards[index + 1] ?? cards[index - 1];
    if (next !== undefined) {
        focus_row(next);
    }
}

// Takes the attributes of the card's element too, such as its id.
export function SendLaterCard(
    props: {
        // The header, with the day at its end.
        header: (date: JSX.Element) => JSX.Element;
        today: Date;
        sender_id: number | undefined;
        sender_name?: string;
        // Why it was not sent, if it failed.
        failure: string | undefined;
        scheduled_delivery_timestamp: number;
        rendered_content: string;
        // The attributes of the message, which takes the focus.
        body: JSX.HTMLAttributes<HTMLDivElement> & {"data-nav-col": string};
        // What a click or Enter on the card does, if it can be opened.
        // Both of these say whether it was done.
        on_open?: () => Promise<boolean>;
        delete_label: string;
        on_delete: () => Promise<boolean>;
    } & Omit<JSX.HTMLAttributes<HTMLElement>, "children" | "onKeyDown">,
): JSX.Element {
    const {state} = use_app();
    const date = createMemo(() =>
        format_recipient_date(props.scheduled_delivery_timestamp, props.today, false),
    );
    const attributes = omit(
        props,
        "header",
        "today",
        "sender_id",
        "sender_name",
        "failure",
        "scheduled_delivery_timestamp",
        "rendered_content",
        "body",
        "on_open",
        "delete_label",
        "on_delete",
        "class",
    );
    let card: HTMLElement | undefined;
    let body: HTMLElement | undefined;
    // Opening and deleting both remove the card. A second click while
    // the server is asked would only fail.
    let is_leaving = false;
    async function leave(action: () => Promise<boolean>): Promise<void> {
        if (is_leaving) {
            return;
        }
        is_leaving = true;
        is_leaving = await action();
    }
    function open_card(): void {
        if (props.on_open !== undefined) {
            void leave(props.on_open);
        }
    }
    function delete_card(): void {
        move_focus_off_card(card!);
        void leave(props.on_delete);
    }
    return (
        <article
            {...attributes}
            ref={(element) => {
                card = element;
            }}
            class={[
                "recipient-block unsent-message-card scheduled-message",
                {"scheduled-message-opens": props.on_open !== undefined},
                props.class,
            ]}
            data-nav-row=""
            onClick={(event) => {
                if (props.on_open !== undefined && !is_click_in_message(event)) {
                    // The click has done its work, and does not also
                    // close the compose box.
                    event.preventDefault();
                    open_card();
                }
            }}
            onKeyDown={(event) => {
                // The keys are for the message itself, not for its
                // links and buttons.
                if (event.target !== body) {
                    return;
                }
                if (event.key === "Enter" && props.on_open !== undefined) {
                    event.preventDefault();
                    open_card();
                } else if (
                    (event.key === "Delete" || event.key === "Backspace") &&
                    !event.altKey &&
                    !event.ctrlKey &&
                    !event.metaKey
                ) {
                    event.preventDefault();
                    delete_card();
                }
            }}
        >
            {props.header(
                <>
                    <Show when={props.failure}>
                        {(failure) => (
                            <span
                                class="scheduled-message-failed"
                                role="img"
                                data-tooltip={failure()}
                                aria-label={failure()}
                            >
                                <CircleAlertIcon class="scheduled-message-failed-icon" />
                            </span>
                        )}
                    </Show>
                    <span class="scheduled-message-date" data-tooltip={date().title}>
                        {date().text}
                    </span>
                </>,
            )}
            <UnsentMessage
                sender_id={props.sender_id}
                {...(props.sender_name === undefined ? {} : {sender_name: props.sender_name})}
                time={
                    <time
                        class="scheduled-message-time"
                        datetime={new Date(props.scheduled_delivery_timestamp * 1000).toISOString()}
                        data-tooltip={format_exact_time(
                            props.scheduled_delivery_timestamp,
                            state.user_settings.twenty_four_hour_time,
                        )}
                    >
                        {format_message_time(
                            props.scheduled_delivery_timestamp,
                            state.user_settings.twenty_four_hour_time,
                        )}
                    </time>
                }
                controls={
                    <IconButton
                        class="scheduled-message-delete"
                        label={props.delete_label}
                        icon={TrashIcon}
                        size="bar"
                        tone="danger"
                        data-nav-col="delete"
                        data-tooltip-hotkey="Backspace"
                        onClick={delete_card}
                    />
                }
            >
                <div
                    {...merge({tabindex: 0}, props.body)}
                    ref={(element) => {
                        body = element;
                    }}
                    class={["scheduled-message-body", props.body.class]}
                    data-nav-default=""
                >
                    <RenderedContent
                        class="scheduled-message-content"
                        message={{
                            content: props.rendered_content,
                            is_stream_wildcard_mentioned: false,
                            is_topic_wildcard_mentioned: false,
                        }}
                    />
                </div>
            </UnsentMessage>
        </article>
    );
}

export function SendLaterView(props: {
    class: string;
    is_empty: boolean;
    icon: IconComponent;
    empty_title: string;
    // The help center's article about what the view lists.
    help_path: string;
    // Above the list.
    hint?: JSX.Element;
    // The card that has focus when the view opens, if not the first.
    first_card?: (view: HTMLElement) => HTMLElement | null;
    // The cards.
    children: JSX.Element;
}): JSX.Element {
    let view: HTMLDivElement | undefined;

    use_card_view_hotkeys();
    use_view_arrow_focus(() => view);

    // As Zulip, a card has focus from the start, for the keyboard.
    onSettled(() => {
        const element = view!;
        const card = props.first_card?.(element);
        if (card !== null && card !== undefined) {
            focus_row(card);
        } else if (!is_touch_screen()) {
            focus_first_row(element);
        }
    });

    return (
        <div
            ref={(element) => {
                view = element;
            }}
            class={["view-page message-feed-cards send-later-view", props.class]}
            onKeyDown={(event) => {
                if (view === undefined) {
                    return;
                }
                const card = event.target.closest<HTMLElement>("[data-nav-row]");
                if (card !== null && scroll_to_rest_of_card(card, grid_key_of(event))) {
                    event.preventDefault();
                    return;
                }
                handle_view_keydown(event, view);
            }}
        >
            <Show
                when={!props.is_empty}
                fallback={
                    <EmptyState icon={props.icon} title={props.empty_title}>
                        <LearnMoreStep path={props.help_path} />
                    </EmptyState>
                }
            >
                <div class="unsent-messages">
                    {props.hint}
                    {props.children}
                </div>
            </Show>
        </div>
    );
}
