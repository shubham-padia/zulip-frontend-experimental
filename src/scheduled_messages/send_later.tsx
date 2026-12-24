// What the scheduled messages view and the reminders view share: the
// cards of what the server is to send later, and the list they are in.

import "./scheduled_messages.css";

import type {JSX} from "@solidjs/web";
import {Show, merge, omit, onSettled} from "solid-js";

import {IconButton} from "../controls/icon_button.tsx";
import {$t} from "../i18n.ts";
import {CircleAlertIcon, TrashIcon} from "../icons.tsx";
import {is_touch_screen} from "../layout/media_query.ts";
import {RenderedContent} from "../rendered_markdown/rendered_content.tsx";
import {use_app} from "../state/app_context.ts";
import {scroll_to_rest_of_card} from "../views/card_list.ts";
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

import {format_send_at_time} from "./scheduled_messages_data.ts";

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
        // The header, with the time at its end.
        header: (time: JSX.Element) => JSX.Element;
        sender_id: number | undefined;
        sender_name?: string;
        // Why it was not sent, if it failed.
        failure: string | undefined;
        scheduled_delivery_timestamp: number;
        rendered_content: string;
        // The attributes of the message, which takes the focus.
        body: JSX.HTMLAttributes<HTMLDivElement> & {"data-nav-col": string};
        delete_label: string;
        on_delete: () => void;
    } & Omit<JSX.HTMLAttributes<HTMLElement>, "children" | "onKeyDown">,
): JSX.Element {
    const {state} = use_app();
    const attributes = omit(
        props,
        "header",
        "sender_id",
        "sender_name",
        "failure",
        "scheduled_delivery_timestamp",
        "rendered_content",
        "body",
        "delete_label",
        "on_delete",
        "class",
    );
    let card: HTMLElement | undefined;
    function delete_card(): void {
        move_focus_off_card(card!);
        props.on_delete();
    }
    return (
        <article
            {...attributes}
            ref={(element) => {
                card = element;
            }}
            class={["recipient-block unsent-message-card scheduled-message", props.class]}
            data-nav-row=""
            onKeyDown={(event) => {
                if (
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
                    <time
                        class="scheduled-message-time"
                        datetime={new Date(props.scheduled_delivery_timestamp * 1000).toISOString()}
                    >
                        {format_send_at_time(
                            props.scheduled_delivery_timestamp,
                            state.user_settings.twenty_four_hour_time,
                        )}
                    </time>
                </>,
            )}
            <UnsentMessage
                sender_id={props.sender_id}
                {...(props.sender_name === undefined ? {} : {sender_name: props.sender_name})}
                controls={
                    <IconButton
                        class="scheduled-message-delete"
                        label={$t({defaultMessage: "Delete"})}
                        tooltip={props.delete_label}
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
                    <EmptyState title={props.empty_title}>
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
