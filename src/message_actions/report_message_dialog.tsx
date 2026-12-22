// Reporting a message to the organization's moderators, as
// zulip/zulip's message_report.ts and report_message_modal.hbs
// (Apache-2.0): a preview of the message, hidden until asked for,
// since it may be unpleasant, the reason, and more details. The
// dialog shares the move dialog's modal styles.

import "./report_message_dialog.css";

import type {JSX} from "@solidjs/web";
import {Portal} from "@solidjs/web";
import {For, Show, createMemo, createSignal, createUniqueId, onSettled} from "solid-js";

import {report_message} from "../api/messages.ts";
import {create_form_value} from "../forms/form_value.ts";
import {$t} from "../i18n.ts";
import {RenderedContent} from "../rendered_markdown/rendered_content.tsx";
import {use_app} from "../state/app_context.ts";
import type {Message} from "../state/types.ts";

import type {MessageActions} from "./message_actions.ts";
import {error_text} from "./message_actions.ts";
import {report_needs_description, report_types} from "./message_report.ts";
import {DialogHeader} from "./move_messages_dialog.tsx";

// The server's limit, in Unicode code points.
const max_description_length = 1000;

function recipient_text(message: Message, channel_name: string | undefined, empty: string): string {
    if (message.type === "private") {
        return $t({defaultMessage: "Direct message"});
    }
    return $t(
        {defaultMessage: "#{channel} › {topic}"},
        {channel: channel_name ?? "", topic: message.topic === "" ? empty : message.topic},
    );
}

function ReportForm(props: {message: Message; on_close: () => void}): JSX.Element {
    const {state, account} = use_app();
    const types = createMemo(() => report_types(state));
    const title_id = createUniqueId();
    const type_id = createUniqueId();
    const description_id = createUniqueId();
    const [report_type, set_report_type] = create_form_value(() =>
        types().some((type) => type.key === "spam") ? "spam" : (types()[0]?.key ?? ""),
    );
    const [description, set_description] = createSignal("");
    const [shown, set_shown] = createSignal(false);
    const [saving, set_saving] = createSignal(false);
    const [error, set_error] = createSignal<string | undefined>(undefined);
    let dialog: HTMLDivElement | undefined;
    let type_select: HTMLSelectElement | undefined;
    const opener = document.activeElement;

    onSettled(() => {
        type_select?.focus();
    });

    function close(): void {
        props.on_close();
        if (opener instanceof HTMLElement && opener.isConnected) {
            opener.focus();
        }
    }

    async function submit(): Promise<void> {
        if (saving()) {
            return;
        }
        if (report_needs_description(report_type(), description())) {
            set_error($t({defaultMessage: "Please explain why you are reporting this message."}));
            return;
        }
        set_saving(true);
        set_error(undefined);
        try {
            await report_message(account, props.message.id, {
                report_type: report_type(),
                description: description().trim(),
            });
            close();
        } catch (error_) {
            set_error(error_text(error_, $t({defaultMessage: "Could not report the message."})));
        } finally {
            set_saving(false);
        }
    }

    // The focus stays in the dialog, as in a modal.
    function on_keydown(event: KeyboardEvent): void {
        if (event.key === "Escape" && !event.defaultPrevented) {
            event.preventDefault();
            event.stopPropagation();
            close();
            return;
        }
        if (event.key !== "Tab" || dialog === undefined) {
            return;
        }
        const focusable = [
            ...dialog.querySelectorAll<HTMLElement>(
                "button:not(:disabled), select:not(:disabled), textarea:not(:disabled), a[href]",
            ),
        ].filter((element) => element.tabIndex >= 0);
        const first = focusable[0];
        const last = focusable.at(-1);
        if (event.shiftKey && document.activeElement === first) {
            event.preventDefault();
            last?.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
            event.preventDefault();
            first?.focus();
        }
    }

    const sender_name = (): string =>
        state.users[props.message.sender_id]?.full_name ?? props.message.sender_full_name;

    return (
        <div
            class="message-move-scrim"
            onClick={(event) => {
                if (event.target === event.currentTarget) {
                    close();
                }
            }}
        >
            <div
                ref={(element) => {
                    dialog = element;
                }}
                class="message-move-dialog message-report-dialog"
                role="dialog"
                aria-modal="true"
                aria-labelledby={title_id}
                onKeyDown={on_keydown}
            >
                <DialogHeader title_id={title_id} on_close={close}>
                    {$t({defaultMessage: "Report a message"})}
                </DialogHeader>
                <p class="message-move-from">
                    {$t({
                        defaultMessage:
                            "Your report will be sent to the private moderation requests channel for this organization.",
                    })}
                </p>
                <form
                    class="message-move-form"
                    onSubmit={(event) => {
                        event.preventDefault();
                        void submit();
                    }}
                >
                    <div class="message-report-preview">
                        <div class="message-report-preview-header">
                            <span class="message-report-recipient">
                                {recipient_text(
                                    props.message,
                                    props.message.type === "stream"
                                        ? state.channels[props.message.stream_id]?.name
                                        : undefined,
                                    state.realm.realm_empty_topic_display_name,
                                )}
                            </span>
                            <span class="message-report-sender">{sender_name()}</span>
                        </div>
                        <Show when={shown()}>
                            <RenderedContent
                                message={props.message}
                                class="message-report-content"
                            />
                        </Show>
                        <button
                            type="button"
                            class="message-report-toggle"
                            aria-expanded={shown() ? "true" : "false"}
                            onClick={() => {
                                set_shown(!shown());
                            }}
                        >
                            {shown()
                                ? $t({defaultMessage: "Hide message"})
                                : $t({defaultMessage: "Show message"})}
                        </button>
                    </div>
                    <label class="message-move-label" for={type_id}>
                        {$t({defaultMessage: "What's the problem with this message?"})}
                    </label>
                    <select
                        ref={(element) => {
                            type_select = element;
                        }}
                        id={type_id}
                        class="message-move-select"
                        value={report_type()}
                        onChange={(event) => {
                            set_report_type(event.currentTarget.value);
                            set_error(undefined);
                        }}
                    >
                        <For each={types()}>
                            {(type) => (
                                <option value={type.key} selected={type.key === report_type()}>
                                    {type.name}
                                </option>
                            )}
                        </For>
                    </select>
                    <label class="message-move-label" for={description_id}>
                        {$t({defaultMessage: "Can you provide more details?"})}
                    </label>
                    <textarea
                        id={description_id}
                        class="message-report-description"
                        rows={4}
                        maxlength={max_description_length}
                        value={description()}
                        onInput={(event) => {
                            set_description(event.currentTarget.value);
                            set_error(undefined);
                        }}
                    />
                    <Show when={error()}>
                        {(text) => (
                            <p class="message-move-error" role="alert">
                                {text()}
                            </p>
                        )}
                    </Show>
                    <div class="message-move-buttons">
                        <a
                            class="message-report-help"
                            href="/help/report-a-message"
                            target="_blank"
                            rel="noopener noreferrer"
                        >
                            {$t({defaultMessage: "Help"})}
                        </a>
                        <button
                            type="button"
                            class="message-action-button message-action-button-plain"
                            onClick={close}
                        >
                            {$t({defaultMessage: "Cancel"})}
                        </button>
                        <button
                            type="submit"
                            class="message-action-button message-action-button-primary message-report-submit"
                            disabled={
                                saving() || report_needs_description(report_type(), description())
                            }
                        >
                            {$t({defaultMessage: "Submit"})}
                        </button>
                    </div>
                </form>
            </div>
        </div>
    );
}

// The dialog of the message the user is reporting, if any.
export function ReportMessageDialog(props: {message_actions: MessageActions}): JSX.Element {
    const {state} = use_app();
    const message = (): Message | undefined => {
        const id = props.message_actions.reporting();
        return id === undefined ? undefined : state.messages[id];
    };
    return (
        <Show when={message()?.id} keyed>
            {(_id) => (
                <Show when={message()}>
                    {(current) => (
                        <Portal>
                            <ReportForm
                                message={current()}
                                on_close={props.message_actions.stop_report}
                            />
                        </Portal>
                    )}
                </Show>
            )}
        </Show>
    );
}
