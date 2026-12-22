// A message's content in the message list: its widget, such as a
// poll, in place of the text it was made from, as in Zulip's
// widgetize.ts (Apache-2.0), or else its rendered content.

import "./widgets.css";

import type {JSX} from "@solidjs/web";
import {Match, Switch, createMemo} from "solid-js";

import {asked_to_log_in} from "../login/login_prompt.ts";
import {RenderedContent} from "../rendered_markdown/rendered_content.tsx";
import {use_app} from "../state/app_context.ts";
import type {Message} from "../state/types.ts";

import {ChoicesWidget} from "./choices_widget.tsx";
import {PollWidget} from "./poll_widget.tsx";
import {TodoWidget} from "./todo_widget.tsx";
import type {WidgetOutboundData} from "./widget_data.ts";
import {compute_widget} from "./widget_data.ts";

export function MessageContent(props: {
    message: Message;
    // The content to show in place of the message's, such as with a
    // search's highlights.
    content?: string | undefined;
}): JSX.Element {
    const {state, actions} = use_app();
    // A local echo has no submessages yet; its widget shows once the
    // server has the message.
    const widget = createMemo(() => compute_widget(props.message));
    const poll = createMemo(() => {
        const current = widget();
        return current?.widget_type === "poll" ? current : undefined;
    });
    const todo_list = createMemo(() => {
        const current = widget();
        return current?.widget_type === "todo" ? current : undefined;
    });

    const choices = createMemo(() => {
        const current = widget();
        return current?.widget_type === "zform" ? current : undefined;
    });

    async function send_event(data: WidgetOutboundData): Promise<void> {
        try {
            await actions.send_submessage(props.message.id, JSON.stringify(data));
        } catch {
            // As in Zulip, a failed event changes nothing.
        }
    }

    const send = (data: WidgetOutboundData): void => {
        if (asked_to_log_in(state)) {
            return;
        }
        void send_event(data);
    };

    return (
        <Switch
            fallback={
                <RenderedContent
                    message={props.message}
                    {...(props.content !== undefined && {content: props.content})}
                />
            }
        >
            <Match when={poll()}>
                {(current) => (
                    <div class="message-content widget-content">
                        <PollWidget
                            poll={current()}
                            sender_id={props.message.sender_id}
                            send={send}
                        />
                    </div>
                )}
            </Match>
            <Match when={todo_list()}>
                {(current) => (
                    <div class="message-content widget-content">
                        <TodoWidget
                            todo_list={current()}
                            sender_id={props.message.sender_id}
                            send={send}
                        />
                    </div>
                )}
            </Match>
            <Match when={choices()}>
                {(current) => (
                    <div class="message-content widget-content">
                        <ChoicesWidget choices={current()} message={props.message} />
                    </div>
                )}
            </Match>
        </Switch>
    );
}
