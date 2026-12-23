import type {JSX} from "@solidjs/web";
import {Portal} from "@solidjs/web";
import {Show, createEffect, createMemo, createSignal, flush, onSettled, untrack} from "solid-js";

import {ComposeDraftsLink, use_compose_draft_count} from "../drafts/compose_drafts_link.tsx";
import {stop_tab_at_ends} from "../focus_trap.ts";
import {hotkey_priority, use_hotkeys} from "../hotkeys/hotkey_dispatcher.ts";
import {report_failure} from "../hotkeys/report_failure.ts";
import {$t} from "../i18n.ts";
import {SendIcon} from "../icons.tsx";
import {min_width_query, user_font_size_px} from "../layout/information_density.ts";
import {create_media_query} from "../layout/media_query.ts";
import {use_tex_renderer} from "../markdown/tex_renderer.ts";
import type {Narrow} from "../narrow_url.ts";
import {use_app} from "../state/app_context.ts";
import {get_channel_info} from "../state/channel_info.ts";
import {is_empty_topic_only_channel} from "../state/topics_policy.ts";
import type {ChannelInfo} from "../state/types.ts";

import {create_compose_banners} from "./compose_banners.tsx";
import type {ComposeBarTool} from "./compose_bar.tsx";
import {ComposeBar} from "./compose_bar.tsx";
import {ComposeCallButtons} from "./compose_call_buttons.tsx";
import "./compose_box.css";
import {use_compose_click_away} from "./compose_click_away.ts";
import {run_compose_command} from "./compose_commands.ts";
import {create_compose_errors} from "./compose_errors.ts";
import {use_field_focus} from "./compose_field_focus.ts";
import {compose_leaving_keys, key_leaves_compose} from "./compose_focus.ts";
import {insert_block, insert_inline} from "./compose_format.ts";
import {ComposeInsertTools} from "./compose_insert_tools.tsx";
import {message_length_status} from "./compose_limit.ts";
import {ComposeLimitIndicator} from "./compose_limit_indicator.tsx";
import {use_page_drops} from "./compose_page_drops.ts";
import {track_shift_key} from "./compose_paste.ts";
import {compose_placeholder} from "./compose_placeholder.ts";
import type {ComposeRecipient} from "./compose_recipient.ts";
import {same_recipient_exactly} from "./compose_recipient.ts";
import {ComposeRecipientRow} from "./compose_recipient_row.tsx";
import {create_compose_replies} from "./compose_replies.ts";
import {create_compose_scheduling} from "./compose_scheduling.tsx";
import {EnterSendsMenu} from "./compose_send_menu.tsx";
import {create_compose_sizing} from "./compose_size.ts";
import {ComposeSizeButton} from "./compose_size_button.tsx";
import type {ComposeStartOptions} from "./compose_state.ts";
import {compose_controller, has_savable_content} from "./compose_state.ts";
import {use_compose_target} from "./compose_target.ts";
import {
    apply_selection,
    has_mac_keyboard,
    text_direction,
    textarea_selection,
} from "./compose_textarea.ts";
import {use_textarea_height} from "./compose_textarea_height.ts";
import {ComposeToolbar} from "./compose_toolbar.tsx";
import {content_to_send, topic_to_send} from "./compose_validate.ts";
import type {ComposeWidgetKind} from "./compose_widget_dialog.tsx";
import {ComposeWidgetDialog} from "./compose_widget_dialog.tsx";
import {create_compose_typeahead} from "./create_compose_typeahead.tsx";
import {UploadFilesButton, create_uploads} from "./create_uploads.tsx";
import {handle_message_field_key, handle_message_field_paste} from "./message_field_events.ts";
import {create_message_preview} from "./message_preview.tsx";
import {PreviewButton} from "./preview_button.tsx";
import {create_textarea_tools} from "./textarea_tools.ts";
import {use_compose_typing} from "./use_compose_typing.ts";

// What the emoji button gets: the button, to place a picker by, and
// a function that inserts an emoji's :name: syntax.
export type EmojiButtonContext = {
    anchor: HTMLButtonElement;
    insert_emoji: (emoji_name: string) => void;
};

// The compose box: a bar with buttons to start a message while
// closed, and the message form while open, as in Zulip.
export function ComposeBox(props: {
    // Undefined in a view that is not a narrow, such as Inbox.
    narrow: Narrow | undefined;
    // In a view that is not a narrow, where a new message starts: in
    // the list of topics of a channel, that channel, as in Zulip.
    start_narrow?: Narrow | undefined;
    // Whether the address names a message to read in the narrow.
    at_message?: boolean;
    // Gets what opens an empty box, for a button outside it.
    new_message_ref?: (start_message: () => void) => void;
    // Opens an emoji picker. Without one, the emoji button types
    // the colon that starts emoji syntax.
    on_emoji_button?: (context: EmojiButtonContext) => void;
}): JSX.Element {
    const {state, actions, account} = use_app();
    track_shift_key();
    const compose = compose_controller(state);

    let textarea: HTMLTextAreaElement | undefined;
    let send_button: HTMLButtonElement | undefined;
    let topic_input: HTMLInputElement | undefined;
    let channel_button: HTMLButtonElement | undefined;
    let dm_input: HTMLInputElement | undefined;
    let compose_element: HTMLElement | undefined;

    const open = (): boolean => compose.snapshot().open;
    const sizing = create_compose_sizing();
    // Typing changes the box at each key, but not where its message
    // goes.
    const recipient = createMemo((): ComposeRecipient => compose.snapshot().recipient, {
        equals: same_recipient_exactly,
    });
    const content = (): string => compose.snapshot().content;
    const channel = (): ChannelInfo | undefined => {
        const current = recipient();
        return current.kind === "channel" && current.channel_id !== undefined
            ? get_channel_info(state, current.channel_id)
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

    // An error from someone else's change, such as deactivating the
    // recipient, may come while the user types. Disabling the field
    // then would drop its focus, and the next letters would be
    // hotkeys, so the field is only read-only until the user leaves it.
    const [content_focused, set_content_focused] = createSignal(false);
    const [topic_focused, set_topic_focused] = createSignal(false);

    const focus_field = use_field_focus({
        is_open: open,
        get_fields: () => ({
            channel: channel_button,
            topic: topic_input,
            dm: dm_input,
            content: textarea,
        }),
    });

    let preview_button: HTMLButtonElement | undefined;
    use_tex_renderer(content);
    const preview = create_message_preview({
        content,
        channel_id() {
            const current = recipient();
            return current.kind === "channel" ? current.channel_id : undefined;
        },
        get_textarea: () => textarea,
        get_button: () => preview_button,
        submit() {
            void send();
        },
    });

    const [dragging_files, set_dragging_files] = createSignal(false);
    const uploads = create_uploads({
        get_textarea: () => textarea,
        before_upload() {
            if (preview.is_shown()) {
                preview.hide();
                flush();
            }
        },
    });

    const errors = create_compose_errors({
        recipient,
        topic,
        content,
        is_uploading: uploads.is_uploading,
        get_compose_element: () => compose_element,
        focus_field,
    });

    const update_typing = use_compose_typing(recipient);

    // Where a message starts, if not from a focused row.
    const place = (): Narrow | undefined => props.narrow ?? props.start_narrow;

    // Returns whether the box opened.
    function start(options: ComposeStartOptions, narrow = place()): boolean {
        preview.hide();
        errors.clear();
        const field = compose.start(options, narrow);
        if (field === undefined) {
            return false;
        }
        focus_field(field, field === "channel");
        return true;
    }

    // Requests from outside the box, such as quoting a message.
    onSettled(() =>
        compose.handle_requests((request) => {
            switch (request.kind) {
                case "start":
                    start(request.options);
                    flush();
                    return;
                case "focus":
                    preview.hide();
                    focus_field(request.field);
                    flush();
                    return;
                case "insert_block":
                    if (textarea?.isConnected === true) {
                        preview.hide();
                        flush();
                        apply_selection(
                            textarea,
                            insert_block(textarea_selection(textarea), request.text),
                        );
                    }
                    return;
                case "insert_inline":
                    if (textarea?.isConnected === true) {
                        preview.hide();
                        flush();
                        apply_selection(
                            textarea,
                            insert_inline(textarea_selection(textarea), request.text),
                        );
                    }
                    return;
                case "replace":
                    uploads.replace(request.text, request.replacement);
                    return;
            }
        }),
    );

    function close(): void {
        errors.clear();
        scheduling.forget();
        preview.hide();
        set_widget_dialog(undefined);
        // The draft has no placeholders of files that did not upload.
        const text = uploads.without_placeholders(content());
        if (text !== content()) {
            compose.set_content(text);
        }
        uploads.abort();
        update_typing(undefined);
        // The focus goes to the page with the box, as in Zulip, so
        // that the keys act on the messages again: also the key that
        // closed the box, such as an arrow key in an empty message.
        compose.cancel();
        flush();
    }

    // The box follows the narrow as in Zulip: it closes for reading,
    // and opens for a direct message conversation.
    createEffect(
        () => props.narrow,
        (narrow) => {
            errors.clear();
            // Untracked: the box follows a new narrow only.
            const field = untrack(() => compose.on_narrow(narrow, props.at_message));
            // As compose_actions.start and cancel, which end preview
            // mode.
            if (field !== undefined || !compose.is_open()) {
                preview.hide();
            }
            // The box closes only with no new text, so uploads, which
            // are new text, rarely run here.
            if (!compose.is_open()) {
                uploads.abort();
            }
            if (field !== undefined) {
                focus_field(field);
            }
        },
    );

    // As Zulip's make_compose_box_original_size on closing the box.
    createEffect(open, (is_open) => {
        if (!is_open) {
            sizing.set_size("original");
        }
    });

    use_textarea_height({
        is_open: open,
        content,
        sizing,
        get_textarea: () => textarea,
    });

    // Zulip's compose keyboard shortcuts: c starts a new topic, x a
    // new direct message, Esc closes the box and Alt+P toggles preview
    // mode.
    use_hotkeys({
        keys: ["Escape", "Alt+P"],
        priority: hotkey_priority.compose,
        while_typing: true,
        run(key) {
            if (key === "Alt+P") {
                const editor = compose.last_editor();
                if (editor !== undefined) {
                    editor.toggle_preview();
                    return true;
                }
            }
            if (!open()) {
                return false;
            }
            if (key === "Alt+P") {
                preview.toggle();
                return true;
            }
            // As in Zulip, a first Esc clears an error.
            if (errors.error() !== undefined) {
                errors.clear();
                return true;
            }
            close();
            return true;
        },
    });
    // As Zulip's process_enter_key and process_cmd_or_ctrl_enter_key,
    // with the focus on the preview's button or nowhere. Enter alone
    // presses a button that has the focus.
    use_hotkeys({
        keys: ["Enter", "Ctrl+Enter", "Cmd+Enter"],
        priority: hotkey_priority.compose,
        run(key, event) {
            if (!preview.is_shown() || (key === "Enter" && event.target !== document.body)) {
                return false;
            }
            preview.handle_enter(event);
            return true;
        },
    });
    use_compose_click_away({
        compose_element: () => compose_element,
        is_open: open,
        focus_message: () => textarea?.focus(),
        close,
    });
    // The box's own menus and typeahead took their arrow keys before
    // this. The feed, which comes after the box, then handles the key.
    use_hotkeys({
        keys: compose_leaving_keys,
        priority: hotkey_priority.compose,
        while_typing: true,
        run(key) {
            if (key_leaves_compose(key, compose.snapshot(), document.activeElement)) {
                close();
            }
            return false;
        },
    });
    const target = use_compose_target({
        state,
        narrow: () => props.narrow,
        focus_message: () => textarea?.focus(),
    });
    use_hotkeys({
        keys: ["C", "X"],
        priority: hotkey_priority.compose,
        run(key) {
            if (open()) {
                return false;
            }
            start({
                message_type: key === "C" ? "channel" : "dm",
                trigger: "compose_hotkey",
                keep_composebox_empty: true,
            });
            return true;
        },
    });
    const replies = create_compose_replies({
        narrow: () => props.narrow,
        start_narrow: () => props.start_narrow,
        is_open: open,
        start,
        get_textarea: () => textarea,
    });

    use_page_drops({
        is_open: open,
        open_box() {
            // As Zulip, the files go into the message, which gets the
            // focus even where there is no recipient yet.
            if (replies.reply_with_files()) {
                focus_field("content");
            }
        },
        on_files: uploads.upload_dropped,
    });

    // Empties the box without keeping what was in it as a draft.
    function clear_sent(): void {
        const draft_id = compose.start_sending();
        if (draft_id !== undefined) {
            compose.sent(draft_id);
        }
        sizing.set_size("original");
        preview.hide();
        update_typing(undefined);
    }

    function focus_message(): void {
        // The text is hidden until the end of its preview has rendered.
        flush();
        textarea?.focus();
    }

    // Whether the content was a command, such as /dark, rather than a
    // message. Commands have no recipient, so nothing else is checked.
    function run_command(): boolean {
        if (!run_compose_command(state, account, content())) {
            return false;
        }
        clear_sent();
        errors.clear();
        focus_message();
        return true;
    }

    async function send(wildcard_acknowledged = false): Promise<void> {
        scheduling.forget_to_confirm();
        if (run_command()) {
            return;
        }
        const typed = content();
        const to = errors.validated_recipient(wildcard_acknowledged);
        if (to === undefined) {
            return;
        }
        const sent_to = banner_recipient();
        scheduling.forget();

        const message_content = content_to_send(typed);
        // The local echo shows the message at once, so clear the box
        // now rather than when the server answers. The message is
        // kept as a draft until then.
        const draft_id = compose.start_sending();
        // As Zulip's echo, before the message shows in the feed.
        sizing.set_size("original");
        banners.on_sending();
        preview.hide();
        update_typing(undefined);
        errors.clear();
        focus_message();
        try {
            await actions.send_message(to, message_content, {
                on_delivered_late() {
                    if (draft_id !== undefined) {
                        compose.sent(draft_id);
                    }
                },
                on_sent(sent) {
                    banners.on_sent(sent_to, sent);
                },
            });
            if (draft_id !== undefined) {
                compose.sent(draft_id);
            }
        } catch {
            // As in Zulip, the message stays in the feed, marked
            // failed, to retry or dismiss there, so the box shows no
            // error. Its draft stays too.
            if (draft_id !== undefined) {
                compose.send_failed(draft_id);
            }
        }
    }

    const scheduling = create_compose_scheduling({
        is_open: open,
        start,
        focus_message: () => textarea?.focus(),
        run_command,
        validated_recipient: errors.validated_recipient,
        get_content: () => content_to_send(content()),
        clear_error() {
            errors.clear();
        },
        clear_sent() {
            clear_sent();
            // Shows the text again, for the focus.
            flush();
        },
    });

    const is_mac = has_mac_keyboard();
    // Zulip's sm breakpoint. Below, the drafts link moves into the send
    // menu. Keep in sync with compose_drafts_link.css.
    const has_room_for_drafts_link = create_media_query(() =>
        min_width_query(576, user_font_size_px(state.settings_data)),
    );
    const draft_count = use_compose_draft_count();

    onSettled(() => {
        props.new_message_ref?.(() => {
            start({
                message_type: "channel",
                trigger: "new_conversation",
                channel_id: undefined,
                keep_composebox_empty: true,
            });
        });
    });

    async function change_enter_sends(enter_sends: boolean): Promise<void> {
        // As in Zulip, to go on typing.
        textarea?.focus();
        await report_failure(state, actions.set_enter_sends(enter_sends));
    }

    // As Zulip's "Save draft and start a new message".
    function start_new_message(): void {
        compose.start_new_message();
        scheduling.forget();
        preview.hide();
        update_typing(undefined);
        errors.clear();
        focus_message();
    }

    // The poll or to-do list dialog, while it is open.
    const [widget_dialog, set_widget_dialog] = createSignal<ComposeWidgetKind | undefined>(
        undefined,
    );

    const length_level = (): ReturnType<typeof message_length_status>["level"] =>
        message_length_status(content(), state.realm.max_message_length).level;

    const send_tooltip = (): string =>
        errors.send_disabled_reason() ?? $t({defaultMessage: "Send"});

    function close_widget_dialog(): void {
        set_widget_dialog(undefined);
        flush();
        textarea?.focus();
    }

    // As Zulip's add-poll and add-todo-list handlers.
    function add_widget(content_to_add: string): void {
        close_widget_dialog();
        tools.insert_inline(content_to_add);
    }

    // Writes the character that opens suggestions.
    function insert_typeahead_start(field: HTMLTextAreaElement, character: string): void {
        const {text, start, end} = textarea_selection(field);
        apply_selection(field, {
            text: text.slice(0, start) + character + text.slice(end),
            start: start + 1,
            end: start + 1,
        });
    }

    function on_emoji_button(anchor: HTMLButtonElement): void {
        if (textarea === undefined) {
            return;
        }
        const field = textarea;
        if (props.on_emoji_button === undefined) {
            insert_typeahead_start(field, ":");
            return;
        }
        props.on_emoji_button({
            anchor,
            insert_emoji(emoji_name) {
                apply_selection(field, insert_inline(textarea_selection(field), `:${emoji_name}:`));
            },
        });
    }

    // Opens the box from the closed one's mention or emoji button.
    function reply_with(tool: ComposeBarTool): void {
        replies.reply();
        flush();
        if (!open()) {
            return;
        }
        if (tool === "mention") {
            if (textarea !== undefined) {
                insert_typeahead_start(textarea, "@");
            }
            return;
        }
        compose_element?.querySelector<HTMLElement>(".compose-emoji-button")?.click();
    }

    // Mentions, emoji and other suggestions for the message, as the
    // web app's compose typeahead. It takes keys before the box.
    const typeahead = create_compose_typeahead({
        get_textarea: () => textarea,
        set_content(value) {
            compose.set_content(value);
            errors.clear("content");
        },
        get_context() {
            const current = recipient();
            if (current.kind === "dm") {
                return {dm_user_ids: current.user_ids};
            }
            return current.channel_id === undefined
                ? {}
                : {channel_id: current.channel_id, topic: topic()};
        },
    });
    const tools = create_textarea_tools({
        get_textarea: () => textarea,
        offer_code_languages: typeahead.offer_code_languages,
    });

    // Where the message goes, with the topic it would be sent to.
    function banner_recipient(): ComposeRecipient {
        const current = recipient();
        return current.kind === "channel" ? {...current, topic: topic_to_send(topic())} : current;
    }

    // Errors, warnings and notices above the compose box.
    const banners = create_compose_banners({
        open,
        narrow: () => props.narrow,
        recipient: banner_recipient,
        content,
        error: errors.error,
        error_id: errors.hint_id,
        clear_error() {
            errors.clear();
        },
        is_scheduling: () => scheduling.to_confirm() !== undefined,
        confirm_wildcard() {
            const choice = scheduling.to_confirm();
            void (choice === undefined ? send(true) : scheduling.schedule(choice, true));
        },
        go_to_conversation: target.go,
        upload_file(file) {
            uploads.upload_files([file]);
        },
        get_textarea: () => textarea,
    });

    function set_recipient(new_recipient: ComposeRecipient): void {
        compose.set_recipient(new_recipient);
        errors.clear("channel", "dm", "topic");
    }

    return (
        <section
            ref={(element) => {
                compose_element = element;
            }}
            class={[
                "compose",
                {
                    "compose-open": open(),
                    "compose-intermediate": sizing.size() === "intermediate",
                    "compose-fullscreen": sizing.size() === "full",
                },
            ]}
            aria-label={$t({defaultMessage: "Compose message"})}
            onFocusIn={(event) => {
                compose.set_topic_focused(event.target === topic_input);
            }}
            onFocusOut={() => {
                compose.set_topic_focused(false);
            }}
        >
            <Show when={!open()}>
                <ComposeBar
                    narrow={props.narrow}
                    start_narrow={place()}
                    reply_narrow={replies.reply_narrow()}
                    on_reply={replies.reply}
                    on_start={start}
                    on_reply_with={reply_with}
                />
            </Show>
            <Show when={open()}>
                <form
                    class={["compose-box", {"compose-box-dragging-files": dragging_files()}]}
                    onKeyDown={(event) => {
                        if (event.key === "Tab") {
                            // As in Zulip, Tab does not leave the open box.
                            stop_tab_at_ends(event.currentTarget, event);
                        }
                    }}
                    onSubmit={(event) => {
                        event.preventDefault();
                        void send();
                    }}
                    onDragOver={(event) => {
                        if (event.dataTransfer?.types.includes("Files") === true) {
                            event.preventDefault();
                            set_dragging_files(true);
                        }
                    }}
                    onDragLeave={(event) => {
                        if (
                            !(event.relatedTarget instanceof Node) ||
                            !event.currentTarget.contains(event.relatedTarget)
                        ) {
                            set_dragging_files(false);
                        }
                    }}
                    onDrop={(event) => {
                        set_dragging_files(false);
                        const transfer = event.dataTransfer;
                        if (transfer === null || transfer.files.length === 0) {
                            return;
                        }
                        event.preventDefault();
                        uploads.upload_dropped(transfer);
                    }}
                >
                    {banners.view()}
                    <ComposeRecipientRow
                        tools={
                            <>
                                <ComposeDraftsLink />
                                <ComposeSizeButton
                                    sizing={sizing}
                                    focus_message={() => textarea?.focus()}
                                />
                            </>
                        }
                        recipient={recipient()}
                        channel={channel()}
                        topic={topic()}
                        narrow={props.narrow}
                        target={target}
                        has_banners={banners.are_shown()}
                        has_savable_content={has_savable_content(content())}
                        hint_id={errors.hint_id("channel")}
                        error={errors.recipient_error()}
                        is_dm_permission_error={errors.is_dm_permission_error()}
                        field_error={errors.field_error}
                        is_shaking={errors.is_shaking()}
                        on_shake_end={errors.stop_shaking}
                        refs={{
                            channel(element) {
                                channel_button = element;
                            },
                            topic(element) {
                                topic_input = element;
                            },
                            dm(element) {
                                dm_input = element;
                            },
                        }}
                        on_change={set_recipient}
                        on_topic_focus_change={set_topic_focused}
                        focus_field={focus_field}
                        focus_message={() => textarea?.focus()}
                        on_close={close}
                    />
                    {scheduling.view()}
                    {uploads.view()}
                    <div class="compose-main">
                        <div
                            class={[
                                "compose-content-field",
                                {
                                    "compose-missing-field":
                                        errors.field_error("content") !== undefined,
                                    "compose-approaching-limit": length_level() === "approaching",
                                    "compose-over-limit": length_level() === "over",
                                },
                            ]}
                        >
                            {preview.view()}
                            {typeahead.view()}
                            <textarea
                                ref={(element) => {
                                    textarea = element;
                                }}
                                hidden={preview.is_shown()}
                                disabled={errors.dm_error() !== undefined && !content_focused()}
                                readonly={errors.dm_error() !== undefined}
                                class="compose-textarea"
                                dir={text_direction(content())}
                                rows={1}
                                value={content()}
                                placeholder={compose_placeholder(
                                    recipient(),
                                    {
                                        channel: channel(),
                                        topic: topic(),
                                        topic_focused: topic_focused(),
                                    },
                                    state,
                                )}
                                aria-label={$t({defaultMessage: "Message"})}
                                aria-invalid={
                                    errors.field_error("content") === undefined ? undefined : "true"
                                }
                                aria-describedby={
                                    errors.field_error("content") === undefined
                                        ? undefined
                                        : errors.hint_id("content")
                                }
                                onInput={(event) => {
                                    compose.set_content(event.currentTarget.value);
                                    errors.clear("content");
                                    update_typing(event.currentTarget.value);
                                    typeahead.on_input();
                                    banners.on_input();
                                }}
                                onFocus={() => {
                                    set_content_focused(true);
                                    compose.set_last_editor(undefined);
                                }}
                                onBlur={() => {
                                    set_content_focused(false);
                                    typeahead.on_blur();
                                }}
                                onPaste={(event) => {
                                    handle_message_field_paste(event, {
                                        state,
                                        banner: banners,
                                        uploads,
                                    });
                                }}
                                onKeyDown={(event) => {
                                    if (event.isComposing) {
                                        return;
                                    }
                                    // The typeahead's keys do not send, and
                                    // its Esc does not close the box.
                                    if (typeahead.on_keydown(event)) {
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
                                        leaves_field: (key) =>
                                            key_leaves_compose(
                                                key,
                                                compose.snapshot(),
                                                textarea ?? null,
                                            ),
                                    });
                                }}
                            />
                        </div>
                    </div>
                    <Show when={errors.hint("content")}>
                        {(message) => (
                            <p
                                id={errors.hint_id("content")}
                                class="compose-field-hint"
                                role="alert"
                            >
                                {message()}
                            </p>
                        )}
                    </Show>
                    <div class="compose-toolbar">
                        {/* Send comes first, and shows last, so that Tab
                            and Enter send, as in Zulip. */}
                        <button
                            ref={(element) => {
                                send_button = element;
                            }}
                            type="submit"
                            class={[
                                "compose-send-button",
                                {
                                    "compose-send-button-disabled":
                                        errors.send_disabled_reason() !== undefined,
                                },
                            ]}
                            data-tooltip={send_tooltip()}
                            data-tooltip-hotkey={
                                errors.send_disabled_reason() !== undefined
                                    ? undefined
                                    : state.user_settings.enter_sends
                                      ? "Enter"
                                      : "Ctrl Enter"
                            }
                        >
                            <SendIcon class="compose-send-icon" />
                            <span class="visually-hidden-narrow">
                                {$t({defaultMessage: "Send"})}
                            </span>
                        </button>
                        <EnterSendsMenu
                            enter_sends={state.user_settings.enter_sends}
                            is_mac={is_mac}
                            on_change={(enter_sends) => {
                                void change_enter_sends(enter_sends);
                            }}
                            schedule={{
                                twenty_four_hour_time: state.user_settings.twenty_four_hour_time,
                                schedule_for: scheduling.earlier_time(),
                                // A mention of everyone in a large channel
                                // is confirmed after choosing the time.
                                can_schedule: () => errors.validated_recipient(true) !== undefined,
                                on_schedule(choice) {
                                    void scheduling.schedule(choice);
                                },
                            }}
                            on_new_message={
                                has_savable_content(content()) ? start_new_message : undefined
                            }
                            draft_count={has_room_for_drafts_link() ? undefined : draft_count()}
                        />
                        <ComposeToolbar
                            // As in Zulip, invalid recipients also
                            // turn off the buttons that edit the text.
                            preview_mode={preview.is_shown() || errors.dm_error() !== undefined}
                            is_mac={is_mac}
                            on_format={tools.format}
                            on_emoji={on_emoji_button}
                            tools={
                                <ComposeInsertTools
                                    preview_mode={preview.is_shown()}
                                    insert_inline={tools.insert_inline}
                                    insert_block={tools.insert_block}
                                    content={content}
                                    focus={() => textarea?.focus()}
                                    is_mac={is_mac}
                                />
                            }
                            widgets={{
                                has_content: content() !== "",
                                on_widget: set_widget_dialog,
                            }}
                        >
                            <PreviewButton
                                ref={(element) => {
                                    preview_button = element;
                                }}
                                class="compose-preview-button"
                                preview={preview}
                            />
                            <UploadFilesButton
                                disabled={preview.is_shown() || errors.dm_error() !== undefined}
                                on_files={uploads.upload_files}
                            />
                            <ComposeCallButtons
                                disabled={preview.is_shown() || errors.dm_error() !== undefined}
                                recipient={recipient}
                                insert_block={tools.insert_block}
                                on_error={uploads.add_error}
                            />
                        </ComposeToolbar>
                        <Show when={widget_dialog()}>
                            {(kind) => (
                                // Out of the compose form, which would
                                // otherwise get the dialog's submit.
                                <Portal>
                                    <ComposeWidgetDialog
                                        kind={kind()}
                                        on_submit={add_widget}
                                        on_close={close_widget_dialog}
                                    />
                                </Portal>
                            )}
                        </Show>
                        <ComposeLimitIndicator
                            content={content()}
                            max_message_length={state.realm.max_message_length}
                        />
                    </div>
                </form>
            </Show>
        </section>
    );
}
