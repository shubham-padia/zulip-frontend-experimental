// A message that could not be sent, as a draft in its place in the
// conversation: the user can change it, send it again or delete it.

import "./failed_message_card.css";

import type {JSX} from "@solidjs/web";
import {
    Show,
    createEffect,
    createMemo,
    createSignal,
    createUniqueId,
    flush,
    onCleanup,
    onSettled,
    untrack,
} from "solid-js";

import {compose_drafts} from "../compose/compose_drafts.ts";
import {message_length_status} from "../compose/compose_limit.ts";
import {ComposeLimitIndicator} from "../compose/compose_limit_indicator.tsx";
import {has_mac_keyboard, text_direction} from "../compose/compose_textarea.ts";
import {get_message_too_long_for_compose_error} from "../compose/compose_validate.ts";
import {create_compose_typeahead} from "../compose/create_compose_typeahead.tsx";
import {create_uploads} from "../compose/create_uploads.tsx";
import {
    delete_failed_draft,
    failed_message_text,
    find_failed_message_card,
    refusal_text,
    send_failed_draft,
} from "../compose/failed_messages.ts";
import {handle_message_field_key} from "../compose/message_field_events.ts";
import {MessageLayer} from "../compose/message_layer.tsx";
import {create_textarea_tools} from "../compose/textarea_tools.ts";
import {Button} from "../controls/button.tsx";
import {$t} from "../i18n.ts";
import {CircleAlertIcon} from "../icons.tsx";
import {use_edit_field_height} from "../message_actions/edit_field_height.ts";
import {use_app} from "../state/app_context.ts";
import type {Message} from "../state/types.ts";

// Where the user was writing in a card that the feed has just drawn
// anew, as it does when the message above it goes.
let place_in_card:
    {draft_id: string; start: number; end: number; blank_text: string | undefined} | undefined;

export function FailedMessageCard(props: {message: Message; draft_id: string}): JSX.Element {
    const {state, actions} = use_app();
    const drafts = compose_drafts(state);
    const draft = createMemo(() => drafts.watch_all()[props.draft_id]);
    // An empty field, which the draft does not follow, so that it always
    // has something to send.
    const [blank_text, set_blank_text] = createSignal<string | undefined>(undefined);
    const content = (): string => blank_text() ?? draft()?.content ?? "";
    let textarea: HTMLTextAreaElement | undefined;
    let footer: HTMLDivElement | undefined;
    let send_button: HTMLButtonElement | undefined;
    const reason_id = createUniqueId();
    const is_mac = has_mac_keyboard();

    function set_content(text: string): void {
        const current = drafts.get(props.draft_id);
        if (text.trim() === "" || current === undefined) {
            set_blank_text(text);
            return;
        }
        set_blank_text(undefined);
        drafts.edit(props.draft_id, {...current, content: text, updated_at: Date.now()});
    }

    // Its files are chips, as in the message box.
    const uploads = create_uploads({
        get_textarea: () => textarea,
        content,
        set_content,
        is_new_message: false,
        has_chips_for_links: true,
    });

    const field_height = use_edit_field_height({
        message_id: () => untrack(() => props.message.id),
        get_textarea: () => textarea,
    });
    function keep_buttons_in_view(): void {
        if (document.activeElement === textarea) {
            footer?.scrollIntoView({block: "nearest"});
        }
    }
    function fit(): void {
        if (textarea !== undefined) {
            field_height.fit(textarea);
            keep_buttons_in_view();
        }
    }
    // The text of the field, with its chips.
    const shown_text = createMemo(() => uploads.snapshot().text);
    createEffect(shown_text, fit);
    onSettled(() => {
        // The unit tests' jsdom has no fonts.
        if (footer === undefined || !("fonts" in document)) {
            return undefined;
        }
        // It is as wide as the field, whose own height changes here.
        const observer = new ResizeObserver(fit);
        observer.observe(footer);
        // After a reload, the card can show before its font has loaded.
        document.fonts.addEventListener("loadingdone", fit);
        return () => {
            observer.disconnect();
            document.fonts.removeEventListener("loadingdone", fit);
        };
    });
    onCleanup(() => {
        if (textarea === undefined || document.activeElement !== textarea) {
            return;
        }
        place_in_card = {
            draft_id: untrack(() => props.draft_id),
            start: textarea.selectionStart,
            end: textarea.selectionEnd,
            blank_text: untrack(blank_text),
        };
        setTimeout(() => {
            place_in_card = undefined;
        }, 0);
    });
    onSettled(() => {
        if (textarea !== undefined && place_in_card?.draft_id === props.draft_id) {
            const {start, end, blank_text: text} = place_in_card;
            place_in_card = undefined;
            set_blank_text(text);
            textarea.focus({preventScroll: true});
            textarea.setSelectionRange(start, end);
        }
        // As when a phone's keyboard opens.
        const on_resize = (): void => {
            requestAnimationFrame(keep_buttons_in_view);
        };
        window.addEventListener("resize", on_resize);
        return () => {
            window.removeEventListener("resize", on_resize);
        };
    });

    const typeahead = create_compose_typeahead({
        get_textarea: () => textarea,
        set_content(text) {
            set_content(uploads.read_field(text));
        },
        get_context() {
            const {message} = props;
            return message.type === "stream"
                ? {channel_id: message.stream_id, topic: message.topic}
                : {
                      dm_user_ids: message.recipient_ids.filter(
                          (user_id) => user_id !== state.current_user_id,
                      ),
                  };
        },
    });
    const tools = create_textarea_tools({
        get_textarea: () => textarea,
        offer_code_languages: typeahead.offer_code_languages,
    });

    const is_too_long = (): boolean =>
        message_length_status(content(), state.realm.max_message_length).level === "over";
    const reason_not_to_send = createMemo(() =>
        blank_text() !== undefined
            ? $t({defaultMessage: "You have nothing to send!"})
            : is_too_long()
              ? get_message_too_long_for_compose_error(state.realm.max_message_length)
              : undefined,
    );
    const state_text = (): string =>
        draft()?.is_maybe_sent === true
            ? $t({defaultMessage: "This may have been sent. Check before you send it again."})
            : failed_message_text();
    const can_send = (): boolean => reason_not_to_send() === undefined;

    async function send(): Promise<void> {
        if (!can_send()) {
            return;
        }
        const draft_id = untrack(() => props.draft_id);
        const had_focus = textarea?.form?.contains(document.activeElement) === true;
        const sent = send_failed_draft({state, actions}, draft_id);
        if (had_focus) {
            // The card goes at once. The user goes on in the message box, if
            // it is open.
            document.querySelector<HTMLElement>(".compose-textarea")?.focus();
        }
        // The server's answer can take long.
        let has_user_gone_on = false;
        const on_press = (): void => {
            has_user_gone_on = true;
        };
        document.addEventListener("keydown", on_press, {capture: true});
        document.addEventListener("pointerdown", on_press, {capture: true});
        await sent;
        document.removeEventListener("keydown", on_press, {capture: true});
        document.removeEventListener("pointerdown", on_press, {capture: true});
        // A message that failed again has a new card.
        if (had_focus && !has_user_gone_on && document.activeElement === document.body) {
            flush();
            find_failed_message_card(draft_id)
                ?.querySelector<HTMLElement>(".failed-message-send")
                ?.focus();
        }
    }

    function delete_message(with_keyboard: boolean): void {
        const fields = [...document.querySelectorAll<HTMLElement>(".failed-message-textarea")];
        const index = fields.findIndex((field) => field === textarea);
        delete_failed_draft(state, props.draft_id);
        if (with_keyboard) {
            // The focus goes on to the next one, or else the one above.
            flush();
            (fields[index + 1] ?? fields[index - 1])?.focus();
        }
    }

    function on_keydown(event: KeyboardEvent & {currentTarget: HTMLTextAreaElement}): void {
        if (event.isComposing || typeahead.on_keydown(event)) {
            return;
        }
        if (event.key === "Escape") {
            // Back to the feed and its keyboard shortcuts.
            event.preventDefault();
            event.stopPropagation();
            event.currentTarget.blur();
            return;
        }
        handle_message_field_key(event, {
            is_mac,
            enter_sends: state.user_settings.enter_sends,
            submit_button: send_button,
            format: tools.format,
            submit() {
                void send();
            },
        });
    }

    return (
        <form
            class="failed-message-card"
            data-draft-id={props.draft_id}
            aria-label={state_text()}
            onSubmit={(event) => {
                event.preventDefault();
                void send();
            }}
        >
            <div class="failed-message-field">
                {typeahead.view()}
                <textarea
                    ref={(element) => {
                        textarea = element;
                    }}
                    class="failed-message-textarea"
                    rows="1"
                    dir={text_direction(content())}
                    aria-label={$t({defaultMessage: "Message"})}
                    aria-describedby={reason_id}
                    aria-invalid={is_too_long() ? "true" : undefined}
                    value={uploads.field_text(content())}
                    onInput={(event) => {
                        set_content(uploads.read_field(event.currentTarget.value));
                        typeahead.on_input();
                    }}
                    onBlur={() => {
                        typeahead.on_blur();
                    }}
                    onKeyDown={on_keydown}
                />
                <MessageLayer
                    uploads={uploads}
                    get_textarea={() => textarea}
                    hidden={false}
                    max_message_length={state.realm.max_message_length}
                    is_over_limit={is_too_long()}
                />
            </div>
            <div
                ref={(element) => {
                    footer = element;
                }}
                class="failed-message-footer"
            >
                <span class="failed-message-reason">
                    <CircleAlertIcon class="failed-message-icon" />
                    <span id={reason_id} class="failed-message-text">
                        {reason_not_to_send() ?? state_text()}
                        <Show when={can_send() && refusal_text(props.draft_id)}>
                            {(reason) => <> {reason()}</>}
                        </Show>
                    </span>
                </span>
                <span class="failed-message-buttons">
                    <ComposeLimitIndicator
                        content={content()}
                        max_message_length={state.realm.max_message_length}
                    />
                    {/* Tab goes from the text to sending it, as in the
                        message box, though that button shows last. */}
                    <Button
                        ref={(element) => {
                            send_button = element;
                        }}
                        type="submit"
                        variant="primary"
                        size="small"
                        class="failed-message-send"
                        // Not disabled, so that Tab reaches it.
                        aria-disabled={can_send() ? undefined : "true"}
                        aria-describedby={can_send() ? undefined : reason_id}
                    >
                        {$t({defaultMessage: "Send again"})}
                    </Button>
                    <Button
                        variant="quiet"
                        size="small"
                        class="failed-message-delete"
                        onClick={(event) => {
                            // A click by Enter or Space has no count.
                            delete_message(event.detail === 0);
                        }}
                    >
                        {$t({defaultMessage: "Delete"})}
                    </Button>
                </span>
            </div>
        </form>
    );
}
