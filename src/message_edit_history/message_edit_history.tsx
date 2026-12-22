// The message edit history overlay, as zulip/zulip's
// web/src/message_edit_history.ts and message_edit_history.hbs
// (Apache-2.0), in Frosted's dialog look: each version of the
// message, oldest first, with the changes to its content, topic and
// channel highlighted.

import "./message_edit_history.css";

import type {JSX} from "@solidjs/web";
import {For, Match, Show, Switch, createEffect, createSignal} from "solid-js";

import {error_text} from "../api/error_text.ts";
import type {MessageHistoryEntry} from "../api/messages.ts";
import {vivid_channel_color} from "../channel_color.ts";
import {$t} from "../i18n.ts";
import {Dialog, DialogBody} from "../layout/dialog.tsx";
import {format_full_time} from "../message_feed/time_format.ts";
import {RenderedContent} from "../rendered_markdown/rendered_content.tsx";
import {use_app} from "../state/app_context.ts";
import type {Message} from "../state/types.ts";
import {move_card_focus} from "../views/card_list.ts";
import {grid_key_of} from "../views/grid_navigation.ts";

import type {EditHistoryVersion, TopicName} from "./edit_history.ts";
import {
    edit_history_access,
    edit_history_title,
    edit_history_versions,
    edit_time_string,
} from "./edit_history.ts";
import {close_edit_history, edit_history_message_id} from "./edit_history_overlay.ts";

type HistoryLoad =
    | {status: "loading"}
    | {status: "loaded"; history: MessageHistoryEntry[]}
    | {status: "failed"; error: string};

function TopicText(props: {topic: TopicName}): JSX.Element {
    return (
        <span class={{"edit-history-empty-topic": props.topic.is_empty}}>{props.topic.name}</span>
    );
}

// A change of a channel or topic, as "Topic: new old", with the new
// value inserted and the old one struck through.
function ChangeLine<T>(props: {
    label: string;
    name: T;
    prev_name: T | undefined;
    render: (name: T) => JSX.Element;
}): JSX.Element {
    return (
        <p class="edit-history-change">
            <span class="edit-history-change-label">{props.label}</span>{" "}
            <ins class="highlight_text_inserted">{props.render(props.name)}</ins>
            <Show when={props.prev_name !== undefined ? {name: props.prev_name} : undefined}>
                {(prev) => (
                    <>
                        {" "}
                        <del class="highlight_text_deleted">{props.render(prev().name)}</del>
                    </>
                )}
            </Show>
        </p>
    );
}

function Version(props: {version: EditHistoryVersion}): JSX.Element {
    const {state} = use_app();
    const channel_color = (): string | undefined => {
        const id = props.version.stream_id;
        return id === undefined ? undefined : vivid_channel_color(state.channels[id]?.color);
    };
    return (
        <li class="edit-history-version" tabindex="0">
            <div
                class={[
                    "edit-history-version-header",
                    {"edit-history-version-header-channel": props.version.stream_id !== undefined},
                ]}
                style={{"--color-recipient-channel": channel_color()}}
            >
                <span class="edit-history-version-notice">{props.version.notice}</span>
                <time
                    class="edit-history-version-time"
                    datetime={new Date(props.version.timestamp * 1000).toISOString()}
                    data-tooltip={format_full_time(
                        props.version.timestamp,
                        state.user_settings.twenty_four_hour_time,
                    )}
                >
                    {edit_time_string(
                        props.version.timestamp,
                        new Date(),
                        state.user_settings.twenty_four_hour_time,
                        true,
                    )}
                </time>
            </div>
            <div class="edit-history-version-body">
                <Show when={props.version.channel}>
                    {(channel) => (
                        <ChangeLine
                            label={$t({defaultMessage: "Channel:"})}
                            name={channel().name}
                            prev_name={channel().prev_name}
                            render={(name) => name}
                        />
                    )}
                </Show>
                <Show when={props.version.topic}>
                    {(topic) => (
                        <ChangeLine
                            label={$t({defaultMessage: "Topic:"})}
                            name={topic().name}
                            prev_name={topic().prev_name}
                            render={(name) => <TopicText topic={name} />}
                        />
                    )}
                </Show>
                <Show when={props.version.content_html}>
                    {(content) => (
                        <RenderedContent
                            message={{
                                content: content(),
                                is_stream_wildcard_mentioned: false,
                                is_topic_wildcard_mentioned: false,
                            }}
                            class="edit-history-content"
                        />
                    )}
                </Show>
            </div>
        </li>
    );
}

function EditHistoryDialog(props: {message: Message}): JSX.Element {
    const {state, actions} = use_app();
    const [load, set_load] = createSignal<HistoryLoad>({status: "loading"});
    let list: HTMLOListElement | undefined;

    // The history again after each edit or move of the message, so
    // that the overlay stays current.
    createEffect(
        () => ({
            message_id: props.message.id,
            last_edit_timestamp: props.message.last_edit_timestamp,
            last_moved_timestamp: props.message.last_moved_timestamp,
        }),
        ({message_id}) => {
            let current = true;
            void (async () => {
                try {
                    const history = await actions.get_message_history(message_id);
                    if (current) {
                        set_load({status: "loaded", history});
                    }
                } catch (error) {
                    if (current) {
                        set_load({
                            status: "failed",
                            error: error_text(
                                error,
                                $t({defaultMessage: "Error fetching message edit history."}),
                            ),
                        });
                    }
                }
            })();
            return () => {
                current = false;
            };
        },
    );

    const versions = (): EditHistoryVersion[] => {
        const current = load();
        return current.status === "loaded"
            ? edit_history_versions(current.history, props.message, state)
            : [];
    };
    const failure = (): string | undefined => {
        const current = load();
        return current.status === "failed" ? current.error : undefined;
    };

    return (
        <Dialog
            class="edit-history"
            title={edit_history_title(state, props.message)}
            on_close={close_edit_history}
            // As the web app's messages_overlay_ui, also with nothing
            // focused.
            on_key_down={(event) => {
                const key = grid_key_of(event);
                if (list !== undefined && (key === "up" || key === "down")) {
                    event.preventDefault();
                    move_card_focus(
                        [...list.querySelectorAll<HTMLElement>(":scope .edit-history-version")],
                        key,
                    );
                }
            }}
        >
            <DialogBody>
                <Switch>
                    <Match when={load().status === "loading"}>
                        <p class="edit-history-status" role="status">
                            {$t({defaultMessage: "Loading…"})}
                        </p>
                    </Match>
                    <Match when={failure()}>
                        {(error) => (
                            <p class="edit-history-status edit-history-error" role="alert">
                                {error()}
                            </p>
                        )}
                    </Match>
                    <Match when={load().status === "loaded"}>
                        <ol
                            ref={(element) => {
                                list = element;
                            }}
                            class="edit-history-versions"
                        >
                            <For each={versions()}>
                                {(version) => <Version version={version} />}
                            </For>
                        </ol>
                    </Match>
                </Switch>
            </DialogBody>
        </Dialog>
    );
}

// Shows the overlay while one is open for a message the user may see
// the history of. It closes when the message is deleted, or when
// the organization stops showing its history.
export function MessageEditHistory(): JSX.Element {
    const {state} = use_app();
    const message = (): Message | undefined => {
        const id = edit_history_message_id();
        const found = id === undefined ? undefined : state.messages[id];
        return found !== undefined && edit_history_access(state, found) !== undefined
            ? found
            : undefined;
    };
    return (
        <Show when={message()} keyed>
            {(current) => <EditHistoryDialog message={current} />}
        </Show>
    );
}
