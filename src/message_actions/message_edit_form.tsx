// Editing a message in place, as Zulip's message_edit.ts and
// message_edit_form.hbs: the message's Markdown, fetched from the
// server, in a field with the compose box's typeahead, formatting
// toolbar, emoji picker, uploads and preview. It saves with the
// same key as the compose box and cancels on Escape. Where the
// user may not edit the message, the field shows its Markdown, read
// only, as "View original message", with a button to copy it.

import "./message_edit_form.css";

import type {JSX} from "@solidjs/web";
import {For, Match, Show, Switch, createSignal, flush, onSettled, untrack} from "solid-js";

import {error_text} from "../api/error_text.ts";
import {is_edit_conflict} from "../api/messages.ts";
import {should_enter_send} from "../compose/compose_box.tsx";
import {create_compose_emoji_picker} from "../compose/compose_emoji_picker.tsx";
import type {FormatType} from "../compose/compose_format.ts";
import {
    format_shortcut,
    format_text,
    insert_block,
    insert_inline,
} from "../compose/compose_format.ts";
import {ComposeInsertTools} from "../compose/compose_insert_tools.tsx";
import {message_length_status} from "../compose/compose_limit.ts";
import {ComposeLimitIndicator} from "../compose/compose_limit_indicator.tsx";
import {paste_context, paste_handler} from "../compose/compose_paste.ts";
import {
    apply_selection,
    has_mac_keyboard,
    textarea_selection,
} from "../compose/compose_textarea.ts";
import {ComposeToolbar} from "../compose/compose_toolbar.tsx";
import {contains_folder, folder_upload_error} from "../compose/compose_upload.ts";
import {create_compose_typeahead} from "../compose/create_compose_typeahead.tsx";
import {create_long_paste_banner} from "../compose/long_paste_banner.tsx";
import {Button} from "../controls/button.tsx";
import {$t} from "../i18n.ts";
import {AttachmentIcon, CheckIcon, CloseIcon, CopyIcon, PreviewIcon} from "../icons.tsx";
import {RenderedContent} from "../rendered_markdown/rendered_content.tsx";
import {use_app} from "../state/app_context.ts";

import type {MessageActions} from "./message_actions.ts";
import {edit_error_text} from "./message_actions.ts";
import {edit_limit_tooltip, edit_seconds_left, edit_timer_text} from "./message_edit_timer.ts";
import {use_message_edit_typing} from "./message_edit_typing.ts";
import {create_edit_uploads} from "./message_edit_uploads.ts";
import type {EditMode} from "./message_edits.ts";
import {message_edits} from "./message_edits.ts";

// As Zulip's copy confirmation, before the source closes.
const COPIED_CLOSE_DELAY_MS = 1000;

// Grows the field with its content, up to the CSS max-height.
function fit_height(textarea: HTMLTextAreaElement): void {
    textarea.style.setProperty("height", "auto");
    textarea.style.setProperty("height", `${textarea.scrollHeight + 2}px`);
}

// The message as it will look, in place of the textarea.
type EditPreview = {
    content: string;
    rendered: string | undefined;
    failed: boolean;
};

export function MessageEditForm(props: {
    message_id: number;
    mode: EditMode;
    message_actions: MessageActions;
}): JSX.Element {
    const {state, actions} = use_app();
    const edits = message_edits(state);
    // What the user typed before the form's row went away, or in an
    // edit that failed after the form closed, as in the web app.
    const typed = untrack(() =>
        props.mode === "edit" ? edits.typed(props.message_id) : undefined,
    );
    const [original, set_original] = createSignal<string | undefined>(typed?.original);
    const [content, set_content_signal] = createSignal(typed?.content ?? "");
    const [saving, set_saving] = createSignal(false);
    const [error, set_error] = createSignal<string | undefined>(typed?.error);
    const [preview, set_preview] = createSignal<EditPreview | undefined>(undefined);
    const [copied, set_copied] = createSignal(false);
    let textarea: HTMLTextAreaElement | undefined;
    let preview_button: HTMLButtonElement | undefined;
    let file_input: HTMLInputElement | undefined;
    const read_only = (): boolean => props.mode === "source";
    const edit_typing = use_message_edit_typing(() => props.message_id);
    const is_mac = has_mac_keyboard();
    const message = (): (typeof state.messages)[number] | undefined =>
        state.messages[props.message_id];

    function set_content(text: string): void {
        set_content_signal(text);
        if (!read_only()) {
            edits.keep_typed(props.message_id, {content: text, original: original()});
        }
    }

    // Shows the text to edit, with the cursor at its end.
    function show_text(take_focus: boolean): void {
        if (textarea === undefined) {
            return;
        }
        fit_height(textarea);
        if (take_focus) {
            textarea.focus();
            textarea.setSelectionRange(textarea.value.length, textarea.value.length);
        }
    }

    onSettled(() => {
        // The field takes the focus at once, so that Escape cancels
        // while the message loads.
        const take_focus = edits.take_focus();
        if (typed?.original !== undefined) {
            show_text(take_focus);
            return undefined;
        }
        if (take_focus) {
            textarea?.focus();
        }
        let current = true;
        void (async () => {
            try {
                const raw = await actions.get_raw_content(props.message_id);
                if (!current) {
                    return;
                }
                set_original(raw);
                set_content_signal(typed?.content ?? raw);
                queueMicrotask(() => {
                    show_text(take_focus);
                });
            } catch (error_) {
                if (current) {
                    set_error(
                        error_text(error_, $t({defaultMessage: "Could not load the message."})),
                    );
                }
            }
        })();
        return () => {
            current = false;
        };
    });

    // The edit time limit, counted down each second, as Zulip's
    // message_edit_countdown_timer.
    const limit_seconds = (): number | null => state.realm.realm_message_content_edit_limit_seconds;
    const [now, set_now] = createSignal(Date.now());
    onSettled(() => {
        const timer = setInterval(() => {
            set_now(Date.now());
        }, 1000);
        return () => {
            clearInterval(timer);
        };
    });
    // Fixed when the form opens, as in Zulip, which then counts down.
    const opened_at = Date.now();
    const seconds_left = (): number | undefined => {
        const sent = message()?.timestamp;
        if (read_only() || sent === undefined) {
            return undefined;
        }
        const at_open = edit_seconds_left(sent, limit_seconds(), opened_at);
        return at_open === undefined
            ? undefined
            : Math.max(0, at_open - Math.floor((now() - opened_at) / 1000));
    };
    const time_is_up = (): boolean => seconds_left() === 0;

    const typeahead = create_compose_typeahead({
        get_textarea: () => textarea,
        set_content,
        get_context() {
            const current = message();
            if (current === undefined) {
                return {};
            }
            return current.type === "stream"
                ? {channel_id: current.stream_id, topic: current.topic}
                : {
                      dm_user_ids: current.recipient_ids.filter(
                          (user_id) => user_id !== state.current_user_id,
                      ),
                  };
        },
    });

    const emoji_picker = create_compose_emoji_picker();

    async function show_preview(): Promise<void> {
        const message_content = content();
        set_preview({content: message_content, rendered: undefined, failed: false});
        if (message_content === "") {
            return;
        }
        let result: EditPreview;
        try {
            const rendered = await actions.render_message(message_content);
            result = {content: message_content, rendered, failed: false};
        } catch {
            result = {content: message_content, rendered: undefined, failed: true};
        }
        // A late response to an earlier preview does not apply.
        if (preview()?.content === message_content) {
            set_preview(result);
        }
    }

    function toggle_preview(): void {
        if (preview() === undefined) {
            void show_preview();
            flush();
            preview_button?.focus();
        } else {
            set_preview(undefined);
            flush();
            textarea?.focus();
        }
    }

    const uploads = create_edit_uploads({
        state,
        actions,
        get_textarea: () => textarea,
        before_upload() {
            if (preview() !== undefined) {
                set_preview(undefined);
                flush();
            }
        },
    });
    // As Zulip, a long paste can become a file here too.
    const long_paste = create_long_paste_banner({
        get_textarea: () => textarea,
        upload_file(file) {
            uploads.upload_files([file]);
        },
        paste_context: () => paste_context(state),
    });

    function format(type: FormatType): void {
        if (textarea !== undefined) {
            apply_selection(textarea, format_text(textarea_selection(textarea), type));
        }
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

    function cancel(): void {
        props.message_actions.stop_edit();
        // The message's controls come back with the form gone.
        flush();
        const button = document.querySelector<HTMLElement>(
            `.message-row[data-message-id="${CSS.escape(String(props.message_id))}"] .message-control-menu`,
        );
        button?.focus();
    }

    const can_save = (): boolean =>
        !read_only() &&
        !saving() &&
        !time_is_up() &&
        original() !== undefined &&
        content().trim() !== "" &&
        uploads.uploads().length === 0 &&
        message_length_status(content(), state.realm.max_message_length).level !== "over";

    // Once the user knows that someone else changed the message,
    // saving again replaces that change.
    async function load_changed_original(): Promise<void> {
        try {
            set_original(await actions.get_raw_content(props.message_id));
        } catch {
            // Saving again then says the same.
        }
    }

    async function save(): Promise<void> {
        const text = content();
        if (!can_save()) {
            return;
        }
        if (text === original()) {
            cancel();
            return;
        }
        set_saving(true);
        set_error(undefined);
        try {
            await props.message_actions.save_edit(props.message_id, text, original());
            cancel();
        } catch (error_) {
            set_error(edit_error_text(error_));
            if (is_edit_conflict(error_)) {
                await load_changed_original();
            }
        } finally {
            set_saving(false);
        }
    }

    // As Zulip's "Copy and close" on a message's source.
    async function copy_and_close(): Promise<void> {
        try {
            await navigator.clipboard.writeText(content());
        } catch {
            props.message_actions.show_notice($t({defaultMessage: "Could not copy the message."}));
            return;
        }
        set_copied(true);
        setTimeout(cancel, COPIED_CLOSE_DELAY_MS);
    }

    function on_textarea_keydown(
        event: KeyboardEvent & {currentTarget: HTMLTextAreaElement},
    ): void {
        if (event.isComposing) {
            return;
        }
        if (!read_only() && typeahead.on_keydown(event)) {
            return;
        }
        if (event.key === "Escape") {
            event.preventDefault();
            event.stopPropagation();
            cancel();
            return;
        }
        if (read_only()) {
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
            void save();
        } else if (event.ctrlKey || event.metaKey || event.altKey) {
            // As in the compose box, these add a line where Enter
            // saves; the browser adds none.
            event.preventDefault();
            event.currentTarget.setRangeText(
                "\n",
                event.currentTarget.selectionStart,
                event.currentTarget.selectionEnd,
                "end",
            );
            set_content(event.currentTarget.value);
        }
    }

    return (
        <form
            class="message-edit-form"
            aria-label={
                read_only()
                    ? $t({defaultMessage: "Original message"})
                    : $t({defaultMessage: "Edit message"})
            }
            onSubmit={(event) => {
                event.preventDefault();
                void save();
            }}
            onKeyDown={(event) => {
                // Escape on the toolbar or buttons cancels too.
                if (event.key === "Escape" && !event.defaultPrevented) {
                    event.preventDefault();
                    event.stopPropagation();
                    cancel();
                }
            }}
            onDragOver={(event) => {
                if (!read_only() && event.dataTransfer?.types.includes("Files") === true) {
                    event.preventDefault();
                }
            }}
            onDrop={(event) => {
                const transfer = event.dataTransfer;
                if (read_only() || transfer === null || transfer.files.length === 0) {
                    return;
                }
                event.preventDefault();
                if (contains_folder(transfer.items)) {
                    props.message_actions.show_notice(folder_upload_error());
                    return;
                }
                uploads.upload_files([...transfer.files]);
            }}
        >
            {long_paste.view()}
            <Show when={uploads.uploads().length > 0 || uploads.errors().length > 0}>
                <ul class="compose-uploads">
                    <For each={uploads.uploads()}>
                        {(upload) => (
                            <li class="compose-upload">
                                <span class="compose-upload-text">
                                    {$t(
                                        {defaultMessage: "Uploading {filename}…"},
                                        {filename: upload.filename},
                                    )}
                                </span>
                                <Button
                                    variant="quiet"
                                    size="small"
                                    onClick={() => {
                                        uploads.cancel(upload);
                                    }}
                                >
                                    {$t({defaultMessage: "Cancel"})}
                                </Button>
                                <span
                                    class="compose-upload-progress"
                                    role="progressbar"
                                    aria-label={upload.filename}
                                    aria-valuemin={0}
                                    aria-valuemax={100}
                                    aria-valuenow={Math.round(upload.progress * 100)}
                                    style={{
                                        "--compose-upload-progress": String(upload.progress),
                                    }}
                                />
                            </li>
                        )}
                    </For>
                    <For each={uploads.errors()}>
                        {(upload_failure) => (
                            <li class="compose-upload compose-upload-error" role="alert">
                                <span class="compose-upload-text">{upload_failure.message}</span>
                                <button
                                    type="button"
                                    class="compose-upload-dismiss"
                                    aria-label={$t({defaultMessage: "Dismiss"})}
                                    onClick={() => {
                                        uploads.dismiss_error(upload_failure.id);
                                    }}
                                >
                                    <CloseIcon class="compose-upload-dismiss-icon" />
                                </button>
                            </li>
                        )}
                    </For>
                </ul>
            </Show>
            <div
                class={[
                    "message-edit-field",
                    {"message-edit-field-preview": preview() !== undefined},
                ]}
            >
                <Show when={preview()}>
                    {(current) => (
                        <div
                            class="compose-preview message-edit-preview"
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
                                if (event.key !== "Enter") {
                                    return;
                                }
                                event.preventDefault();
                                if (should_enter_send(event, state.user_settings.enter_sends)) {
                                    void save();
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
                                        {$t({defaultMessage: "Failed to generate preview"})}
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
                    class="message-edit-textarea"
                    dir="auto"
                    hidden={preview() !== undefined}
                    value={content()}
                    readonly={read_only() || original() === undefined}
                    disabled={saving()}
                    aria-label={
                        read_only()
                            ? $t({defaultMessage: "Original message"})
                            : $t({defaultMessage: "Message"})
                    }
                    aria-busy={original() === undefined && error() === undefined ? "true" : "false"}
                    placeholder={original() === undefined ? $t({defaultMessage: "Loading…"}) : ""}
                    onInput={(event) => {
                        set_content(event.currentTarget.value);
                        fit_height(event.currentTarget);
                        if (!read_only()) {
                            typeahead.on_input();
                        }
                        edit_typing.on_input();
                        long_paste.on_input();
                    }}
                    onBlur={() => {
                        typeahead.on_blur();
                    }}
                    onPaste={(event) => {
                        long_paste.on_paste(event, event.currentTarget);
                        paste_handler(event, event.currentTarget, paste_context(state));
                        const files = event.clipboardData?.files;
                        if (!read_only() && files !== undefined && files.length > 0) {
                            event.preventDefault();
                            uploads.upload_files([...files]);
                        }
                    }}
                    onKeyDown={on_textarea_keydown}
                />
                <Show when={read_only()}>
                    <button
                        type="button"
                        class="message-edit-copy"
                        aria-label={$t({defaultMessage: "Copy and close"})}
                        data-tooltip={$t({defaultMessage: "Copy and close"})}
                        disabled={original() === undefined}
                        onClick={() => {
                            void copy_and_close();
                        }}
                    >
                        <Show
                            when={copied()}
                            fallback={<CopyIcon class="message-edit-copy-icon" />}
                        >
                            <CheckIcon class="message-edit-copy-icon" />
                        </Show>
                    </button>
                </Show>
            </div>
            <Show when={error()}>
                {(text) => (
                    <p class="message-edit-error" role="alert">
                        {text()}
                    </p>
                )}
            </Show>
            <Show when={!read_only()}>
                <div class="message-edit-toolbar">
                    <ComposeToolbar
                        preview_mode={preview() !== undefined}
                        is_mac={is_mac}
                        on_format={format}
                        on_emoji={(anchor) => {
                            const field = textarea;
                            if (field === undefined) {
                                return;
                            }
                            emoji_picker.open({
                                anchor,
                                insert_emoji(emoji_name) {
                                    apply_selection(
                                        field,
                                        insert_inline(textarea_selection(field), `:${emoji_name}:`),
                                    );
                                },
                            });
                        }}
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
                    >
                        <button
                            ref={(element) => {
                                preview_button = element;
                            }}
                            type="button"
                            class="compose-toolbar-button message-edit-preview-button"
                            aria-label={$t({defaultMessage: "Preview mode"})}
                            data-tooltip={$t({defaultMessage: "Preview mode"})}
                            aria-pressed={preview() === undefined ? "false" : "true"}
                            onClick={toggle_preview}
                        >
                            <PreviewIcon class="compose-toolbar-icon" />
                        </button>
                        <Show when={state.realm.max_file_upload_size_mib > 0}>
                            <button
                                type="button"
                                class="compose-toolbar-button message-edit-upload-button"
                                aria-label={$t({defaultMessage: "Upload files"})}
                                data-tooltip={$t({defaultMessage: "Upload files"})}
                                disabled={preview() !== undefined}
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
                                class="message-edit-file-input"
                                onChange={(event) => {
                                    const files = [...(event.currentTarget.files ?? [])];
                                    // Choosing the same file again uploads
                                    // it again.
                                    event.currentTarget.value = "";
                                    uploads.upload_files(files);
                                }}
                            />
                        </Show>
                    </ComposeToolbar>
                </div>
                {emoji_picker.view()}
            </Show>
            <div class="message-edit-buttons">
                <Show
                    when={!read_only()}
                    fallback={
                        <Button
                            variant="quiet"
                            size="small"
                            class="message-edit-close"
                            onClick={cancel}
                        >
                            {$t({defaultMessage: "Close"})}
                        </Button>
                    }
                >
                    <Button
                        type="submit"
                        variant="primary"
                        size="small"
                        class="message-edit-save"
                        disabled={!can_save()}
                    >
                        {saving() ? $t({defaultMessage: "Saving…"}) : $t({defaultMessage: "Save"})}
                    </Button>
                    <Button
                        variant="quiet"
                        size="small"
                        class="message-edit-cancel"
                        onClick={cancel}
                    >
                        {$t({defaultMessage: "Cancel"})}
                    </Button>
                    <ComposeLimitIndicator
                        content={content()}
                        max_message_length={state.realm.max_message_length}
                    />
                    <Show when={seconds_left() !== undefined}>
                        <span
                            class={[
                                "message-edit-timer",
                                {"message-edit-timer-expired": time_is_up()},
                            ]}
                            data-tooltip={edit_limit_tooltip(limit_seconds() ?? 0)}
                        >
                            {edit_timer_text(seconds_left() ?? 0)}
                        </span>
                    </Show>
                    <span class="message-edit-hint">
                        {$t(
                            {defaultMessage: "{shortcut} to save · Esc to cancel"},
                            {
                                shortcut: state.user_settings.enter_sends
                                    ? "Enter"
                                    : has_mac_keyboard()
                                      ? "Cmd+Enter"
                                      : "Ctrl+Enter",
                            },
                        )}
                    </span>
                </Show>
            </div>
        </form>
    );
}
