// Editing a message in place, as Zulip's message_edit.ts and
// message_edit_form.hbs: the message's Markdown, fetched from the
// server, in a field with the compose box's typeahead, formatting
// toolbar, emoji picker, uploads and preview. It saves with the
// same key as the compose box and cancels on Escape. Where the
// user may not edit the message, the field shows its Markdown, read
// only, as "View original message", with a button to copy it.

import "./message_edit_form.css";

import type {JSX} from "@solidjs/web";
import {Show, createMemo, createSignal, flush, onCleanup, onSettled, untrack} from "solid-js";

import {error_text} from "../api/error_text.ts";
import {is_edit_conflict} from "../api/messages.ts";
import type {MessageLengthStatus} from "../compose/compose_limit.ts";
import {message_length_status} from "../compose/compose_limit.ts";
import {paste_context} from "../compose/compose_paste.ts";
import type {MessageEditor} from "../compose/compose_state.ts";
import {compose_controller} from "../compose/compose_state.ts";
import {
    has_mac_keyboard,
    replace_in_textarea,
    text_direction,
} from "../compose/compose_textarea.ts";
import {get_message_too_long_for_compose_error} from "../compose/compose_validate.ts";
import {create_compose_typeahead} from "../compose/create_compose_typeahead.tsx";
import {create_uploads} from "../compose/create_uploads.tsx";
import {create_long_paste_banner} from "../compose/long_paste_banner.tsx";
import {
    handle_message_field_key,
    handle_message_field_paste,
} from "../compose/message_field_events.ts";
import {MessageLayer} from "../compose/message_layer.tsx";
import {create_message_preview} from "../compose/message_preview.tsx";
import {MessageProblems} from "../compose/message_problems.tsx";
import {save_words} from "../compose/send_words.ts";
import {create_textarea_tools} from "../compose/textarea_tools.ts";
import {Button} from "../controls/button.tsx";
import {IconButton} from "../controls/icon_button.tsx";
import {copy_text} from "../copy_text.ts";
import {is_typing_target} from "../hotkeys/hotkey_dispatcher.ts";
import {hotkey_name} from "../hotkeys/hotkey_name.ts";
import {$t} from "../i18n.ts";
import {CheckIcon, CopyIcon} from "../icons.tsx";
import {use_linkifier_engine} from "../markdown/linkifier_regex.ts";
import {use_tex_renderer} from "../markdown/tex_renderer.ts";
import {use_app} from "../state/app_context.ts";

import {use_edit_field_height} from "./edit_field_height.ts";
import {create_edit_time_limit} from "./edit_time_limit.ts";
import type {MessageActions} from "./message_actions.ts";
import {edit_error_text} from "./message_actions.ts";
import {MessageEditButtons} from "./message_edit_buttons.tsx";
import {MessageEditToolbar} from "./message_edit_toolbar.tsx";
import {use_message_edit_typing} from "./message_edit_typing.ts";
import {create_edit_warnings} from "./message_edit_warnings.tsx";
import type {EditMode} from "./message_edits.ts";
import {message_edits} from "./message_edits.ts";

// As Zulip's copy confirmation, before the source closes.
const COPIED_CLOSE_DELAY_MS = 1000;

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
    const [copied, set_copied] = createSignal(false);
    let textarea: HTMLTextAreaElement | undefined;
    let save_button: HTMLButtonElement | undefined;
    let preview_button: HTMLButtonElement | undefined;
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

    const field_height = use_edit_field_height({
        message_id: () => props.message_id,
        get_textarea: () => textarea,
    });

    // Shows the text to edit, with the cursor at its end.
    function show_text(take_focus: boolean): void {
        if (textarea === undefined) {
            return;
        }
        field_height.fit(textarea);
        if (take_focus) {
            textarea.focus();
            textarea.setSelectionRange(textarea.value.length, textarea.value.length);
            // Its buttons too, as Zulip's start_edit_maintaining_scroll.
            textarea.form?.scrollIntoView({block: "nearest"});
        }
    }

    onSettled(() => {
        // The field takes the focus at once, so that Escape cancels
        // while the message loads.
        const take_focus = edits.take_focus(props.message_id);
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
                    show_text(take_focus && document.activeElement === textarea);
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

    const time_limit = create_edit_time_limit({
        sent_at: () => (read_only() ? undefined : message()?.timestamp),
    });

    const typeahead = create_compose_typeahead({
        get_textarea: () => textarea,
        set_content(text) {
            set_content(uploads.read_field(text));
        },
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
    const tools = create_textarea_tools({
        get_textarea: () => textarea,
        offer_code_languages: typeahead.offer_code_languages,
    });

    use_tex_renderer(content);
    use_linkifier_engine();
    const preview = create_message_preview({
        content,
        channel_id() {
            const current = message();
            return current?.type === "stream" ? current.stream_id : undefined;
        },
        get_textarea: () => textarea,
        get_button: () => preview_button,
        submit() {
            void save();
        },
        class: "message-edit-preview",
    });

    const uploads = create_uploads({
        get_textarea: () => textarea,
        content,
        set_content,
        is_new_message: false,
        has_chips_for_links: false,
        before_upload() {
            if (preview.is_shown()) {
                preview.hide();
                flush();
            }
        },
    });
    // As in the compose box, uploads end with the form, and pasted text
    // that the user was still asked about goes into the message.
    onSettled(() => () => {
        const kept = long_paste.with_waiting_text(uploads.finish(), true);
        // The user may have cancelled the edit.
        if (kept !== undefined && edits.is_open(props.message_id)) {
            edits.keep_typed(props.message_id, {original: original(), content: kept});
        }
    });
    // As Zulip, a long paste can become a file here too.
    const long_paste = create_long_paste_banner({
        get_textarea: () => textarea,
        content,
        upload_file(file) {
            uploads.upload_files([file]);
        },
        paste_context: () => paste_context(state),
    });

    const warnings = create_edit_warnings({
        message,
        content,
        original,
        get_textarea: () => textarea,
        save() {
            void save();
        },
    });

    // Quotes go into this message while its field is the last one that
    // the user wrote in.
    const compose = compose_controller(state);
    const editor: MessageEditor = {
        insert_block(text) {
            if (preview.is_shown()) {
                preview.hide();
                flush();
            }
            tools.insert_block(text, 2);
        },
        replace(text, replacement) {
            replace_in_textarea(textarea, text, replacement);
        },
        toggle_preview: preview.toggle,
    };
    onCleanup(() => {
        if (compose.last_editor() === editor) {
            compose.set_last_editor(undefined);
        }
    });

    function cancel(): void {
        const message_actions = props.message_actions;
        // On a slow connection, the user may be writing elsewhere by the
        // time that the edit is saved.
        const is_user_elsewhere =
            is_typing_target(document.activeElement) &&
            textarea?.form?.contains(document.activeElement) !== true;
        message_actions.stop_edit(props.message_id);
        // The message's controls come back with the form gone.
        flush();
        if (is_user_elsewhere) {
            return;
        }
        const button = document.querySelector<HTMLElement>(
            `.message-row[data-message-id="${CSS.escape(String(props.message_id))}"] .message-control-menu`,
        );
        message_actions.return_focus(button);
    }

    const length_status = createMemo((): MessageLengthStatus =>
        message_length_status(content(), state.realm.max_message_length),
    );
    const [picked_file, set_picked_file] = createSignal<string | undefined>(undefined);

    // An empty message can be saved, to delete its content.
    const can_save = (): boolean =>
        !read_only() &&
        !saving() &&
        !time_limit.time_is_up() &&
        original() !== undefined &&
        !uploads.is_uploading() &&
        length_status().level !== "over";

    // As Zulip's get_disabled_save_tooltip.
    const save_blocker = (): string | undefined => {
        if (time_limit.time_is_up()) {
            return $t({defaultMessage: "You can no longer save changes to this message."});
        }
        return length_status().level === "over"
            ? get_message_too_long_for_compose_error(state.realm.max_message_length)
            : undefined;
    };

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
        // The user sees the message with that text before it is saved.
        if (!can_save() || long_paste.paste_waiting_text()) {
            return;
        }
        const text = content();
        if (text === original()) {
            cancel();
            return;
        }
        if (!warnings.may_save()) {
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
            await copy_text(content());
        } catch {
            props.message_actions.show_notice(
                $t({defaultMessage: "Could not copy the message."}),
                "failed",
            );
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
        handle_message_field_key(event, {
            is_mac,
            enter_sends: state.user_settings.enter_sends,
            submit_button: save_button,
            format: tools.format,
            submit() {
                void save();
            },
        });
    }

    return (
        <form
            class={["message-edit-form", {"message-source-form": read_only()}]}
            aria-label={
                read_only()
                    ? $t({defaultMessage: "View original message"})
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
                // Before the compose box, whose key it is otherwise.
                if (hotkey_name(event, is_mac) === "Alt+P" && !read_only()) {
                    event.preventDefault();
                    event.stopPropagation();
                    preview.toggle();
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
                uploads.upload_dropped(transfer);
            }}
        >
            {long_paste.view()}
            {warnings.view()}
            <div class={["message-edit-field", {"message-edit-field-preview": preview.is_shown()}]}>
                {preview.view()}
                {typeahead.view()}
                <textarea
                    ref={(element) => {
                        textarea = element;
                    }}
                    class="message-edit-textarea"
                    dir={text_direction(content())}
                    hidden={preview.is_shown()}
                    value={uploads.field_text(content())}
                    readonly={read_only() || original() === undefined}
                    disabled={saving()}
                    aria-label={
                        read_only()
                            ? $t({defaultMessage: "View original message"})
                            : $t({defaultMessage: "Message"})
                    }
                    aria-busy={original() === undefined && error() === undefined ? "true" : "false"}
                    placeholder={original() === undefined ? $t({defaultMessage: "Loading…"}) : ""}
                    onInput={(event) => {
                        set_content(uploads.read_field(event.currentTarget.value));
                        field_height.fit(event.currentTarget);
                        if (!read_only()) {
                            typeahead.on_input();
                        }
                        edit_typing.on_input();
                        if (!uploads.is_updating_chips()) {
                            long_paste.on_input();
                        }
                    }}
                    onFocus={() => {
                        if (!read_only()) {
                            compose.set_last_editor(editor);
                        }
                    }}
                    onBlur={() => {
                        typeahead.on_blur();
                    }}
                    onPaste={(event) => {
                        handle_message_field_paste(event, {state, banner: long_paste, uploads});
                    }}
                    onKeyDown={on_textarea_keydown}
                />
                <MessageLayer
                    uploads={uploads}
                    get_textarea={() => textarea}
                    hidden={preview.is_shown()}
                    max_message_length={state.realm.max_message_length}
                    is_over_limit={!read_only() && length_status().level === "over"}
                    picked={picked_file()}
                    on_pick={(label) => {
                        set_picked_file((current) => (current === label ? undefined : label));
                    }}
                />
                <Show when={read_only()}>
                    <IconButton
                        class="message-edit-copy"
                        label={$t({defaultMessage: "Copy and close"})}
                        icon={copied() ? CheckIcon : CopyIcon}
                        disabled={original() === undefined}
                        onClick={() => {
                            void copy_and_close();
                        }}
                    />
                </Show>
            </div>
            <MessageProblems
                uploads={uploads}
                characters_over={
                    read_only() ? 0 : Math.max(0, -length_status().remaining_characters)
                }
                picked={picked_file()}
            />
            <Show when={error()}>
                {(text) => (
                    <p class="message-edit-error" role="alert">
                        {text()}
                    </p>
                )}
            </Show>
            <div class="message-edit-footer">
                {/* The buttons come first, and show last, so that Tab goes
                    on from them to the tools, as in Zulip. */}
                <Show
                    when={!read_only()}
                    fallback={
                        <div class="message-edit-buttons">
                            <Button
                                variant="secondary"
                                size="small"
                                class="message-edit-close"
                                onClick={cancel}
                            >
                                {$t({defaultMessage: "Close"})}
                            </Button>
                        </div>
                    }
                >
                    <MessageEditButtons
                        save_button_ref={(element) => {
                            save_button = element;
                        }}
                        content={content()}
                        saving={saving()}
                        can_save={can_save()}
                        save_words={save_words(uploads)}
                        save_blocker={save_blocker()}
                        time_limit={time_limit}
                        on_cancel={cancel}
                    />
                </Show>
                <Show when={!read_only()}>
                    <MessageEditToolbar
                        message_id={props.message_id}
                        is_mac={is_mac}
                        content={content}
                        preview={preview}
                        preview_button_ref={(element) => {
                            preview_button = element;
                        }}
                        tools={tools}
                        get_textarea={() => textarea}
                        upload_files={uploads.upload_files}
                        on_error={set_error}
                    />
                </Show>
            </div>
        </form>
    );
}
