// Reporting a message to the organization's moderators, as
// zulip/zulip's message_report.ts and report_message_modal.hbs
// (Apache-2.0): a preview of the message, hidden until asked for,
// since it may be unpleasant, the reason, and more details.

import "./report_message_dialog.css";

import type {JSX} from "@solidjs/web";
import {Portal} from "@solidjs/web";
import {For, Show, createMemo, createSignal, createUniqueId} from "solid-js";

import {report_message} from "../api/messages.ts";
import {create_form_value} from "../forms/form_value.ts";
import {$t} from "../i18n.ts";
import {FormDialog} from "../layout/dialog.tsx";
import {RenderedContent} from "../rendered_markdown/rendered_content.tsx";
import {use_app} from "../state/app_context.ts";
import {find_channel} from "../state/channel_info.ts";
import type {Message} from "../state/types.ts";

import type {MessageActions} from "./message_actions.ts";
import {report_needs_description, report_types} from "./message_report.ts";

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
    const type_id = createUniqueId();
    const description_id = createUniqueId();
    const [report_type, set_report_type] = create_form_value(() =>
        types().some((type) => type.key === "spam") ? "spam" : (types()[0]?.key ?? ""),
    );
    const [description, set_description] = createSignal("");
    const [shown, set_shown] = createSignal(false);
    async function submit(): Promise<void> {
        await report_message(account, props.message.id, {
            report_type: report_type(),
            description: description().trim(),
        });
    }

    const sender_name = (): string =>
        state.users[props.message.sender_id]?.full_name ?? props.message.sender_full_name;

    return (
        <FormDialog
            class="message-report-dialog"
            title={$t({defaultMessage: "Report a message"})}
            submit_label={$t({defaultMessage: "Submit"})}
            submit_disabled={report_needs_description(report_type(), description())}
            submit_disabled_reason={$t({
                defaultMessage: "Please explain why you are reporting this message.",
            })}
            on_submit={submit}
            failure_text={$t({defaultMessage: "Could not report the message."})}
            on_close={props.on_close}
            footer_extra={
                <a
                    class="message-report-help"
                    href="/help/report-a-message"
                    target="_blank"
                    rel="noopener noreferrer"
                >
                    {$t({defaultMessage: "Help"})}
                </a>
            }
        >
            <p>
                {$t({
                    defaultMessage:
                        "Your report will be sent to the private moderation requests channel for this organization.",
                })}
            </p>
            <div class="message-report-preview">
                <div class="message-report-preview-header">
                    <span class="message-report-recipient">
                        {recipient_text(
                            props.message,
                            props.message.type === "stream"
                                ? find_channel(state, props.message.stream_id)?.name
                                : undefined,
                            state.realm.realm_empty_topic_display_name,
                        )}
                    </span>
                    <span class="message-report-sender">{sender_name()}</span>
                </div>
                <Show when={shown()}>
                    <RenderedContent message={props.message} class="message-report-content" />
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
            <label class="field-label" for={type_id}>
                {$t({defaultMessage: "What's the problem with this message?"})}
            </label>
            <select
                id={type_id}
                class="field-input message-report-type"
                value={report_type()}
                onChange={(event) => {
                    set_report_type(event.currentTarget.value);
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
            <label class="field-label" for={description_id}>
                {$t({defaultMessage: "Can you provide more details?"})}
            </label>
            <textarea
                id={description_id}
                class="field-input"
                rows={4}
                maxlength={max_description_length}
                value={description()}
                onInput={(event) => {
                    set_description(event.currentTarget.value);
                }}
            />
        </FormDialog>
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
