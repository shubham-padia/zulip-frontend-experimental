// The AI summary of a topic's recent messages, as zulip/zulip's
// message_summary.ts (Apache-2.0). It outlives the topic menu that
// opened it, so the popover layer holds it.

import type {JSX} from "@solidjs/web";
import {Portal} from "@solidjs/web";
import {Match, Show, Switch, createSignal, onSettled, untrack} from "solid-js";

import {error_text} from "../api/error_text.ts";
import {$t} from "../i18n.ts";
import {RenderedContent} from "../rendered_markdown/rendered_content.tsx";
import {SettingsDialog} from "../settings/controls/settings_dialog.tsx";
import {use_app} from "../state/app_context.ts";
import {topic_display_name} from "../topics.ts";

import type {TopicRef} from "./topic_actions.ts";
import {stop_topic_summary, summarized_topic} from "./topic_actions.ts";
import "./topic_summary_dialog.css";

type Summary = {kind: "loading"} | {kind: "loaded"; html: string} | {kind: "failed"; error: string};

function SummaryDialog(props: {topic: TopicRef}): JSX.Element {
    const {state, actions} = use_app();
    const [summary, set_summary] = createSignal<Summary>({kind: "loading"});
    // As in the web app, the button is there for a topic that had
    // unread messages when the dialog opened.
    const offers_mark_as_read = untrack(
        () =>
            (state.unread_topic_counts[props.topic.channel_id]?.[props.topic.topic.toLowerCase()] ??
                0) > 0,
    );
    const html = (): string | undefined => {
        const current = summary();
        return current.kind === "loaded" ? current.html : undefined;
    };
    const failure = (): string | undefined => {
        const current = summary();
        return current.kind === "failed" ? current.error : undefined;
    };

    onSettled(() => {
        const {channel_id, topic} = untrack(() => props.topic);
        let is_open = true;
        async function fetch_summary(): Promise<void> {
            let result: Summary;
            try {
                result = {kind: "loaded", html: await actions.get_topic_summary(channel_id, topic)};
            } catch (error) {
                result = {
                    kind: "failed",
                    error: error_text(
                        error,
                        $t({defaultMessage: "Could not summarize the messages."}),
                    ),
                };
            }
            if (is_open) {
                set_summary(result);
            }
        }
        void fetch_summary();
        return () => {
            is_open = false;
        };
    });

    return (
        <SettingsDialog
            title={topic_display_name(props.topic.topic, state.realm)}
            {...(offers_mark_as_read && {
                submit_label: $t({defaultMessage: "Mark topic as read"}),
                async on_submit() {
                    await actions.mark_narrow_as_read({kind: "topic", ...props.topic});
                },
            })}
            cancel_label={$t({defaultMessage: "Close"})}
            footer_extra={
                <span class="topic-summary-note">
                    {$t({defaultMessage: "AI summaries may have errors."})}
                </span>
            }
            on_close={stop_topic_summary}
            over_feed
        >
            <Switch
                fallback={
                    <p class="settings-dialog-text" role="status">
                        {$t({defaultMessage: "Loading…"})}
                    </p>
                }
            >
                <Match when={html() !== undefined}>
                    <RenderedContent
                        message={{
                            content: html() ?? "",
                            is_stream_wildcard_mentioned: false,
                            is_topic_wildcard_mentioned: false,
                        }}
                    />
                </Match>
                <Match when={failure()}>
                    {(error) => (
                        <p class="settings-dialog-text" role="alert">
                            {error()}
                        </p>
                    )}
                </Match>
            </Switch>
        </SettingsDialog>
    );
}

export function TopicSummaryDialog(): JSX.Element {
    return (
        <Show when={summarized_topic()} keyed>
            {(topic) => (
                <Portal>
                    <SummaryDialog topic={topic} />
                </Portal>
            )}
        </Show>
    );
}
