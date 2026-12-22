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
import {ComposeDraftsLink} from "../drafts/compose_drafts_link.tsx";
import {get_loaded_server_emoji_data} from "../emoji/use_emoji_data.ts";
import {hotkey_priority, use_hotkeys} from "../hotkeys/hotkey_dispatcher.ts";
import {hotkey_feedback} from "../hotkeys/hotkey_feedback.ts";
import {$t, intl} from "../i18n.ts";
import {AttachmentIcon, CloseIcon, PlusIcon, PreviewIcon, SendIcon} from "../icons.tsx";
import {render_local_echo} from "../markdown/local_echo.ts";
import {feed_selection} from "../message_feed/message_selection.ts";
import {message_hash} from "../message_link.ts";
import type {Narrow} from "../narrow_url.ts";
import {get_recipient_names, is_conversation_with_self} from "../people.ts";
import {RenderedContent} from "../rendered_markdown/rendered_content.tsx";
import type {ScheduleBannerState} from "../scheduled_messages/schedule_banner.tsx";
import {ScheduleBanner} from "../scheduled_messages/schedule_banner.tsx";
import type {ScheduleChoice} from "../scheduled_messages/schedule_options.tsx";
import {scheduled_message_editing} from "../scheduled_messages/scheduled_message_editing.ts";
import {scheduled_message_compose_options} from "../scheduled_messages/scheduled_messages_data.ts";
import {use_app} from "../state/app_context.ts";
import {contains_no_partial_conversations} from "../state/narrow_filter.ts";
import {narrow_key} from "../state/narrow_key.ts";
import {make_narrow_url_context} from "../state/narrow_url_context.ts";
import type {AppState, Channel, ChannelInfo, Message, MessageRecipient} from "../state/types.ts";
import {LONG_HOVER_DELAY_MS, create_tooltip} from "../tooltips/tooltip.tsx";
import {topic_display_name} from "../topics.ts";
import {view_reply_target} from "../views/reply_target.ts";

import {ChannelPicker} from "./channel_picker.tsx";
import {create_compose_banners} from "./compose_banners.tsx";
import {ComposeCallButtons} from "./compose_call_buttons.tsx";
import "./compose_box.css";
import {compose_leaving_keys, key_leaves_compose} from "./compose_focus.ts";
import type {FormatType} from "./compose_format.ts";
import {format_shortcut, format_text, insert_block, insert_inline} from "./compose_format.ts";
import {ComposeInsertTools} from "./compose_insert_tools.tsx";
import {message_length_status} from "./compose_limit.ts";
import {ComposeLimitIndicator} from "./compose_limit_indicator.tsx";
import {paste_context, paste_handler, track_shift_key} from "./compose_paste.ts";
import type {ComposeRecipient} from "./compose_recipient.ts";
import {narrow_compose_defaults} from "./compose_recipient.ts";
import {reply_options, sender_mention} from "./compose_reply.ts";
import {EnterSendsMenu} from "./compose_send_menu.tsx";
import {create_compose_sizing} from "./compose_size.ts";
import {ComposeSizeButton} from "./compose_size_button.tsx";
import type {ComposeFocus, ComposeStartOptions} from "./compose_state.ts";
import {compose_controller, has_savable_content} from "./compose_state.ts";
import {use_compose_target} from "./compose_target.ts";
import {ComposeTargetButton} from "./compose_target_button.tsx";
import {apply_selection, has_mac_keyboard, textarea_selection} from "./compose_textarea.ts";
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
    can_use_empty_topic,
    content_to_send,
    dm_permission_error,
    dm_recipient_error,
    is_empty_topic_only_channel,
    topic_to_send,
    validate_compose,
} from "./compose_validate.ts";
import type {ComposeWidgetKind} from "./compose_widget_dialog.tsx";
import {ComposeWidgetDialog} from "./compose_widget_dialog.tsx";
import {create_compose_typeahead} from "./create_compose_typeahead.tsx";
import {DmRecipientInput} from "./dm_recipient_input.tsx";
import {TopicInput} from "./topic_input.tsx";

// The preview of the message: its HTML once the server rendered it.
type ComposePreview = {
    content: string;
    rendered: string | undefined;
    // Whether the server's rendering has yet to arrive.
    pending: boolean;
    failed: boolean;
};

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

// The archived channel that a channel or topic narrow shows, where
// nobody may post.
export function narrow_archived_channel(
    narrow: Narrow | undefined,
    state: Pick<AppState, "archived_channels">,
): ChannelInfo | undefined {
    return narrow?.kind === "channel" || narrow?.kind === "topic"
        ? state.archived_channels[narrow.channel_id]
        : undefined;
}

// The label of the closed compose box's reply button, as Zulip's
// compose_closed_ui for a narrow to one conversation. With no
// message selection in this client, a channel narrow names only
// the channel. In Inbox and Recent conversations, the narrow is the
// focused row's, and a channel's header row keeps the standard
// label, as the web app's set_standard_text_for_reply_button.
export function reply_button_label(
    narrow: Narrow | undefined,
    state: AppState,
    in_view = false,
): string {
    if (in_view && narrow?.kind === "channel") {
        return $t({defaultMessage: "Compose message"});
    }
    const defaults = narrow_compose_defaults(narrow, state);
    if (defaults.user_ids !== undefined) {
        if (is_conversation_with_self(defaults.user_ids, state)) {
            return $t({defaultMessage: "Write yourself a note"});
        }
        return $t(
            {defaultMessage: "Message {recipient_names}"},
            {
                recipient_names: intl.formatList(
                    get_recipient_names(defaults.user_ids, state, {show_muted_names: true}),
                ),
            },
        );
    }
    const channel_name =
        defaults.channel_id === undefined
            ? narrow_archived_channel(narrow, state)?.name
            : state.channels[defaults.channel_id]?.name;
    if (channel_name === undefined) {
        return $t({defaultMessage: "Compose message"});
    }
    if (defaults.topic === undefined) {
        return $t({defaultMessage: "Message #{channel_name}"}, {channel_name});
    }
    const topic_name = topic_display_name(defaults.topic, state.realm);
    return $t(
        {defaultMessage: "Message #{channel_name} > {topic_name}"},
        {channel_name, topic_name},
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
    // Opens an emoji picker. Without one, the emoji button types
    // the colon that starts emoji syntax.
    on_emoji_button?: (context: EmojiButtonContext) => void;
}): JSX.Element {
    const {state, actions} = use_app();
    track_shift_key();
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
    const sizing = create_compose_sizing();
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
    // The scheduled message that the box edits: saving it, or
    // scheduling it at another time, changes it rather than
    // scheduling a new one.
    const [editing, set_editing] = createSignal<
        {scheduled_message_id: number; timestamp: number} | undefined
    >(undefined);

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
        // As Zulip, a message that this client can render shows its
        // local rendering at once, until the server's arrives.
        const local_rendering =
            message_content === ""
                ? undefined
                : render_local_echo(
                      message_content,
                      state,
                      get_loaded_server_emoji_data(state.realm.server_emoji_data_url),
                  )?.content;
        set_preview({
            content: message_content,
            rendered: local_rendering,
            pending: message_content !== "",
            failed: false,
        });
        if (message_content === "") {
            return;
        }
        let result: ComposePreview;
        try {
            const rendered = await actions.render_message(message_content);
            result = {content: message_content, rendered, pending: false, failed: false};
        } catch {
            result = {content: message_content, rendered: undefined, pending: false, failed: true};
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

    // Uploads, as in Zulip's upload.ts.
    const [uploads, set_uploads] = createSignal<ComposeUpload[]>([]);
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
        if (textarea === undefined || !textarea.isConnected) {
            return false;
        }
        const result = replace_text(textarea_selection(textarea), placeholder, replacement);
        if (result === undefined) {
            return false;
        }
        apply_selection(textarea, result, {focus: false});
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
        if (preview() !== undefined) {
            hide_preview();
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

    // Returns whether the box opened.
    function start(options: ComposeStartOptions, narrow = props.narrow): boolean {
        hide_preview();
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
    function reply(): void {
        const message = selected_message();
        if (message !== undefined) {
            reply_to_message(message, "reply_button");
            return;
        }
        const narrow = props.narrow ?? reply_target.current();
        if (narrow?.kind === "topic" && narrow_archived_channel(narrow, state) !== undefined) {
            show_reply_not_allowed();
            return;
        }
        start(
            {message_type: narrow?.kind === "dm" ? "dm" : "channel", trigger: "reply_button"},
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
                        hide_preview();
                        flush();
                        apply_selection(
                            textarea,
                            insert_block(textarea_selection(textarea), request.text),
                        );
                    }
                    return;
                case "insert_inline":
                    if (textarea?.isConnected === true) {
                        hide_preview();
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
        hide_preview();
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
                hide_preview();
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
            if (!open()) {
                return false;
            }
            if (key === "Alt+P") {
                toggle_preview();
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
                // As Zulip's respond_to_message in an empty view: an
                // archived channel's topic may not get a reply, and
                // in its channel the box opens for another channel.
                if (
                    props.narrow.kind === "topic" &&
                    narrow_archived_channel(props.narrow, state) !== undefined
                ) {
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
                    window.location.hash = message_hash(message, make_narrow_url_context(state));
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

    // Where the message goes, once the box passes Zulip's checks,
    // or undefined after showing what is wrong. wildcard_acknowledged:
    // the user confirmed the warning about a wildcard mention in a
    // large channel.
    function validated_recipient(wildcard_acknowledged = false): MessageRecipient | undefined {
        const current = recipient();
        const channel_id = current.kind === "channel" ? current.channel_id : undefined;
        const invalid = validate_compose({
            kind: current.kind,
            channel_id,
            channel: channel(),
            unsubscribed_channel:
                channel_id === undefined ? undefined : state.unsubscribed_channels[channel_id],
            topic: topic(),
            user_ids: current.kind === "dm" ? current.user_ids : [],
            users: state.users,
            dm_permission_error:
                current.kind === "dm" ? dm_permission_error(current.user_ids, state) : undefined,
            content: content(),
            realm: state.realm,
            upload_in_progress: uploads().some((upload) => !upload.done),
            mention_state: state,
            wildcard_acknowledged,
        });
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
        if (current.kind === "dm") {
            return {kind: "dm", user_ids: current.user_ids};
        }
        if (current.channel_id === undefined) {
            return undefined;
        }
        return {kind: "channel", channel_id: current.channel_id, topic: topic_to_send(topic())};
    }

    async function send(wildcard_acknowledged = false): Promise<void> {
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
        hide_preview();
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
    async function schedule(choice: ScheduleChoice): Promise<void> {
        const to = validated_recipient();
        if (to === undefined) {
            return;
        }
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
            const draft_id = compose.start_sending();
            if (draft_id !== undefined) {
                compose.sent(draft_id);
            }
            sizing.set_size("original");
            hide_preview();
            update_typing(undefined);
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

    async function change_enter_sends(enter_sends: boolean): Promise<void> {
        // As in Zulip, to go on typing.
        textarea?.focus();
        try {
            await actions.set_enter_sends(enter_sends);
        } catch {
            // The setting goes back, and the hint shows it.
        }
    }

    // As Zulip's "Save draft and start a new message".
    function start_new_message(): void {
        compose.start_new_message();
        // The draft is no longer the scheduled message.
        set_editing(undefined);
        set_schedule_banner(undefined);
        hide_preview();
        update_typing(undefined);
        set_error(undefined);
        textarea?.focus();
    }

    function format(type: FormatType): void {
        if (textarea !== undefined) {
            apply_selection(textarea, format_text(textarea_selection(textarea), type));
        }
    }

    // The poll or to-do list dialog, while it is open.
    const [widget_dialog, set_widget_dialog] = createSignal<ComposeWidgetKind | undefined>(
        undefined,
    );

    const length_level = (): ReturnType<typeof message_length_status>["level"] =>
        message_length_status(content(), state.realm.max_message_length).level;

    // As in Zulip, Send looks disabled while there is nothing to
    // send, and its tooltip says why. A click still shows the error.
    const content_is_empty = (): boolean => /^\s*$/.test(content());
    // Why Send is disabled, which its tooltip shows instead of the
    // key that sends, as the web app's.
    const send_disabled_reason = (): string | undefined => {
        if (content_is_empty()) {
            return $t({defaultMessage: "Compose a message."});
        }
        if (length_level() === "over") {
            return $t(
                {
                    defaultMessage:
                        "Message length shouldn't be greater than {max_length} characters.",
                },
                {max_length: state.realm.max_message_length},
            );
        }
        return undefined;
    };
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

    function insert_newline(field: HTMLTextAreaElement): void {
        field.setRangeText("\n", field.selectionStart, field.selectionEnd, "end");
        compose.set_content(field.value);
        clear_error("content");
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
        confirm_wildcard() {
            void send(true);
        },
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
            aria-label={$t({defaultMessage: "Compose"})}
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
                        disabled={narrow_archived_channel(reply_narrow(), state) !== undefined}
                        data-tooltip={
                            narrow_archived_channel(reply_narrow(), state) === undefined
                                ? undefined
                                : $t({
                                      defaultMessage:
                                          "You do not have permission to post in this channel.",
                                  })
                        }
                        onClick={reply}
                    >
                        <span class="compose-reply-button-label">
                            {reply_button_label(reply_narrow(), state, props.narrow === undefined)}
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
                    <div class="compose-recipient-row">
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
                        <button
                            {...close_tooltip.anchor_props}
                            type="button"
                            class="compose-close-button"
                            aria-label={$t({defaultMessage: "Cancel compose"})}
                            onClick={close}
                        >
                            <CloseIcon class="compose-close-icon" />
                            <close_tooltip.Tooltip>
                                {() => (
                                    <>
                                        {has_savable_content(content())
                                            ? $t({
                                                  defaultMessage: "Cancel compose and save draft",
                                              })
                                            : $t({defaultMessage: "Cancel compose"})}
                                        <kbd class="tooltip-hotkey">Esc</kbd>
                                    </>
                                )}
                            </close_tooltip.Tooltip>
                        </button>
                    </div>
                    <Show when={recipient_error()}>
                        {(message) => (
                            <p id={recipient_hint_id} class="compose-field-hint" role="alert">
                                {message()}
                            </p>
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
                                        <button
                                            type="button"
                                            class="compose-upload-dismiss"
                                            aria-label={$t({defaultMessage: "Dismiss"})}
                                            data-tooltip={$t({defaultMessage: "Dismiss"})}
                                            onClick={() => {
                                                set_upload_errors((errors) =>
                                                    errors.filter(
                                                        (other) => other.id !== upload_failure.id,
                                                    ),
                                                );
                                                textarea?.focus();
                                            }}
                                        >
                                            <CloseIcon class="compose-upload-dismiss-icon" />
                                        </button>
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
                            <Show when={preview()}>
                                {(current) => (
                                    <div
                                        class="compose-preview"
                                        tabindex={0}
                                        role="region"
                                        aria-label={$t({defaultMessage: "Message preview"})}
                                        aria-busy={current().pending ? "true" : undefined}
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
                                                        defaultMessage:
                                                            "Failed to generate preview",
                                                    })}
                                                </p>
                                            </Match>
                                            <Match when={current().rendered === undefined}>
                                                <p class="compose-preview-message compose-preview-loading">
                                                    {$t({defaultMessage: "Loading…"})}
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
                            {typeahead.view()}
                            <textarea
                                ref={(element) => {
                                    textarea = element;
                                }}
                                hidden={preview() !== undefined}
                                disabled={dm_error() !== undefined}
                                class="compose-textarea"
                                dir="auto"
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
                        <ComposeToolbar
                            // As in Zulip, invalid recipients also
                            // turn off the buttons that edit the text.
                            preview_mode={preview() !== undefined || dm_error() !== undefined}
                            is_mac={is_mac}
                            on_format={format}
                            on_emoji={on_emoji_button}
                            tools={
                                <ComposeInsertTools
                                    preview_mode={preview() !== undefined}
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
                                    preview() === undefined
                                        ? $t({defaultMessage: "Preview mode"})
                                        : $t({defaultMessage: "Exit preview mode"})
                                }
                                data-tooltip-hotkey="Alt P"
                                aria-pressed={preview() === undefined ? "false" : "true"}
                                aria-keyshortcuts="Alt+P"
                                onClick={toggle_preview}
                            >
                                <PreviewIcon class="compose-toolbar-icon" />
                            </button>
                            <Show when={state.realm.max_file_upload_size_mib > 0}>
                                <button
                                    type="button"
                                    class="compose-toolbar-button compose-upload-files-button"
                                    aria-label={$t({defaultMessage: "Upload files"})}
                                    data-tooltip={$t({defaultMessage: "Upload files"})}
                                    disabled={preview() !== undefined || dm_error() !== undefined}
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
                                disabled={preview() !== undefined || dm_error() !== undefined}
                                recipient={recipient}
                                insert_block={insert_block_syntax}
                                on_error={add_upload_error}
                            />
                        </ComposeToolbar>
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
                                on_schedule(choice) {
                                    void schedule(choice);
                                },
                            }}
                            on_new_message={
                                has_savable_content(content()) ? start_new_message : undefined
                            }
                        />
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
                        <button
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
                    </div>
                </form>
            </Show>
        </section>
    );
}
