import type {JSX} from "@solidjs/web";
import {
    Match,
    Show,
    Switch,
    createEffect,
    createMemo,
    createSignal,
    createUniqueId,
    flush,
} from "solid-js";

import {ApiError} from "../api/client.ts";
import {$t, intl} from "../i18n.ts";
import {ChannelIcon, ChevronRightIcon, HashtagIcon, SendIcon} from "../icons.tsx";
import type {Narrow} from "../narrow_url.ts";
import {use_app} from "../state/app_context.ts";
import {narrow_key} from "../state/narrow_key.ts";
import type {AppActions, Channel} from "../state/types.ts";

import "./compose_box.css";
import {compose_drafts} from "./compose_drafts.ts";
import {compose_recipient} from "./compose_recipient.ts";
import type {ComposeField} from "./compose_validate.ts";
import {
    can_use_empty_topic,
    content_to_send,
    is_empty_topic_only_channel,
    topic_to_send,
    validate_compose,
} from "./compose_validate.ts";

type ComposeBoxError = {
    // The narrow the error belongs to, so it is shown only there.
    key: string;
    field: ComposeField | "send";
    message: string;
};

// As Zulip's composebox_typeahead.should_enter_send, for an Enter
// key press. With the enter_sends setting, Enter without a modifier
// sends. Without it, which is Zulip's default, Enter adds a newline
// and Ctrl, Cmd or Alt+Enter sends; Shift+Enter still adds a
// newline, as people used to other chat apps expect.
export function should_enter_send(
    event: Pick<KeyboardEvent, "shiftKey" | "ctrlKey" | "metaKey" | "altKey">,
    enter_sends: boolean,
): boolean {
    const has_non_shift_modifier_key = event.ctrlKey || event.metaKey || event.altKey;
    if (enter_sends) {
        return !event.shiftKey && !has_non_shift_modifier_key;
    }
    return has_non_shift_modifier_key;
}

export function ComposeBox(props: {narrow: Narrow}): JSX.Element {
    const {state, actions} = use_app();
    const drafts = compose_drafts(state);
    const topic_hint_id = createUniqueId();
    const content_hint_id = createUniqueId();

    let textarea: HTMLTextAreaElement | undefined;
    let topic_input: HTMLInputElement | undefined;

    const key = createMemo(() => narrow_key(props.narrow));
    const recipient = createMemo(() => compose_recipient(props.narrow));
    const content = (): string => drafts.get(key()).content;
    const channel = (): Channel | undefined => {
        const current = recipient();
        return current.kind === "channel" ? state.channels[current.channel_id] : undefined;
    };
    // In a channel whose messages all go to the empty topic, the
    // topic field is disabled and empty, as in the Zulip web app.
    const empty_topic_only = (): boolean => is_empty_topic_only_channel(channel(), state.realm);
    const topic = (): string => {
        const current = recipient();
        if (current.kind !== "channel" || empty_topic_only()) {
            return "";
        }
        return drafts.get(key()).topic ?? current.topic;
    };

    const [error, set_error] = createSignal<ComposeBoxError | undefined>(undefined);
    const field_error = (...fields: ComposeBoxError["field"][]): string | undefined => {
        const current = error();
        if (current === undefined || current.key !== key() || !fields.includes(current.field)) {
            return undefined;
        }
        return current.message;
    };
    const [shaking, set_shaking] = createSignal(false);

    const dm_names = (): string => {
        const current = recipient();
        if (current.kind !== "dm") {
            return "";
        }
        return intl.formatList(
            current.user_ids.map(
                (user_id) =>
                    state.users[user_id]?.full_name ?? $t({defaultMessage: "Unknown user"}),
            ),
            {type: "conjunction"},
        );
    };

    // The same placeholders as the Zulip web app.
    const placeholder = (): string => {
        const current = recipient();
        if (current.kind === "dm") {
            if (current.user_ids.length === 1 && current.user_ids[0] === state.current_user_id) {
                return $t({defaultMessage: "Write yourself a note"});
            }
            return $t({defaultMessage: "Message {recipient_names}"}, {recipient_names: dm_names()});
        }
        const channel_name = channel()?.name;
        if (channel_name === undefined) {
            return $t({defaultMessage: "Compose your message here"});
        }
        let topic_name = topic_to_send(topic());
        if (topic_name === "") {
            if (!can_use_empty_topic(channel(), state.realm)) {
                return $t({defaultMessage: "Message #{channel_name}"}, {channel_name});
            }
            topic_name = state.realm.realm_empty_topic_display_name;
        }
        return $t(
            {defaultMessage: "Message #{channel_name} > {topic_name}"},
            {channel_name, topic_name},
        );
    };

    // Grow the textarea with its content; CSS caps the height.
    createEffect(
        () => [content(), recipient().kind],
        () => {
            if (textarea === undefined) {
                return;
            }
            textarea.style.height = "auto";
            textarea.style.height = `${textarea.scrollHeight + textarea.offsetHeight - textarea.clientHeight}px`;
        },
    );

    function shake_topic(): void {
        // Restart the animation when the field is still shaking from
        // an earlier failed send.
        set_shaking(false);
        flush();
        topic_input?.getBoundingClientRect();
        set_shaking(true);
    }

    async function send(): Promise<void> {
        const current = recipient();
        if (current.kind === "none") {
            return;
        }
        const send_key = key();
        const typed = content();
        const invalid = validate_compose({
            kind: current.kind,
            channel: channel(),
            topic: topic(),
            content: typed,
            realm: state.realm,
        });
        if (invalid !== undefined) {
            set_error({key: send_key, ...invalid});
            if (invalid.field === "topic") {
                shake_topic();
                topic_input?.focus();
            } else {
                textarea?.focus();
            }
            return;
        }

        const to: Parameters<AppActions["send_message"]>[0] =
            current.kind === "channel"
                ? {kind: "channel", channel_id: current.channel_id, topic: topic_to_send(topic())}
                : {kind: "dm", user_ids: current.user_ids};
        const message_content = content_to_send(typed);
        // The local echo shows the message at once, so clear the box
        // now rather than when the server answers.
        drafts.set_content(send_key, "");
        set_error(undefined);
        textarea?.focus();
        try {
            await actions.send_message(to, message_content);
        } catch (send_error) {
            // Give the text back, keeping anything typed since.
            const typed_since = drafts.get(send_key).content;
            drafts.set_content(
                send_key,
                typed_since === "" ? typed : `${message_content}\n\n${typed_since}`,
            );
            set_error({
                key: send_key,
                field: "send",
                message:
                    send_error instanceof ApiError
                        ? send_error.message
                        : $t({
                              defaultMessage:
                                  "Couldn't send the message. Check your connection and try again.",
                          }),
            });
        }
    }

    function insert_newline(field: HTMLTextAreaElement): void {
        field.setRangeText("\n", field.selectionStart, field.selectionEnd, "end");
        drafts.set_content(key(), field.value);
        clear_error("content", "send");
    }

    function clear_error(...fields: ComposeBoxError["field"][]): void {
        const current = error();
        if (current !== undefined && current.key === key() && fields.includes(current.field)) {
            set_error(undefined);
        }
    }

    return (
        <div class="compose-box">
            <Show
                when={recipient().kind !== "none"}
                fallback={
                    <p class="compose-pick-conversation">
                        {$t({
                            defaultMessage:
                                "Pick a channel, topic or direct message conversation to reply.",
                        })}
                    </p>
                }
            >
                <form
                    class="compose-form"
                    onSubmit={(event) => {
                        event.preventDefault();
                        void send();
                    }}
                >
                    <div class="compose-recipient-row">
                        <Switch>
                            <Match when={recipient().kind === "channel"}>
                                <span
                                    class="compose-channel"
                                    style={{"--compose-channel-color": channel()?.color}}
                                >
                                    <Show
                                        when={channel()}
                                        fallback={<HashtagIcon class="compose-channel-icon" />}
                                    >
                                        {(channel) => (
                                            <ChannelIcon
                                                class="compose-channel-icon"
                                                channel={channel()}
                                            />
                                        )}
                                    </Show>
                                    <span class="compose-channel-name">
                                        {channel()?.name ?? $t({defaultMessage: "Unknown channel"})}
                                    </span>
                                </span>
                                <ChevronRightIcon class="compose-recipient-chevron" />
                                <div class="compose-topic-field">
                                    <input
                                        ref={(element) => {
                                            topic_input = element;
                                        }}
                                        class={[
                                            "compose-topic-input",
                                            {
                                                "compose-missing-field":
                                                    field_error("topic") !== undefined,
                                                "compose-shake": shaking(),
                                                "compose-topic-input-empty-topic":
                                                    empty_topic_only(),
                                            },
                                        ]}
                                        type="text"
                                        value={topic()}
                                        disabled={empty_topic_only()}
                                        placeholder={
                                            empty_topic_only()
                                                ? state.realm.realm_empty_topic_display_name
                                                : $t({defaultMessage: "Topic"})
                                        }
                                        aria-label={$t({defaultMessage: "Topic"})}
                                        aria-invalid={
                                            field_error("topic") === undefined ? undefined : "true"
                                        }
                                        aria-describedby={
                                            field_error("topic") === undefined
                                                ? undefined
                                                : topic_hint_id
                                        }
                                        maxlength={state.realm.max_topic_length}
                                        autocomplete="off"
                                        onInput={(event) => {
                                            drafts.set_topic(key(), event.currentTarget.value);
                                            clear_error("topic");
                                        }}
                                        onKeyDown={(event) => {
                                            if (event.key === "Enter" && !event.isComposing) {
                                                event.preventDefault();
                                                textarea?.focus();
                                            }
                                        }}
                                        onAnimationEnd={() => {
                                            set_shaking(false);
                                        }}
                                    />
                                    <Show when={field_error("topic")}>
                                        {(message) => (
                                            <p
                                                id={topic_hint_id}
                                                class="compose-field-hint"
                                                role="alert"
                                            >
                                                {message()}
                                            </p>
                                        )}
                                    </Show>
                                </div>
                            </Match>
                            <Match when={recipient().kind === "dm"}>
                                <p class="compose-dm-recipient">
                                    {$t(
                                        {defaultMessage: "To: {recipient_names}"},
                                        {recipient_names: dm_names()},
                                    )}
                                </p>
                            </Match>
                        </Switch>
                    </div>
                    <div class="compose-message-row">
                        <div
                            class={[
                                "compose-content-field",
                                {
                                    "compose-missing-field":
                                        field_error("content", "send") !== undefined,
                                },
                            ]}
                        >
                            <textarea
                                ref={(element) => {
                                    textarea = element;
                                }}
                                class="compose-textarea"
                                rows={1}
                                value={content()}
                                placeholder={placeholder()}
                                aria-label={$t({defaultMessage: "Message"})}
                                aria-invalid={
                                    field_error("content", "send") === undefined
                                        ? undefined
                                        : "true"
                                }
                                aria-describedby={
                                    field_error("content", "send") === undefined
                                        ? undefined
                                        : content_hint_id
                                }
                                onInput={(event) => {
                                    drafts.set_content(key(), event.currentTarget.value);
                                    clear_error("content", "send");
                                }}
                                onKeyDown={(event) => {
                                    if (event.key !== "Enter" || event.isComposing) {
                                        return;
                                    }
                                    if (should_enter_send(event, state.user_settings.enter_sends)) {
                                        event.preventDefault();
                                        void send();
                                        return;
                                    }
                                    // The browser adds a newline on Enter
                                    // and Shift+Enter, but not with Ctrl,
                                    // Cmd or Alt, which add one in Zulip
                                    // when Enter sends.
                                    if (event.ctrlKey || event.metaKey || event.altKey) {
                                        event.preventDefault();
                                        insert_newline(event.currentTarget);
                                    }
                                }}
                            />
                        </div>
                        <button
                            type="submit"
                            class="compose-send-button"
                            aria-label={$t({defaultMessage: "Send"})}
                            title={$t({defaultMessage: "Send"})}
                        >
                            <SendIcon class="compose-send-icon" />
                        </button>
                    </div>
                    <Show when={field_error("content", "send")}>
                        {(message) => (
                            <p id={content_hint_id} class="compose-field-hint" role="alert">
                                {message()}
                            </p>
                        )}
                    </Show>
                </form>
            </Show>
        </div>
    );
}
