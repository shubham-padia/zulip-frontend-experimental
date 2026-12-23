import type {JSX} from "@solidjs/web";
import {Portal} from "@solidjs/web";
import {
    For,
    Match,
    Show,
    Switch,
    createEffect,
    createMemo,
    createSignal,
    createUniqueId,
    flush,
    onSettled,
    untrack,
} from "solid-js";

import {error_text} from "../api/error_text.ts";
import {Button} from "../controls/button.tsx";
import {IconButton} from "../controls/icon_button.tsx";
import {ComposeDraftsLink, use_compose_draft_count} from "../drafts/compose_drafts_link.tsx";
import {stop_tab_at_ends} from "../focus_trap.ts";
import {hotkey_priority, use_hotkeys} from "../hotkeys/hotkey_dispatcher.ts";
import {hotkey_feedback} from "../hotkeys/hotkey_feedback.ts";
import {report_failure} from "../hotkeys/report_failure.ts";
import {$t, intl} from "../i18n.ts";
import {AttachmentIcon, CloseIcon, PlusIcon, PreviewIcon, SendIcon} from "../icons.tsx";
import {min_width_query, user_font_size_px} from "../layout/information_density.ts";
import {create_media_query} from "../layout/media_query.ts";
import {use_tex_renderer} from "../markdown/tex_renderer.ts";
import {feed_selection} from "../message_feed/message_selection.ts";
import {narrow_place} from "../narrow_place.ts";
import type {Narrow} from "../narrow_url.ts";
import {get_recipient_names, is_conversation_with_self, is_valid_user_id} from "../people.ts";
import {open_message} from "../routing/open_view.ts";
import type {ScheduleBannerState} from "../scheduled_messages/schedule_banner.tsx";
import {ScheduleBanner} from "../scheduled_messages/schedule_banner.tsx";
import type {ScheduleChoice} from "../scheduled_messages/schedule_options.tsx";
import {scheduled_message_editing} from "../scheduled_messages/scheduled_message_editing.ts";
import {scheduled_message_compose_options} from "../scheduled_messages/scheduled_messages_data.ts";
import {use_app} from "../state/app_context.ts";
import {find_channel, get_channel_info} from "../state/channel_info.ts";
import {contains_no_partial_conversations} from "../state/narrow_filter.ts";
import {narrow_key} from "../state/narrow_key.ts";
import {
    can_create_new_topics_in_channel,
    can_use_empty_topic,
    is_empty_topic_only_channel,
} from "../state/topics_policy.ts";
import type {AppState, ChannelInfo, Message, MessageRecipient} from "../state/types.ts";
import {LONG_HOVER_DELAY_MS, TooltipHotkeys, create_tooltip} from "../tooltips/tooltip.tsx";
import {topic_display_name} from "../topics.ts";
import {view_reply_target} from "../views/reply_target.ts";

import {ChannelPicker} from "./channel_picker.tsx";
import {create_compose_banners} from "./compose_banners.tsx";
import {ComposeCallButtons} from "./compose_call_buttons.tsx";
import "./compose_box.css";
import {use_compose_click_away} from "./compose_click_away.ts";
import {run_compose_command} from "./compose_commands.ts";
import {compose_leaving_keys, key_leaves_compose} from "./compose_focus.ts";
import type {FormatType} from "./compose_format.ts";
import {format_shortcut, format_text, insert_block, insert_inline} from "./compose_format.ts";
import {ComposeInsertTools} from "./compose_insert_tools.tsx";
import {message_length_status} from "./compose_limit.ts";
import {ComposeLimitIndicator} from "./compose_limit_indicator.tsx";
import {handle_list_indent_key, handle_newline_key} from "./compose_lists.ts";
import {paste_context, paste_handler, track_shift_key} from "./compose_paste.ts";
import type {ComposeRecipient} from "./compose_recipient.ts";
import {same_recipient_exactly} from "./compose_recipient.ts";
import {reply_options, sender_mention} from "./compose_reply.ts";
import {EnterSendsMenu} from "./compose_send_menu.tsx";
import {create_compose_sizing} from "./compose_size.ts";
import {ComposeSizeButton} from "./compose_size_button.tsx";
import type {ComposeFocus, ComposeStartOptions} from "./compose_state.ts";
import {compose_controller, has_savable_content} from "./compose_state.ts";
import {use_compose_target} from "./compose_target.ts";
import {ComposeTargetButton} from "./compose_target_button.tsx";
import {
    apply_selection,
    handle_page_key,
    has_mac_keyboard,
    is_after_code_fence,
    replace_in_textarea,
    text_direction,
    textarea_selection,
} from "./compose_textarea.ts";
import {ComposeToolbar} from "./compose_toolbar.tsx";
import {create_typing_status, typing_recipient} from "./compose_typing.ts";
import {
    contains_folder,
    folder_upload_error,
    replace_text,
    upload_error,
    upload_markdown,
    upload_placeholder,
} from "./compose_upload.ts";
import type {ComposeError, ComposeField} from "./compose_validate.ts";
import {
    content_to_send,
    dm_permission_error,
    dm_recipient_error,
    topic_to_send,
    validate_compose,
} from "./compose_validate.ts";
import type {ComposeWidgetKind} from "./compose_widget_dialog.tsx";
import {ComposeWidgetDialog} from "./compose_widget_dialog.tsx";
import {create_compose_typeahead} from "./create_compose_typeahead.tsx";
import {DmRecipientInput} from "./dm_recipient_input.tsx";
import {should_enter_send} from "./enter_sends.ts";
import {create_message_preview} from "./message_preview.tsx";
import {RecipientError} from "./recipient_error.tsx";
import {is_topic_reply_blocked, reply_blocked_reason} from "./reply_permission.ts";
import {handle_tab_to_submit} from "./tab_to_submit.ts";
import {TopicInput} from "./topic_input.tsx";

// A file uploading into the message.
type ComposeUpload = {
    id: number;
    filename: string;
    // From 0 to 1.
    progress: number;
    placeholder: string;
    controller: AbortController;
    // Whether the file is in the message, while its progress bar
    // stays full for a moment.
    done: boolean;
};

// As Zulip's upload.ts, a finished upload's progress bar stays full
// for a moment, so that the user sees it finish.
const UPLOAD_DONE_DELAY_MS = 1100;

// The label of the closed compose box's reply button, as Zulip's
// compose_closed_ui: it names a conversation, but not a channel, where
// a reply has no topic yet. The narrow is the selected message's, the
// view's, or in Inbox and Recent conversations, the focused row's.
export function reply_button_label(narrow: Narrow | undefined, state: AppState): string {
    const {channel_id, topic, user_ids} = narrow_place(narrow);
    if (user_ids?.every((user_id) => is_valid_user_id(user_id, state)) === true) {
        if (is_conversation_with_self(user_ids, state)) {
            return $t({defaultMessage: "Write yourself a note"});
        }
        return $t(
            {defaultMessage: "Message {recipient_names}"},
            {
                recipient_names: intl.formatList(
                    get_recipient_names(user_ids, state, {show_muted_names: true}),
                ),
            },
        );
    }
    const channel_name =
        channel_id === undefined ? undefined : find_channel(state, channel_id)?.name;
    if (channel_name === undefined || topic === undefined) {
        return $t({defaultMessage: "Compose message"});
    }
    return $t(
        {defaultMessage: "Message #{channel_name} > {topic_name}"},
        {channel_name, topic_name: topic_display_name(topic, state.realm)},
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
    // Undefined in a view that is not a narrow, such as Inbox.
    narrow: Narrow | undefined;
    // In a view that is not a narrow, where a new message starts: in
    // the list of topics of a channel, that channel, as in Zulip.
    start_narrow?: Narrow | undefined;
    // Opens an emoji picker. Without one, the emoji button types
    // the colon that starts emoji syntax.
    on_emoji_button?: (context: EmojiButtonContext) => void;
}): JSX.Element {
    const {state, actions, account} = use_app();
    track_shift_key();
    const compose = compose_controller(state);
    const recipient_hint_id = createUniqueId();
    const content_hint_id = createUniqueId();

    let textarea: HTMLTextAreaElement | undefined;
    let send_button: HTMLButtonElement | undefined;
    let topic_input: HTMLInputElement | undefined;
    let channel_button: HTMLButtonElement | undefined;
    let dm_input: HTMLInputElement | undefined;
    let reply_button: HTMLButtonElement | undefined;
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

    const [error, set_error] = createSignal<ComposeError | undefined>(undefined);
    const field_error = (...fields: ComposeField[]): string | undefined => {
        const current = error();
        return current !== undefined && fields.includes(current.field)
            ? current.message
            : undefined;
    };
    // As in the web app, invalid direct message recipients show their
    // error at once, not only on sending, and disable the message
    // field until they change.
    const dm_error = createMemo((): string | undefined => {
        const current = recipient();
        return current.kind === "dm" ? dm_recipient_error(current.user_ids, state) : undefined;
    });
    const dm_permission = (): string | undefined => {
        const current = recipient();
        return current.kind === "dm" ? dm_permission_error(current.user_ids, state) : undefined;
    };
    // An error with a banner shows there, rather than under its
    // field.
    const hint = (...fields: ComposeField[]): string | undefined =>
        error()?.banner === undefined ? field_error(...fields) : undefined;
    const hint_id = (field: ComposeField): string =>
        field === "content" ? content_hint_id : recipient_hint_id;
    const recipient_error = (): string | undefined => hint("channel", "dm", "topic") ?? dm_error();
    const [shaking, set_shaking] = createSignal(false);
    // A banner about scheduling the message.
    const [schedule_banner, set_schedule_banner] = createSignal<ScheduleBannerState | undefined>(
        undefined,
    );
    // When to send a message whose wildcard mention the user has yet to
    // confirm, rather than now.
    const [schedule_to_confirm, set_schedule_to_confirm] = createSignal<ScheduleChoice | undefined>(
        undefined,
    );
    // The scheduled message that the box edits: saving it, or
    // scheduling it at another time, changes it rather than
    // scheduling a new one.
    const [editing, set_editing] = createSignal<
        {scheduled_message_id: number; timestamp: number} | undefined
    >(undefined);

    const [topic_focused, set_topic_focused] = createSignal(false);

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
            const names = intl.formatList(
                get_recipient_names(current.user_ids, state, {show_muted_names: true}),
            );
            const [user_id] = current.user_ids;
            const status =
                current.user_ids.length === 1 && user_id !== undefined
                    ? state.user_status_texts[user_id]
                    : undefined;
            return status === undefined || status === ""
                ? $t({defaultMessage: "Message {recipient_names}"}, {recipient_names: names})
                : $t(
                      {defaultMessage: "Message {recipient_name} ({recipient_status})"},
                      {recipient_name: names, recipient_status: status},
                  );
        }
        const channel_name = channel()?.name;
        if (channel_name === undefined) {
            return $t({defaultMessage: "Compose your message here"});
        }
        let topic_name = topic_to_send(topic());
        if (topic_name === "") {
            // While the user may be about to type a topic, too.
            if (!can_use_empty_topic(state, channel()) || topic_focused()) {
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
    // open_picker: also opens the channel picker, as Zulip does when
    // the box opens with no channel.
    const [focus_request, set_focus_request] = createSignal<{
        field: ComposeFocus;
        done: boolean;
        open_picker?: boolean;
    }>({field: "content", done: true}, {equals: false});
    function focus_field(field: ComposeFocus, open_picker = false): void {
        set_focus_request({field, done: false, open_picker});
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
            const picker_id = channel_button?.getAttribute("popovertarget");
            if (request.open_picker === true && element === channel_button && picker_id) {
                document
                    .querySelector<HTMLElement>(`[id="${CSS.escape(picker_id)}"]`)
                    ?.showPopover();
            }
            if (element === textarea) {
                textarea.selectionStart = textarea.value.length;
                textarea.selectionEnd = textarea.value.length;
            }
        },
    );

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

    // Uploads, as in Zulip's upload.ts.
    const [uploads, set_uploads] = createSignal<ComposeUpload[]>([]);
    const is_uploading = (): boolean => uploads().some((upload) => !upload.done);
    const [upload_errors, set_upload_errors] = createSignal<{id: number; message: string}[]>([]);
    const [dragging_files, set_dragging_files] = createSignal(false);
    let upload_count = 0;
    let file_input: HTMLInputElement | undefined;

    function add_upload_error(message: string): void {
        upload_count += 1;
        const error_id = upload_count;
        set_upload_errors((errors) => [...errors, {id: error_id, message}]);
    }

    // Replaces an upload's placeholder in the message, wherever the
    // user moved it, without moving the focus.
    function replace_placeholder(placeholder: string, replacement: string): boolean {
        if (!replace_in_textarea(textarea, placeholder, replacement)) {
            return false;
        }
        // A quote can be taller than the box. Someone writing at the
        // end goes on seeing it, once the box has grown.
        if (
            textarea !== undefined &&
            textarea.selectionStart === textarea.value.length &&
            document.activeElement === textarea
        ) {
            flush();
            textarea.scrollTop = textarea.scrollHeight;
        }
        return true;
    }

    async function upload_file(file: File): Promise<void> {
        upload_count += 1;
        const id = upload_count;
        const placeholder = upload_placeholder(file.name);
        if (textarea !== undefined) {
            apply_selection(textarea, insert_block(textarea_selection(textarea), placeholder, 1));
        }
        const controller = new AbortController();
        set_uploads((current) => [
            ...current,
            {id, filename: file.name, progress: 0, placeholder, controller, done: false},
        ]);
        try {
            const result = await actions.upload_file(file, {
                signal: controller.signal,
                on_progress(progress) {
                    set_uploads((current) =>
                        current.map((upload) =>
                            upload.id === id ? {...upload, progress} : upload,
                        ),
                    );
                },
            });
            const markdown = upload_markdown(file.type, result, state.realm.zulip_feature_level);
            // As Zulip, insert the link where the placeholder went
            // missing.
            if (!replace_placeholder(placeholder, markdown) && textarea?.isConnected === true) {
                apply_selection(textarea, insert_inline(textarea_selection(textarea), markdown));
            }
            set_uploads((current) =>
                current.map((upload) =>
                    upload.id === id ? {...upload, progress: 1, done: true} : upload,
                ),
            );
            await new Promise((resolve) => {
                window.setTimeout(resolve, UPLOAD_DONE_DELAY_MS);
            });
        } catch (request_error) {
            if (!controller.signal.aborted) {
                replace_placeholder(placeholder, "");
                add_upload_error(
                    error_text(request_error, $t({defaultMessage: "An unknown error occurred."})),
                );
            }
        } finally {
            set_uploads((current) => current.filter((upload) => upload.id !== id));
        }
    }

    function upload_files(files: File[]): void {
        if (files.length === 0) {
            return;
        }
        // A new attempt supersedes the errors of earlier ones.
        set_upload_errors([]);
        if (state.realm.max_file_upload_size_mib === 0) {
            add_upload_error(upload_error(files[0]!, state.realm) ?? "");
            return;
        }
        if (preview.is_shown()) {
            preview.hide();
            flush();
        }
        for (const file of files) {
            const error_message = upload_error(file, state.realm);
            if (error_message === undefined) {
                void upload_file(file);
            } else {
                add_upload_error(error_message);
            }
        }
    }

    function cancel_upload(upload: ComposeUpload): void {
        upload.controller.abort();
        replace_placeholder(upload.placeholder, "");
        textarea?.focus();
    }

    // As Zulip's compose_upload_cancel, when the box closes.
    function abort_uploads(): void {
        for (const upload of untrack(uploads)) {
            upload.controller.abort();
        }
        set_uploads([]);
        set_upload_errors([]);
    }

    // The message without the placeholders of its uploads, so that
    // its draft has none.
    function remove_upload_placeholders(): void {
        let message_content = content();
        for (const upload of uploads()) {
            message_content =
                replace_text({text: message_content, start: 0, end: 0}, upload.placeholder, "")
                    ?.text ?? message_content;
        }
        if (message_content !== content()) {
            compose.set_content(message_content);
        }
    }

    // Typing notifications, as in Zulip's typing.ts.
    const typing = create_typing_status({
        now: () => Date.now(),
        notify(to, op) {
            actions.set_typing_status(to, op);
        },
        set_timeout: (callback, milliseconds) => window.setTimeout(callback, milliseconds),
        clear_timeout(timer) {
            window.clearTimeout(timer);
        },
    });

    // The text is an argument, since the compose state shows a new
    // text only after a flush.
    function update_typing(message_content: string | undefined): void {
        typing.update(
            message_content === undefined
                ? undefined
                : typing_recipient(recipient(), message_content, state),
            {
                started_wait: state.realm.server_typing_started_wait_period_milliseconds,
                stopped_wait: state.realm.server_typing_stopped_wait_period_milliseconds,
            },
        );
    }

    onSettled(() => {
        // Opened from elsewhere, such as by restoring a draft.
        const requested_focus = compose.take_requested_focus();
        if (requested_focus !== undefined) {
            focus_field(requested_focus);
        }
        return () => {
            update_typing(undefined);
        };
    });

    // Where a message starts, if not from a focused row.
    const place = (): Narrow | undefined => props.narrow ?? props.start_narrow;

    // Returns whether the box opened.
    function start(options: ComposeStartOptions, narrow = place()): boolean {
        preview.hide();
        set_error(undefined);
        const field = compose.start(options, narrow);
        if (field === undefined) {
            return false;
        }
        focus_field(field, field === "channel");
        return true;
    }

    // What the reply button and r reply to: the narrow, or in Inbox
    // and Recent conversations, the focused row's conversation.
    const reply_target = view_reply_target(state);
    // In a narrow, the reply button names and replies to the selected
    // message's conversation, as Zulip's compose_closed_ui and
    // respond_to_message.
    const selected_message = (): Message | undefined => {
        if (props.narrow === undefined) {
            return undefined;
        }
        const message_id = feed_selection(state).selected_id();
        return message_id === undefined ? undefined : state.messages[message_id];
    };
    const reply_narrow = (): Narrow | undefined => {
        const message = selected_message();
        if (message === undefined) {
            return props.narrow ?? reply_target.target();
        }
        if (message.type === "stream") {
            return {kind: "topic", channel_id: message.stream_id, topic: message.topic};
        }
        const others = message.recipient_ids.filter((user_id) => user_id !== state.current_user_id);
        return {kind: "dm", user_ids: others.length > 0 ? others : [state.current_user_id]};
    };
    const reply_blocked = createMemo(() => reply_blocked_reason(reply_narrow(), state));
    // Inbox and Recent conversations select a conversation.
    const reply_tooltip = (): string =>
        props.narrow === undefined
            ? $t({defaultMessage: "Reply to selected conversation"})
            : $t({defaultMessage: "Reply to selected message"});
    const new_conversation_tooltip = (): string => {
        const {channel_id} = narrow_place(place());
        const channel = channel_id === undefined ? undefined : state.channels[channel_id];
        if (channel === undefined) {
            return $t({defaultMessage: "New channel message"});
        }
        return can_create_new_topics_in_channel(state, channel)
            ? $t({defaultMessage: "New topic"})
            : $t({defaultMessage: "New message"});
    };
    function reply(): void {
        const message = selected_message();
        if (message !== undefined) {
            reply_to_message(message, "reply_button");
            return;
        }
        const narrow = props.narrow ?? reply_target.current() ?? props.start_narrow;
        if (is_topic_reply_blocked(narrow, state)) {
            show_reply_not_allowed();
            return;
        }
        // As Zulip's "inbox_nofocus": from a channel's row or its list of
        // topics, the message starts at its topic.
        const is_new_topic = props.narrow === undefined && narrow?.kind === "channel";
        start(
            {
                message_type: narrow?.kind === "dm" ? "dm" : "channel",
                trigger: is_new_topic ? "new_conversation" : "reply_button",
            },
            narrow,
        );
    }

    // Requests from outside the box, such as quoting a message.
    onSettled(() =>
        compose.handle_requests((request) => {
            switch (request.kind) {
                case "start":
                    start(request.options);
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
                    replace_placeholder(request.text, request.replacement);
                    return;
            }
        }),
    );

    // As the web app's close button tooltip, which says whether
    // closing saves a draft.
    const close_tooltip = create_tooltip({placement: "top", delay_ms: LONG_HOVER_DELAY_MS});
    function close(): void {
        const had_focus =
            compose_element !== undefined && compose_element.contains(document.activeElement);
        set_error(undefined);
        set_schedule_banner(undefined);
        preview.hide();
        set_widget_dialog(undefined);
        remove_upload_placeholders();
        abort_uploads();
        update_typing(undefined);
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
            // Untracked: the box follows a new narrow only.
            const field = untrack(() => compose.on_narrow(narrow));
            // As compose_actions.start and cancel, which end preview
            // mode.
            if (field !== undefined || !compose.is_open()) {
                preview.hide();
            }
            // The box closes only with no new text, so uploads, which
            // are new text, rarely run here.
            if (!compose.is_open()) {
                abort_uploads();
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

    // Grow the textarea with its content; CSS caps the height. The
    // taller sizes fill the box instead.
    createEffect(
        () => ({content: content(), open: open(), size: sizing.size()}),
        ({size}) => {
            if (textarea === undefined) {
                return;
            }
            if (size !== "original") {
                textarea.style.height = "";
                return;
            }
            textarea.style.height = "auto";
            const height = textarea.scrollHeight + textarea.offsetHeight - textarea.clientHeight;
            textarea.style.height = `${height}px`;
            // As Zulip's autosize_message_content, with 5px for
            // Chrome's rounding.
            sizing.set_automatically_expanded(
                height + 5 >= Number.parseFloat(getComputedStyle(textarea).maxHeight),
            );
        },
    );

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
            if (error() !== undefined) {
                set_error(undefined);
                return true;
            }
            close();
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
    // r and Enter reply to the selected message, and R to its sender
    // in a direct message, as Zulip's respond_to_message. With no
    // message, r and Enter reply to the narrow, as the reply button.
    // @ replies with a mention of the sender.
    const selection = feed_selection(state);
    async function mark_as_read(message_id: number): Promise<void> {
        try {
            await actions.mark_as_read([message_id]);
        } catch {
            // The feed marks it read once the user sees it.
        }
    }
    // As Zulip's compose_actions, for a reply the user may not send.
    function show_reply_not_allowed(): void {
        hotkey_feedback(state).show({
            title: $t({defaultMessage: "Reply not allowed"}),
            text: $t({
                defaultMessage: "You don't have permission to reply to this conversation.",
            }),
        });
    }

    use_hotkeys({
        keys: ["R", "Enter", "Shift+R", "@"],
        priority: hotkey_priority.compose,
        run(key, event) {
            // A view that is not a narrow has its own Enter, and no
            // selected message. In Inbox and Recent conversations, r
            // replies to the focused row, and Shift+R and @ to its last
            // message. Without one, as on an Inbox topic row, they
            // reply as r does, as the web app's respond_to_message.
            if (props.narrow === undefined) {
                if (key === "Enter" || open() || !reply_target.is_taken()) {
                    return false;
                }
                const message_id = reply_target.message_id();
                const message = message_id === undefined ? undefined : state.messages[message_id];
                if (key === "R" || message === undefined) {
                    reply();
                } else {
                    reply_to_message(message, key);
                }
                return true;
            }
            // Enter on a link or button is the browser's.
            if (
                key === "Enter" &&
                event.target instanceof Element &&
                event.target.closest("a, button, summary, [role='button']") !== null
            ) {
                return false;
            }
            const selected_id = selection.current_id();
            const message = selected_id === undefined ? undefined : state.messages[selected_id];
            if (message === undefined) {
                if (key === "Shift+R" || key === "@") {
                    return false;
                }
                // As Zulip's respond_to_message in an empty view: a
                // topic where the user may not post gets no reply, and
                // in its channel the box opens for another channel.
                if (is_topic_reply_blocked(props.narrow, state)) {
                    if (key === "R") {
                        show_reply_not_allowed();
                    }
                    return true;
                }
                start({
                    message_type: props.narrow.kind === "dm" ? "dm" : "channel",
                    trigger: "reply_button",
                });
                return true;
            }
            // As the web app's process_enter_key: from a view that may
            // lack parts of the conversation, such as a search, Enter
            // goes to the message there.
            if (key === "Enter" && !contains_no_partial_conversations(props.narrow)) {
                if (!message.is_local_echo) {
                    open_message(state, message);
                }
                return true;
            }
            if (state.unread_message_ids[message.id] !== undefined && !message.is_local_echo) {
                void mark_as_read(message.id);
            }
            reply_to_message(message, key);
            return true;
        },
    });

    // Replies to a message for r, Shift+R or @, as the web app's
    // respond_to_message and reply_with_mention.
    function reply_to_message(message: Message, key: string): void {
        const opened = start({
            ...reply_options(
                message,
                key === "Shift+R" ? "personal" : "conversation",
                state.current_user_id,
            ),
            ...(key === "@" && {keep_composebox_empty: true}),
        });
        if (!opened) {
            // As Zulip, only the r and @ keys say why. The dialog
            // that asks spectators to log in says it for them.
            if (!state.is_spectator && (key === "R" || key === "@")) {
                show_reply_not_allowed();
            }
            return;
        }
        if (key === "@") {
            flush();
            if (textarea?.isConnected === true) {
                apply_selection(
                    textarea,
                    insert_inline(textarea_selection(textarea), sender_mention(message, state)),
                );
            }
        }
    }

    // As Zulip's upload.initialize: files dropped anywhere else in
    // the app go into the message, or into an open message edit
    // form, else opening the box to reply to the selected message, or
    // to the narrow. An image dragged from within the page is not a
    // file to upload.
    onSettled(() => {
        let dragging_from_page = false;
        const on_dragstart = (): void => {
            dragging_from_page = true;
        };
        const on_dragend = (): void => {
            dragging_from_page = false;
        };
        const on_dragover = (event: DragEvent): void => {
            if (!dragging_from_page && event.dataTransfer?.types.includes("Files") === true) {
                event.preventDefault();
            }
        };
        const on_drop = (event: DragEvent): void => {
            const transfer = event.dataTransfer;
            if (
                event.defaultPrevented ||
                dragging_from_page ||
                transfer === null ||
                transfer.files.length === 0
            ) {
                return;
            }
            event.preventDefault();
            if (!open()) {
                // As Zulip, a message edit form that is open takes the
                // files instead, the last one if there are several.
                const edit_forms = document.querySelectorAll<HTMLFormElement>(
                    ".message-edit-form:has(.message-edit-textarea:not([readonly]))",
                );
                const edit_form = edit_forms[edit_forms.length - 1];
                if (edit_form !== undefined) {
                    edit_form.dispatchEvent(
                        new DragEvent("drop", {cancelable: true, dataTransfer: transfer}),
                    );
                    return;
                }
                const selected_id = selection.current_id();
                const message = selected_id === undefined ? undefined : state.messages[selected_id];
                start(
                    message === undefined
                        ? {
                              message_type: props.narrow?.kind === "dm" ? "dm" : "channel",
                              trigger: "reply_button",
                              keep_composebox_empty: true,
                          }
                        : {
                              ...reply_options(message, "conversation", state.current_user_id),
                              keep_composebox_empty: true,
                          },
                );
                flush();
            }
            if (contains_folder(transfer.items)) {
                set_upload_errors([]);
                add_upload_error(folder_upload_error());
                return;
            }
            upload_files([...transfer.files]);
        };
        document.addEventListener("dragstart", on_dragstart);
        document.addEventListener("dragend", on_dragend);
        document.addEventListener("dragover", on_dragover);
        document.addEventListener("drop", on_drop);
        return () => {
            document.removeEventListener("dragstart", on_dragstart);
            document.removeEventListener("dragend", on_dragend);
            document.removeEventListener("dragover", on_dragover);
            document.removeEventListener("drop", on_drop);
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

    // Why the message can't be sent now, if it can't.
    // wildcard_acknowledged: the user confirmed the warning about a
    // wildcard mention in a large channel.
    function find_error(wildcard_acknowledged: boolean): ComposeError | undefined {
        const current = recipient();
        const channel_id = current.kind === "channel" ? current.channel_id : undefined;
        return validate_compose({
            kind: current.kind,
            channel_id,
            channel: channel_id === undefined ? undefined : state.channels[channel_id],
            unsubscribed_channel:
                channel_id === undefined ? undefined : state.unsubscribed_channels[channel_id],
            topic: topic(),
            user_ids: current.kind === "dm" ? current.user_ids : [],
            users: state.users,
            dm_permission_error: dm_permission(),
            content: content(),
            state,
            upload_in_progress: is_uploading(),
            mention_state: state,
            wildcard_acknowledged,
        });
    }

    // Where the message goes, once the box passes Zulip's checks,
    // or undefined after showing what is wrong.
    function validated_recipient(wildcard_acknowledged = false): MessageRecipient | undefined {
        const invalid = find_error(wildcard_acknowledged);
        if (invalid !== undefined) {
            set_error(invalid);
            if (invalid.banner?.kind === "wildcard_warning") {
                return undefined;
            }
            if (invalid.field !== "content") {
                shake();
            }
            focus_field(invalid.field);
            return undefined;
        }
        const current = recipient();
        if (current.kind === "dm") {
            return {kind: "dm", user_ids: current.user_ids};
        }
        if (current.channel_id === undefined) {
            return undefined;
        }
        return {kind: "channel", channel_id: current.channel_id, topic: topic_to_send(topic())};
    }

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

    // Whether the content was a command, such as /dark, rather than a
    // message. Commands have no recipient, so nothing else is checked.
    function run_command(): boolean {
        if (!run_compose_command(state, account, content())) {
            return false;
        }
        clear_sent();
        set_error(undefined);
        textarea?.focus();
        return true;
    }

    async function send(wildcard_acknowledged = false): Promise<void> {
        set_schedule_to_confirm(undefined);
        if (run_command()) {
            return;
        }
        const typed = content();
        const to = validated_recipient(wildcard_acknowledged);
        if (to === undefined) {
            return;
        }
        const sent_to = banner_recipient();
        // Sending a scheduled message that the box edits sends it
        // now, so it is no longer scheduled.
        const edited = editing();
        if (edited !== undefined) {
            try {
                await actions.delete_scheduled_message(edited.scheduled_message_id);
            } catch (request_error) {
                set_schedule_banner({
                    kind: "error",
                    message: error_text(
                        request_error,
                        $t({defaultMessage: "An unknown error occurred."}),
                    ),
                });
                return;
            }
            set_editing(undefined);
        }
        set_schedule_banner(undefined);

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
        set_error(undefined);
        textarea?.focus();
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

    // Scheduling, as Zulip's compose.schedule_message_to_custom_date:
    // the box empties once the server has the message.
    async function schedule(choice: ScheduleChoice, wildcard_acknowledged = false): Promise<void> {
        if (run_command()) {
            return;
        }
        const to = validated_recipient(wildcard_acknowledged);
        if (to === undefined) {
            set_schedule_to_confirm(choice);
            return;
        }
        set_schedule_to_confirm(undefined);
        set_error(undefined);
        set_schedule_banner(undefined);
        const edited = editing();
        try {
            let scheduled_message_id: number;
            if (edited === undefined) {
                scheduled_message_id = await actions.schedule_message(
                    to,
                    content_to_send(content()),
                    choice.timestamp,
                );
            } else {
                scheduled_message_id = edited.scheduled_message_id;
                await actions.update_scheduled_message(
                    scheduled_message_id,
                    to,
                    content_to_send(content()),
                    choice.timestamp,
                );
                set_editing(undefined);
            }
            clear_sent();
            set_schedule_banner({
                kind: "scheduled",
                scheduled_message_id,
                timestamp: choice.timestamp,
                below_minimum: choice.below_minimum,
            });
        } catch (request_error) {
            set_schedule_banner({
                kind: "error",
                message: error_text(
                    request_error,
                    $t({defaultMessage: "An unknown error occurred."}),
                ),
            });
        }
        textarea?.focus();
    }

    // As Zulip's undo_scheduled_message: the message goes back to
    // the box, no longer scheduled.
    async function undo_schedule(scheduled_message_id: number): Promise<void> {
        const scheduled_message = state.scheduled_messages[scheduled_message_id];
        try {
            await actions.delete_scheduled_message(scheduled_message_id);
        } catch (request_error) {
            set_schedule_banner({
                kind: "error",
                message: error_text(
                    request_error,
                    $t({defaultMessage: "An unknown error occurred."}),
                ),
            });
            return;
        }
        if (scheduled_message === undefined) {
            set_schedule_banner(undefined);
            return;
        }
        start(scheduled_message_compose_options(scheduled_message, state));
        set_schedule_banner({
            kind: "unscheduled",
            timestamp: scheduled_message.scheduled_delivery_timestamp,
        });
    }

    // Edits a scheduled message, such as one clicked in the scheduled
    // messages view, as the web app's open_scheduled_message_in_compose.
    const edit_requests = scheduled_message_editing(state);
    createEffect(
        () => edit_requests.request_count(),
        () => {
            const requested_id = edit_requests.take_request();
            if (requested_id === undefined) {
                return;
            }
            untrack(() => {
                const scheduled_message = state.scheduled_messages[requested_id];
                if (scheduled_message === undefined) {
                    return;
                }
                start(scheduled_message_compose_options(scheduled_message, state));
                set_editing({
                    scheduled_message_id: requested_id,
                    timestamp: scheduled_message.scheduled_delivery_timestamp,
                });
                set_schedule_banner({
                    kind: "editing",
                    timestamp: scheduled_message.scheduled_delivery_timestamp,
                });
            });
        },
    );
    // A scheduled message that is sent or deleted while the box edits
    // it is no longer scheduled, so scheduling the box's message again
    // makes a new one.
    createEffect(
        () => {
            const edited = editing();
            return edited !== undefined &&
                state.scheduled_messages[edited.scheduled_message_id] === undefined
                ? edited
                : undefined;
        },
        (gone) => {
            if (gone !== undefined) {
                set_editing(undefined);
                set_schedule_banner({kind: "unscheduled", timestamp: gone.timestamp});
            }
        },
    );
    // Closing the box, such as for a narrow, ends editing and its
    // banners.
    createEffect(
        () => open(),
        (is_open) => {
            if (!is_open) {
                set_editing(undefined);
                set_schedule_banner(undefined);
            }
        },
    );

    const is_mac = has_mac_keyboard();
    // Zulip's sm breakpoint. Below, the drafts link moves into the send
    // menu. Keep in sync with compose_drafts_link.css.
    const has_room_for_drafts_link = create_media_query(() =>
        min_width_query(576, user_font_size_px(state.settings_data)),
    );
    const draft_count = use_compose_draft_count();

    async function change_enter_sends(enter_sends: boolean): Promise<void> {
        // As in Zulip, to go on typing.
        textarea?.focus();
        await report_failure(state, actions.set_enter_sends(enter_sends));
    }

    // As Zulip's "Save draft and start a new message".
    function start_new_message(): void {
        compose.start_new_message();
        // The draft is no longer the scheduled message.
        set_editing(undefined);
        set_schedule_banner(undefined);
        preview.hide();
        update_typing(undefined);
        set_error(undefined);
        textarea?.focus();
    }

    function format(type: FormatType): void {
        if (textarea !== undefined) {
            apply_selection(textarea, format_text(textarea_selection(textarea), type));
            if (type === "code" && is_after_code_fence(textarea)) {
                typeahead.offer_code_languages();
            }
        }
    }

    // The poll or to-do list dialog, while it is open.
    const [widget_dialog, set_widget_dialog] = createSignal<ComposeWidgetKind | undefined>(
        undefined,
    );

    const length_level = (): ReturnType<typeof message_length_status>["level"] =>
        message_length_status(content(), state.realm.max_message_length).level;

    // Why Send looks disabled, which its tooltip says instead of the
    // key that sends, as the web app's
    // validate_and_update_send_button_status. A click still shows the
    // error.
    const send_disabled_reason = createMemo((): string | undefined => {
        // The user can only confirm a wildcard mention once sending
        // has shown the warning about it.
        const wildcard_warning_shown = error()?.banner?.kind === "wildcard_warning";
        return find_error(!wildcard_warning_shown)?.message;
    });
    const send_tooltip = (): string => send_disabled_reason() ?? $t({defaultMessage: "Send"});

    function close_widget_dialog(): void {
        set_widget_dialog(undefined);
        flush();
        textarea?.focus();
    }

    // As Zulip's add-poll and add-todo-list handlers.
    function add_widget(content_to_add: string): void {
        close_widget_dialog();
        if (textarea !== undefined) {
            apply_selection(textarea, insert_inline(textarea_selection(textarea), content_to_add));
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

    function insert_inline_syntax(syntax: string): void {
        if (textarea !== undefined) {
            apply_selection(textarea, insert_inline(textarea_selection(textarea), syntax));
        }
    }

    function insert_block_syntax(syntax: string, padding_newlines: number): void {
        if (textarea !== undefined) {
            apply_selection(
                textarea,
                insert_block(textarea_selection(textarea), syntax, padding_newlines),
            );
        }
    }

    function clear_error(...fields: ComposeField[]): void {
        const current = error();
        if (current !== undefined && fields.includes(current.field)) {
            set_error(undefined);
        }
    }

    // Mentions, emoji and other suggestions for the message, as the
    // web app's compose typeahead. It takes keys before the box.
    const typeahead = create_compose_typeahead({
        get_textarea: () => textarea,
        set_content(value) {
            compose.set_content(value);
            clear_error("content");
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
        error,
        error_id: hint_id,
        clear_error() {
            set_error(undefined);
        },
        is_scheduling: () => schedule_to_confirm() !== undefined,
        confirm_wildcard() {
            const choice = schedule_to_confirm();
            void (choice === undefined ? send(true) : schedule(choice, true));
        },
        go_to_conversation: target.go,
        upload_file(file) {
            upload_files([file]);
        },
        get_textarea: () => textarea,
    });

    function set_recipient(new_recipient: ComposeRecipient): void {
        compose.set_recipient(new_recipient);
        clear_error("channel", "dm", "topic");
    }

    // The people who sent the view's loaded messages, as the web
    // app's narrow participants, for the topic field to offer.
    const participant_ids = (): number[] => {
        const ids = new Set<number>();
        const message_ids =
            props.narrow === undefined
                ? []
                : (state.narrows[narrow_key(props.narrow)]?.message_ids ?? []);
        for (const message_id of message_ids) {
            const sender_id = state.messages[message_id]?.sender_id;
            if (sender_id !== undefined && state.users[sender_id]?.is_bot !== true) {
                ids.add(sender_id);
            }
        }
        return [...ids];
    };

    // As the web app's recipient dropdown: a channel moves on to the
    // topic; direct messages move on to the recipients while there
    // are none, else to the message.
    function choose_direct_message(): void {
        const current = recipient();
        if (current.kind === "dm") {
            focus_field(current.user_ids.length === 0 ? "dm" : "content");
            return;
        }
        set_recipient({kind: "dm", user_ids: []});
        focus_field("dm");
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
                <div class="compose-bar">
                    <button
                        ref={(element) => {
                            reply_button = element;
                        }}
                        type="button"
                        class="compose-reply-button"
                        // As Zulip's compose_closed_ui, the button is
                        // disabled where the user may not post.
                        disabled={reply_blocked() !== undefined}
                        data-tooltip={reply_blocked() ?? reply_tooltip()}
                        data-tooltip-hotkey={reply_blocked() === undefined ? "R" : undefined}
                        onClick={reply}
                    >
                        <span class="compose-reply-button-label">
                            {reply_button_label(reply_narrow(), state)}
                        </span>
                    </button>
                    <button
                        type="button"
                        class="compose-bar-button compose-new-conversation-button"
                        data-tooltip={new_conversation_tooltip()}
                        data-tooltip-hotkey="C"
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
                        data-tooltip={$t({defaultMessage: "Start a new DM"})}
                        data-tooltip-hotkey="X"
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
                        data-tooltip={$t({defaultMessage: "Start new conversation"})}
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
                        if (contains_folder(transfer.items)) {
                            set_upload_errors([]);
                            add_upload_error(folder_upload_error());
                            return;
                        }
                        upload_files([...transfer.files]);
                    }}
                >
                    {banners.view()}
                    <div
                        class={[
                            "compose-recipient-row",
                            {
                                "compose-recipient-row-quiet":
                                    target.is_here() && recipient_error() === undefined,
                            },
                        ]}
                    >
                        {/* First, and shown last, so that Tab goes from
                            the recipient to the message, as in Zulip. */}
                        <IconButton
                            {...close_tooltip.anchor_props}
                            class="compose-close-button"
                            label={$t({defaultMessage: "Cancel compose"})}
                            tooltip={false}
                            icon={CloseIcon}
                            onClick={close}
                        >
                            <close_tooltip.Tooltip>
                                {() => (
                                    <>
                                        {has_savable_content(content())
                                            ? $t({
                                                  defaultMessage: "Cancel compose and save draft",
                                              })
                                            : $t({defaultMessage: "Cancel compose"})}
                                        <TooltipHotkeys keys={["Esc"]} />
                                    </>
                                )}
                            </close_tooltip.Tooltip>
                        </IconButton>
                        <ChannelPicker
                            channel_id={channel()?.stream_id}
                            is_dm={recipient().kind === "dm"}
                            on_select={(channel_id) => {
                                set_recipient({kind: "channel", channel_id, topic: topic()});
                                focus_field("topic");
                            }}
                            on_select_dm={choose_direct_message}
                            error_id={
                                field_error("channel") === undefined ? undefined : recipient_hint_id
                            }
                            shaking={shaking() && field_error("channel") !== undefined}
                            on_shake_end={() => {
                                set_shaking(false);
                            }}
                            ref={(element) => {
                                channel_button = element;
                            }}
                        />
                        <ComposeTargetButton
                            target={target}
                            narrow={props.narrow}
                            recipient={recipient()}
                            has_banners={banners.are_shown()}
                        />
                        <Switch>
                            <Match when={recipient().kind === "channel"}>
                                <TopicInput
                                    channel_id={channel()?.stream_id}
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
                                    on_focus_change={set_topic_focused}
                                    participant_ids={participant_ids()}
                                    on_select_person={(user_id) => {
                                        set_recipient({kind: "dm", user_ids: [user_id]});
                                        focus_field("content");
                                    }}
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
                                    new_topic_button
                                    names_empty_topic
                                />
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
                                        recipient_error() === undefined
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
                    </div>
                    <Show when={recipient_error()}>
                        {(message) => (
                            <RecipientError
                                id={recipient_hint_id}
                                message={message()}
                                is_dm_permission_error={message() === dm_permission()}
                            />
                        )}
                    </Show>
                    <Show when={schedule_banner()}>
                        {(banner) => (
                            <ScheduleBanner
                                banner={banner()}
                                on_undo={(scheduled_message_id) => {
                                    void undo_schedule(scheduled_message_id);
                                }}
                                on_schedule={(timestamp) => {
                                    void schedule({timestamp, below_minimum: false});
                                }}
                                on_dismiss={() => {
                                    set_schedule_banner(undefined);
                                    textarea?.focus();
                                }}
                            />
                        )}
                    </Show>
                    <Show when={uploads().length > 0 || upload_errors().length > 0}>
                        <ul class="compose-uploads">
                            <For each={uploads()}>
                                {(upload) => (
                                    <li class="compose-upload">
                                        <span class="compose-upload-text">
                                            {$t(
                                                {defaultMessage: "Uploading {filename}…"},
                                                {filename: upload.filename},
                                            )}
                                        </span>
                                        <Show when={!upload.done}>
                                            <Button
                                                variant="quiet"
                                                size="small"
                                                onClick={() => {
                                                    cancel_upload(upload);
                                                }}
                                            >
                                                {$t({defaultMessage: "Cancel"})}
                                            </Button>
                                        </Show>
                                        <span
                                            class="compose-upload-progress"
                                            role="progressbar"
                                            aria-label={upload.filename}
                                            aria-valuemin={0}
                                            aria-valuemax={100}
                                            aria-valuenow={Math.round(upload.progress * 100)}
                                            style={{
                                                "--compose-upload-progress": String(
                                                    upload.progress,
                                                ),
                                            }}
                                        />
                                    </li>
                                )}
                            </For>
                            <For each={upload_errors()}>
                                {(upload_failure) => (
                                    <li class="compose-upload compose-upload-error" role="alert">
                                        <span class="compose-upload-text">
                                            {upload_failure.message}
                                        </span>
                                        <IconButton
                                            class="compose-upload-dismiss"
                                            label={$t({defaultMessage: "Dismiss"})}
                                            icon={CloseIcon}
                                            size="small"
                                            tone="inherit"
                                            onClick={() => {
                                                set_upload_errors((errors) =>
                                                    errors.filter(
                                                        (other) => other.id !== upload_failure.id,
                                                    ),
                                                );
                                                textarea?.focus();
                                            }}
                                        />
                                    </li>
                                )}
                            </For>
                        </ul>
                    </Show>
                    <div class="compose-main">
                        <div
                            class={[
                                "compose-content-field",
                                {
                                    "compose-missing-field": field_error("content") !== undefined,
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
                                disabled={dm_error() !== undefined}
                                class="compose-textarea"
                                dir={text_direction(content())}
                                rows={1}
                                value={content()}
                                placeholder={placeholder()}
                                aria-label={$t({defaultMessage: "Message"})}
                                aria-invalid={
                                    field_error("content") === undefined ? undefined : "true"
                                }
                                aria-describedby={
                                    field_error("content") === undefined
                                        ? undefined
                                        : content_hint_id
                                }
                                onInput={(event) => {
                                    compose.set_content(event.currentTarget.value);
                                    clear_error("content");
                                    update_typing(event.currentTarget.value);
                                    typeahead.on_input();
                                    banners.on_input();
                                }}
                                onFocus={() => {
                                    compose.set_last_editor(undefined);
                                }}
                                onBlur={() => {
                                    typeahead.on_blur();
                                }}
                                onPaste={(event) => {
                                    banners.on_paste(event, event.currentTarget);
                                    if (event.defaultPrevented) {
                                        return;
                                    }
                                    paste_handler(event, event.currentTarget, paste_context(state));
                                    const files = event.clipboardData?.files;
                                    if (files !== undefined && files.length > 0) {
                                        event.preventDefault();
                                        upload_files([...files]);
                                    }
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
                                    const format_type = format_shortcut(event, is_mac);
                                    if (format_type !== undefined) {
                                        event.preventDefault();
                                        format(format_type);
                                        return;
                                    }
                                    if (
                                        handle_tab_to_submit(event, send_button) ||
                                        handle_list_indent_key(event, is_mac) ||
                                        (!key_leaves_compose(
                                            event.key,
                                            compose.snapshot(),
                                            event.currentTarget,
                                        ) &&
                                            handle_page_key(event)) ||
                                        event.key !== "Enter"
                                    ) {
                                        return;
                                    }
                                    if (should_enter_send(event, state.user_settings.enter_sends)) {
                                        event.preventDefault();
                                        void send();
                                        return;
                                    }
                                    handle_newline_key(event);
                                }}
                            />
                            <ComposeSizeButton
                                sizing={sizing}
                                focus_message={() => textarea?.focus()}
                            />
                        </div>
                        <ComposeDraftsLink />
                    </div>
                    <Show when={hint("content")}>
                        {(message) => (
                            <p id={content_hint_id} class="compose-field-hint" role="alert">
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
                                        send_disabled_reason() !== undefined,
                                },
                            ]}
                            data-tooltip={send_tooltip()}
                            data-tooltip-hotkey={
                                send_disabled_reason() !== undefined
                                    ? undefined
                                    : state.user_settings.enter_sends
                                      ? "Enter"
                                      : "Ctrl Enter"
                            }
                        >
                            <SendIcon class="compose-send-icon" />
                            <span class="compose-send-label">{$t({defaultMessage: "Send"})}</span>
                        </button>
                        <EnterSendsMenu
                            enter_sends={state.user_settings.enter_sends}
                            is_mac={is_mac}
                            on_change={(enter_sends) => {
                                void change_enter_sends(enter_sends);
                            }}
                            schedule={{
                                twenty_four_hour_time: state.user_settings.twenty_four_hour_time,
                                schedule_for: (() => {
                                    const banner = schedule_banner();
                                    return banner?.kind === "unscheduled" ||
                                        banner?.kind === "editing"
                                        ? banner.timestamp
                                        : undefined;
                                })(),
                                // A mention of everyone in a large channel
                                // is confirmed after choosing the time.
                                can_schedule: () => validated_recipient(true) !== undefined,
                                on_schedule(choice) {
                                    void schedule(choice);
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
                            preview_mode={preview.is_shown() || dm_error() !== undefined}
                            is_mac={is_mac}
                            on_format={format}
                            on_emoji={on_emoji_button}
                            tools={
                                <ComposeInsertTools
                                    preview_mode={preview.is_shown()}
                                    insert_inline={insert_inline_syntax}
                                    insert_block={insert_block_syntax}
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
                            <button
                                ref={(element) => {
                                    preview_button = element;
                                }}
                                type="button"
                                class="compose-toolbar-button compose-preview-button"
                                aria-label={$t({defaultMessage: "Preview mode"})}
                                data-tooltip={
                                    !preview.is_shown()
                                        ? $t({defaultMessage: "Preview mode"})
                                        : $t({defaultMessage: "Exit preview mode"})
                                }
                                data-tooltip-hotkey="Alt P"
                                aria-pressed={preview.is_shown() ? "true" : "false"}
                                aria-keyshortcuts="Alt+P"
                                onClick={preview.toggle}
                            >
                                <PreviewIcon class="compose-toolbar-icon" />
                            </button>
                            <Show when={state.realm.max_file_upload_size_mib > 0}>
                                <button
                                    type="button"
                                    class="compose-toolbar-button compose-upload-files-button"
                                    aria-label={$t({defaultMessage: "Upload files"})}
                                    data-tooltip={$t({defaultMessage: "Upload files"})}
                                    disabled={preview.is_shown() || dm_error() !== undefined}
                                    onClick={() => {
                                        file_input?.click();
                                    }}
                                >
                                    <AttachmentIcon class="compose-toolbar-icon" />
                                </button>
                                <input
                                    ref={(element) => {
                                        file_input = element;
                                    }}
                                    type="file"
                                    multiple
                                    hidden
                                    class="compose-file-input"
                                    onChange={(event) => {
                                        const files = [...(event.currentTarget.files ?? [])];
                                        // Choosing the same file again
                                        // uploads it again.
                                        event.currentTarget.value = "";
                                        upload_files(files);
                                    }}
                                />
                            </Show>
                            <ComposeCallButtons
                                disabled={preview.is_shown() || dm_error() !== undefined}
                                recipient={recipient}
                                insert_block={insert_block_syntax}
                                on_error={add_upload_error}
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
