import type {JSX} from "@solidjs/web";
import {
    Match,
    Show,
    Switch,
    createEffect,
    createSignal,
    createUniqueId,
    flush,
    onSettled,
} from "solid-js";

import {ApiError} from "../api/client.ts";
import {$t, intl} from "../i18n.ts";
import {ChevronRightIcon, CloseIcon, PlusIcon, PreviewIcon, SendIcon} from "../icons.tsx";
import type {Narrow} from "../narrow_url.ts";
import {get_recipient_names, is_conversation_with_self} from "../people.ts";
import {RenderedContent} from "../rendered_markdown/rendered_content.tsx";
import {use_app} from "../state/app_context.ts";
import type {AppActions, AppState, Channel} from "../state/types.ts";

import "./compose_box.css";
import type {FormatType} from "./compose_format.ts";
import {format_shortcut, format_text, insert_inline} from "./compose_format.ts";
import type {ComposeRecipient} from "./compose_recipient.ts";
import {narrow_compose_defaults} from "./compose_recipient.ts";
import {ChannelSelect, DmRecipientInput, TopicInput} from "./compose_recipient_fields.tsx";
import {EnterSendsMenu} from "./compose_send_menu.tsx";
import type {ComposeFocus, ComposeStartOptions} from "./compose_state.ts";
import {compose_controller} from "./compose_state.ts";
import {apply_selection, has_mac_keyboard, textarea_selection} from "./compose_textarea.ts";
import {ComposeToolbar} from "./compose_toolbar.tsx";
import type {ComposeField} from "./compose_validate.ts";
import {
    can_use_empty_topic,
    content_to_send,
    is_empty_topic_only_channel,
    topic_to_send,
    validate_compose,
} from "./compose_validate.ts";

// The preview of the message: its HTML once the server rendered it.
type ComposePreview = {
    content: string;
    rendered: string | undefined;
    failed: boolean;
};

type ComposeBoxError = {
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

// The label of the closed compose box's reply button, as Zulip's
// compose_closed_ui for a narrow to one conversation. With no
// message selection in this client, a channel narrow names only
// the channel.
export function reply_button_label(narrow: Narrow | undefined, state: AppState): string {
    const defaults = narrow_compose_defaults(narrow, state);
    if (defaults.user_ids !== undefined) {
        if (is_conversation_with_self(defaults.user_ids, state)) {
            return $t({defaultMessage: "Write yourself a note"});
        }
        return $t(
            {defaultMessage: "Message {recipient_names}"},
            {recipient_names: intl.formatList(get_recipient_names(defaults.user_ids, state))},
        );
    }
    const channel_name =
        defaults.channel_id === undefined ? undefined : state.channels[defaults.channel_id]?.name;
    if (channel_name === undefined) {
        return $t({defaultMessage: "Compose message"});
    }
    if (defaults.topic === undefined) {
        return $t({defaultMessage: "Message #{channel_name}"}, {channel_name});
    }
    const topic_name =
        defaults.topic === "" ? state.realm.realm_empty_topic_display_name : defaults.topic;
    return $t(
        {defaultMessage: "Message #{channel_name} > {topic_name}"},
        {channel_name, topic_name},
    );
}

// Whether a key press goes to a text field, where letters are text
// rather than keyboard shortcuts.
function is_typing_target(target: EventTarget | null): boolean {
    return (
        target instanceof HTMLElement &&
        (target.isContentEditable ||
            target instanceof HTMLTextAreaElement ||
            (target instanceof HTMLInputElement &&
                !["button", "checkbox", "radio", "reset", "submit"].includes(target.type)) ||
            target instanceof HTMLSelectElement)
    );
}

// What the emoji button gets: the button, to place a picker by, and
// a function that inserts an emoji's :name: syntax.
export type EmojiButtonContext = {
    anchor: HTMLButtonElement;
    insert_emoji: (emoji_name: string) => void;
};

// The compose box: a bar with buttons to start a message while
// closed, and the message form while open, as in Zulip.
export function ComposeBox(props: {
    narrow: Narrow;
    // Opens an emoji picker. Without one, the emoji button types
    // the colon that starts emoji syntax.
    on_emoji_button?: (context: EmojiButtonContext) => void;
}): JSX.Element {
    const {state, actions} = use_app();
    const compose = compose_controller(state);
    const recipient_hint_id = createUniqueId();
    const content_hint_id = createUniqueId();

    let textarea: HTMLTextAreaElement | undefined;
    let topic_input: HTMLInputElement | undefined;
    let channel_button: HTMLButtonElement | undefined;
    let dm_input: HTMLInputElement | undefined;
    let reply_button: HTMLButtonElement | undefined;
    let compose_element: HTMLElement | undefined;

    const open = (): boolean => compose.snapshot().open;
    const recipient = (): ComposeRecipient => compose.snapshot().recipient;
    const content = (): string => compose.snapshot().content;
    const channel = (): Channel | undefined => {
        const current = recipient();
        return current.kind === "channel" && current.channel_id !== undefined
            ? state.channels[current.channel_id]
            : undefined;
    };
    // In a channel whose messages all go to the empty topic, the
    // topic field is disabled and empty, as in the Zulip web app.
    const empty_topic_only = (): boolean => is_empty_topic_only_channel(channel(), state.realm);
    const topic = (): string => {
        const current = recipient();
        if (current.kind !== "channel" || empty_topic_only()) {
            return "";
        }
        return current.topic;
    };

    const [error, set_error] = createSignal<ComposeBoxError | undefined>(undefined);
    const field_error = (...fields: ComposeBoxError["field"][]): string | undefined => {
        const current = error();
        return current !== undefined && fields.includes(current.field)
            ? current.message
            : undefined;
    };
    const [shaking, set_shaking] = createSignal(false);

    // The same placeholders as the Zulip web app.
    const placeholder = (): string => {
        const current = recipient();
        if (current.kind === "dm") {
            if (current.user_ids.length === 0) {
                return $t({defaultMessage: "Compose your message here"});
            }
            if (is_conversation_with_self(current.user_ids, state)) {
                return $t({defaultMessage: "Write yourself a note"});
            }
            return $t(
                {defaultMessage: "Message {recipient_names}"},
                {
                    recipient_names: intl.formatList(get_recipient_names(current.user_ids, state)),
                },
            );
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

    // A field to focus once the box has rendered it.
    const [focus_request, set_focus_request] = createSignal<{field: ComposeFocus; done: boolean}>(
        {field: "content", done: true},
        {equals: false},
    );
    function focus_field(field: ComposeFocus): void {
        set_focus_request({field, done: false});
    }
    createEffect(
        () => [focus_request(), open()] as const,
        ([request]) => {
            if (request.done) {
                return;
            }
            const element = {
                channel: channel_button,
                topic: topic_input,
                dm: dm_input,
                content: textarea,
            }[request.field];
            if (element === undefined || !element.isConnected) {
                return;
            }
            request.done = true;
            element.focus();
            if (element === textarea) {
                textarea.selectionStart = textarea.value.length;
                textarea.selectionEnd = textarea.value.length;
            }
        },
    );

    // Preview mode, as in Zulip's compose_ui.render_and_show_preview.
    const [preview, set_preview] = createSignal<ComposePreview | undefined>(undefined);
    let preview_button: HTMLButtonElement | undefined;
    // Counts preview renders, so that a late response to an earlier
    // one does not apply.
    let preview_count = 0;

    async function show_preview(): Promise<void> {
        preview_count += 1;
        const count = preview_count;
        const message_content = content();
        set_preview({content: message_content, rendered: undefined, failed: false});
        if (message_content === "") {
            return;
        }
        let result: ComposePreview;
        try {
            const rendered = await actions.render_message(message_content);
            result = {content: message_content, rendered, failed: false};
        } catch {
            result = {content: message_content, rendered: undefined, failed: true};
        }
        if (count === preview_count) {
            set_preview(result);
        }
    }

    function hide_preview(): void {
        preview_count += 1;
        set_preview(undefined);
    }

    function toggle_preview(): void {
        if (preview() === undefined) {
            void show_preview();
            flush();
            preview_button?.focus();
        } else {
            hide_preview();
            flush();
            textarea?.focus();
        }
    }

    function start(options: ComposeStartOptions): void {
        hide_preview();
        set_error(undefined);
        focus_field(compose.start(options, props.narrow));
    }

    function close(): void {
        const had_focus =
            compose_element !== undefined && compose_element.contains(document.activeElement);
        set_error(undefined);
        hide_preview();
        compose.cancel();
        if (had_focus) {
            flush();
            reply_button?.focus();
        }
    }

    // The box follows the narrow as in Zulip: it closes for reading,
    // and opens for a direct message conversation.
    createEffect(
        () => props.narrow,
        (narrow) => {
            set_error(undefined);
            const field = compose.on_narrow(narrow);
            // As compose_actions.start and cancel, which end preview
            // mode.
            if (field !== undefined || !compose.snapshot().open) {
                hide_preview();
            }
            if (field !== undefined) {
                focus_field(field);
            }
        },
    );

    // Grow the textarea with its content; CSS caps the height.
    createEffect(
        () => [content(), open()],
        () => {
            if (textarea === undefined) {
                return;
            }
            textarea.style.height = "auto";
            textarea.style.height = `${textarea.scrollHeight + textarea.offsetHeight - textarea.clientHeight}px`;
        },
    );

    // Zulip's compose keyboard shortcuts: c starts a new topic, x a
    // new direct message, and Esc closes the box. Listening on the
    // window lets handlers on the document, such as the left
    // sidebar's, take Esc first.
    onSettled(() => {
        const on_keydown = (event: KeyboardEvent): void => {
            if (event.defaultPrevented || event.isComposing) {
                return;
            }
            if (event.key === "Escape") {
                if (!open()) {
                    return;
                }
                event.preventDefault();
                // As in Zulip, a first Esc clears an error.
                if (error() !== undefined) {
                    set_error(undefined);
                    return;
                }
                close();
                return;
            }
            // Alt+P toggles preview mode, as in Zulip.
            if (
                open() &&
                event.altKey &&
                !event.ctrlKey &&
                !event.metaKey &&
                !event.shiftKey &&
                event.code === "KeyP"
            ) {
                event.preventDefault();
                toggle_preview();
                return;
            }
            if (
                open() ||
                event.ctrlKey ||
                event.metaKey ||
                event.altKey ||
                is_typing_target(event.target)
            ) {
                return;
            }
            if (event.key === "c" || event.key === "x") {
                event.preventDefault();
                start({
                    message_type: event.key === "c" ? "channel" : "dm",
                    trigger: "compose_hotkey",
                    keep_composebox_empty: true,
                });
            }
        };
        window.addEventListener("keydown", on_keydown);
        return () => {
            window.removeEventListener("keydown", on_keydown);
        };
    });

    function shake(): void {
        // Restart the animation when the field is still shaking from
        // an earlier failed send.
        set_shaking(false);
        flush();
        compose_element?.getBoundingClientRect();
        set_shaking(true);
    }

    async function send(): Promise<void> {
        const current = recipient();
        const typed = content();
        const invalid = validate_compose({
            kind: current.kind,
            channel_id: current.kind === "channel" ? current.channel_id : undefined,
            channel: channel(),
            topic: topic(),
            user_ids: current.kind === "dm" ? current.user_ids : [],
            users: state.users,
            content: typed,
            realm: state.realm,
        });
        if (invalid !== undefined) {
            set_error(invalid);
            if (invalid.field !== "content") {
                shake();
            }
            focus_field(invalid.field);
            return;
        }
        let to: Parameters<AppActions["send_message"]>[0];
        if (current.kind === "dm") {
            to = {kind: "dm", user_ids: current.user_ids};
        } else if (current.channel_id === undefined) {
            return;
        } else {
            to = {kind: "channel", channel_id: current.channel_id, topic: topic_to_send(topic())};
        }

        const message_content = content_to_send(typed);
        // The local echo shows the message at once, so clear the box
        // now rather than when the server answers. The message is
        // kept as a draft until then.
        const draft_id = compose.start_sending();
        hide_preview();
        set_error(undefined);
        textarea?.focus();
        try {
            await actions.send_message(to, message_content);
            if (draft_id !== undefined) {
                compose.sent(draft_id);
            }
        } catch (send_error) {
            if (draft_id !== undefined) {
                compose.send_failed(draft_id);
            }
            // Give the text back from its draft, unless the user
            // typed something since.
            if (compose.snapshot().content === "") {
                compose.start(
                    {
                        message_type: to.kind,
                        trigger: "reply_button",
                        ...(to.kind === "channel"
                            ? {channel_id: to.channel_id, topic: to.topic}
                            : {user_ids: to.user_ids}),
                    },
                    props.narrow,
                );
            }
            set_error({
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

    const is_mac = has_mac_keyboard();

    async function change_enter_sends(enter_sends: boolean): Promise<void> {
        // As in Zulip, to go on typing.
        textarea?.focus();
        try {
            await actions.set_enter_sends(enter_sends);
        } catch {
            // The setting goes back, and the hint shows it.
        }
    }

    function format(type: FormatType): void {
        if (textarea !== undefined) {
            apply_selection(textarea, format_text(textarea_selection(textarea), type));
        }
    }

    function on_emoji_button(anchor: HTMLButtonElement): void {
        if (textarea === undefined) {
            return;
        }
        const field = textarea;
        if (props.on_emoji_button === undefined) {
            const selection = textarea_selection(field);
            apply_selection(field, {
                text:
                    selection.text.slice(0, selection.start) +
                    ":" +
                    selection.text.slice(selection.end),
                start: selection.start + 1,
                end: selection.start + 1,
            });
            return;
        }
        props.on_emoji_button({
            anchor,
            insert_emoji(emoji_name) {
                apply_selection(field, insert_inline(textarea_selection(field), `:${emoji_name}:`));
            },
        });
    }

    function insert_newline(field: HTMLTextAreaElement): void {
        field.setRangeText("\n", field.selectionStart, field.selectionEnd, "end");
        compose.set_content(field.value);
        clear_error("content", "send");
    }

    function clear_error(...fields: ComposeBoxError["field"][]): void {
        const current = error();
        if (current !== undefined && fields.includes(current.field)) {
            set_error(undefined);
        }
    }

    function set_recipient(new_recipient: ComposeRecipient): void {
        compose.set_recipient(new_recipient);
        clear_error("channel", "dm", "topic");
    }

    return (
        <section
            ref={(element) => {
                compose_element = element;
            }}
            class={["compose", {"compose-open": open()}]}
            aria-label={$t({defaultMessage: "Compose"})}
        >
            <Show when={!open()}>
                <div class="compose-bar">
                    <button
                        ref={(element) => {
                            reply_button = element;
                        }}
                        type="button"
                        class="compose-reply-button"
                        onClick={() => {
                            start({
                                message_type: props.narrow.kind === "dm" ? "dm" : "channel",
                                trigger: "reply_button",
                            });
                        }}
                    >
                        <span class="compose-reply-button-label">
                            {reply_button_label(props.narrow, state)}
                        </span>
                    </button>
                    <button
                        type="button"
                        class="compose-bar-button compose-new-conversation-button"
                        onClick={() => {
                            start({
                                message_type: "channel",
                                trigger: "new_conversation",
                                keep_composebox_empty: true,
                            });
                        }}
                    >
                        {$t({defaultMessage: "Start new conversation"})}
                    </button>
                    <button
                        type="button"
                        class="compose-bar-button compose-new-dm-button"
                        onClick={() => {
                            start({
                                message_type: "dm",
                                trigger: "new_direct_message",
                                keep_composebox_empty: true,
                            });
                        }}
                    >
                        {$t({defaultMessage: "New direct message"})}
                    </button>
                    <button
                        type="button"
                        class="compose-bar-icon-button"
                        aria-label={$t({defaultMessage: "Start new conversation"})}
                        title={$t({defaultMessage: "Start new conversation"})}
                        onClick={() => {
                            // As Zulip's mobile button: no channel or
                            // topic assumed.
                            start({
                                message_type: "channel",
                                trigger: "new_conversation",
                                channel_id: undefined,
                                keep_composebox_empty: true,
                            });
                        }}
                    >
                        <PlusIcon class="compose-bar-icon" />
                    </button>
                </div>
            </Show>
            <Show when={open()}>
                <form
                    class="compose-box"
                    onSubmit={(event) => {
                        event.preventDefault();
                        void send();
                    }}
                >
                    <div class="compose-recipient-row">
                        <Switch>
                            <Match when={recipient().kind === "channel"}>
                                <ChannelSelect
                                    channel_id={channel()?.stream_id}
                                    error_id={
                                        field_error("channel") === undefined
                                            ? undefined
                                            : recipient_hint_id
                                    }
                                    shaking={shaking() && field_error("channel") !== undefined}
                                    on_shake_end={() => {
                                        set_shaking(false);
                                    }}
                                    on_select={(channel_id) => {
                                        set_recipient({
                                            kind: "channel",
                                            channel_id,
                                            topic: topic(),
                                        });
                                        focus_field("topic");
                                    }}
                                    ref={(element) => {
                                        channel_button = element;
                                    }}
                                />
                                <ChevronRightIcon class="compose-recipient-chevron" />
                                <div class="compose-topic-field">
                                    <TopicInput
                                        value={topic()}
                                        on_input={(value) => {
                                            set_recipient({
                                                kind: "channel",
                                                channel_id: channel()?.stream_id,
                                                topic: value,
                                            });
                                        }}
                                        on_enter={() => {
                                            textarea?.focus();
                                        }}
                                        disabled={empty_topic_only()}
                                        placeholder={
                                            empty_topic_only()
                                                ? state.realm.realm_empty_topic_display_name
                                                : $t({defaultMessage: "Topic"})
                                        }
                                        placeholder_is_empty_topic={empty_topic_only()}
                                        max_length={state.realm.max_topic_length}
                                        error_id={
                                            field_error("topic") === undefined
                                                ? undefined
                                                : recipient_hint_id
                                        }
                                        shaking={shaking() && field_error("topic") !== undefined}
                                        on_shake_end={() => {
                                            set_shaking(false);
                                        }}
                                        ref={(element) => {
                                            topic_input = element;
                                        }}
                                    />
                                </div>
                            </Match>
                            <Match when={recipient().kind === "dm"}>
                                <DmRecipientInput
                                    user_ids={(() => {
                                        const current = recipient();
                                        return current.kind === "dm" ? current.user_ids : [];
                                    })()}
                                    on_change={(user_ids) => {
                                        set_recipient({kind: "dm", user_ids});
                                    }}
                                    on_enter={() => {
                                        textarea?.focus();
                                    }}
                                    error_id={
                                        field_error("dm") === undefined
                                            ? undefined
                                            : recipient_hint_id
                                    }
                                    shaking={shaking() && field_error("dm") !== undefined}
                                    on_shake_end={() => {
                                        set_shaking(false);
                                    }}
                                    ref={(element) => {
                                        dm_input = element;
                                    }}
                                />
                            </Match>
                        </Switch>
                        <button
                            type="button"
                            class="compose-close-button"
                            aria-label={$t({defaultMessage: "Close compose box"})}
                            title={$t({defaultMessage: "Close (Esc)"})}
                            onClick={close}
                        >
                            <CloseIcon class="compose-close-icon" />
                        </button>
                    </div>
                    <Show when={field_error("channel", "dm", "topic")}>
                        {(message) => (
                            <p id={recipient_hint_id} class="compose-field-hint" role="alert">
                                {message()}
                            </p>
                        )}
                    </Show>
                    <div
                        class={[
                            "compose-content-field",
                            {
                                "compose-missing-field":
                                    field_error("content", "send") !== undefined,
                            },
                        ]}
                    >
                        <Show when={preview()}>
                            {(current) => (
                                <div
                                    class="compose-preview"
                                    tabindex={0}
                                    role="region"
                                    aria-label={$t({defaultMessage: "Message preview"})}
                                    aria-busy={
                                        current().content !== "" &&
                                        current().rendered === undefined &&
                                        !current().failed
                                            ? "true"
                                            : undefined
                                    }
                                    onKeyDown={(event) => {
                                        // As Zulip's
                                        // handle_enter_key_with_preview_open.
                                        if (event.key !== "Enter") {
                                            return;
                                        }
                                        event.preventDefault();
                                        if (
                                            should_enter_send(
                                                event,
                                                state.user_settings.enter_sends,
                                            )
                                        ) {
                                            void send();
                                        } else {
                                            toggle_preview();
                                        }
                                    }}
                                >
                                    <Switch>
                                        <Match when={current().content === ""}>
                                            <p class="compose-preview-message">
                                                {$t({defaultMessage: "Nothing to preview"})}
                                            </p>
                                        </Match>
                                        <Match when={current().failed}>
                                            <p class="compose-preview-message">
                                                {$t({
                                                    defaultMessage: "Failed to generate preview",
                                                })}
                                            </p>
                                        </Match>
                                        <Match when={current().rendered}>
                                            {(rendered) => (
                                                <RenderedContent
                                                    message={{
                                                        content: rendered(),
                                                        is_stream_wildcard_mentioned: false,
                                                        is_topic_wildcard_mentioned: false,
                                                    }}
                                                />
                                            )}
                                        </Match>
                                    </Switch>
                                </div>
                            )}
                        </Show>
                        <textarea
                            ref={(element) => {
                                textarea = element;
                            }}
                            hidden={preview() !== undefined}
                            class="compose-textarea"
                            rows={1}
                            value={content()}
                            placeholder={placeholder()}
                            aria-label={$t({defaultMessage: "Message"})}
                            aria-invalid={
                                field_error("content", "send") === undefined ? undefined : "true"
                            }
                            aria-describedby={
                                field_error("content", "send") === undefined
                                    ? undefined
                                    : content_hint_id
                            }
                            onInput={(event) => {
                                compose.set_content(event.currentTarget.value);
                                clear_error("content", "send");
                            }}
                            onKeyDown={(event) => {
                                if (event.isComposing) {
                                    return;
                                }
                                const format_type = format_shortcut(event, is_mac);
                                if (format_type !== undefined) {
                                    event.preventDefault();
                                    format(format_type);
                                    return;
                                }
                                if (event.key !== "Enter") {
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
                    <Show when={field_error("content", "send")}>
                        {(message) => (
                            <p id={content_hint_id} class="compose-field-hint" role="alert">
                                {message()}
                            </p>
                        )}
                    </Show>
                    <div class="compose-toolbar">
                        <ComposeToolbar
                            preview_mode={preview() !== undefined}
                            is_mac={is_mac}
                            on_format={format}
                            on_emoji={on_emoji_button}
                        >
                            <button
                                ref={(element) => {
                                    preview_button = element;
                                }}
                                type="button"
                                class="compose-toolbar-button compose-preview-button"
                                aria-label={$t({defaultMessage: "Preview mode"})}
                                title={$t({defaultMessage: "Preview mode"})}
                                aria-pressed={preview() === undefined ? "false" : "true"}
                                aria-keyshortcuts="Alt+P"
                                onClick={toggle_preview}
                            >
                                <PreviewIcon class="compose-toolbar-icon" />
                            </button>
                        </ComposeToolbar>
                        <EnterSendsMenu
                            enter_sends={state.user_settings.enter_sends}
                            is_mac={is_mac}
                            on_change={(enter_sends) => {
                                void change_enter_sends(enter_sends);
                            }}
                        />
                        <button
                            type="submit"
                            class="compose-send-button"
                            aria-label={$t({defaultMessage: "Send"})}
                            title={$t({defaultMessage: "Send"})}
                        >
                            <SendIcon class="compose-send-icon" />
                        </button>
                    </div>
                </form>
            </Show>
        </section>
    );
}
