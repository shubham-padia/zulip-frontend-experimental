// Editing a message in place, as Zulip's message_edit.ts: the
// message's Markdown, fetched from the server, in a field that saves
// with the same key as the compose box and cancels on Escape. Where
// the user may not edit the message, the field shows its Markdown,
// read only, as "View original message".

import type {JSX} from "@solidjs/web";
import {Show, createSignal, onSettled} from "solid-js";

import {should_enter_send} from "../compose/compose_box.tsx";
import {paste_context, paste_handler} from "../compose/compose_paste.ts";
import {has_mac_keyboard} from "../compose/compose_textarea.ts";
import {create_long_paste_banner} from "../compose/long_paste_banner.tsx";
import {create_textarea_uploads} from "../compose/textarea_upload.ts";
import {$t} from "../i18n.ts";
import {use_app} from "../state/app_context.ts";

import type {EditMode, MessageActions} from "./message_actions.ts";
import {error_text} from "./message_actions.ts";

// Grows the field with its content, up to the CSS max-height.
function fit_height(textarea: HTMLTextAreaElement): void {
    textarea.style.setProperty("height", "auto");
    textarea.style.setProperty("height", `${textarea.scrollHeight + 2}px`);
}

export function MessageEditForm(props: {
    message_id: number;
    mode: EditMode;
    message_actions: MessageActions;
}): JSX.Element {
    const {state, actions} = use_app();
    const [original, set_original] = createSignal<string | undefined>(undefined);
    const [content, set_content] = createSignal("");
    const [saving, set_saving] = createSignal(false);
    const [error, set_error] = createSignal<string | undefined>(undefined);
    let textarea: HTMLTextAreaElement | undefined;
    const read_only = (): boolean => props.mode === "source";
    // As Zulip, a long paste can become a file here too.
    const uploads = create_textarea_uploads({get_textarea: () => textarea, on_error: set_error});
    const long_paste = create_long_paste_banner({
        get_textarea: () => textarea,
        upload_file: uploads.upload_file,
        paste_context: () => paste_context(state),
    });

    onSettled(() => {
        // The field takes the focus at once, so that Escape cancels
        // while the message loads.
        textarea?.focus();
        let current = true;
        void (async () => {
            try {
                const raw = await actions.get_raw_content(props.message_id);
                if (!current) {
                    return;
                }
                set_original(raw);
                set_content(raw);
                queueMicrotask(() => {
                    if (textarea === undefined) {
                        return;
                    }
                    fit_height(textarea);
                    textarea.focus();
                    textarea.setSelectionRange(raw.length, raw.length);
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

    function cancel(): void {
        props.message_actions.stop_edit();
        const button = document.querySelector<HTMLElement>(
            `.message-row[data-message-id="${CSS.escape(String(props.message_id))}"] .message-control-menu`,
        );
        button?.focus();
    }

    async function save(): Promise<void> {
        const text = content();
        if (read_only() || saving() || uploads.uploading() || text.trim() === "") {
            return;
        }
        if (text === original()) {
            cancel();
            return;
        }
        set_saving(true);
        set_error(undefined);
        try {
            await actions.edit_message(props.message_id, text);
            cancel();
        } catch (error_) {
            set_error(error_text(error_, $t({defaultMessage: "Could not save the message."})));
        } finally {
            set_saving(false);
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
        >
            {long_paste.view()}
            <textarea
                ref={(element) => {
                    textarea = element;
                }}
                class="message-edit-textarea"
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
                    long_paste.on_input();
                }}
                onPaste={(event) => {
                    long_paste.on_paste(event, event.currentTarget);
                    paste_handler(event, event.currentTarget, paste_context(state));
                }}
                onKeyDown={(event) => {
                    if (event.key === "Escape") {
                        event.preventDefault();
                        event.stopPropagation();
                        cancel();
                    } else if (
                        event.key === "Enter" &&
                        !event.isComposing &&
                        !read_only() &&
                        should_enter_send(event, state.user_settings.enter_sends)
                    ) {
                        event.preventDefault();
                        void save();
                    }
                }}
            />
            <Show when={error()}>
                {(text) => (
                    <p class="message-edit-error" role="alert">
                        {text()}
                    </p>
                )}
            </Show>
            <div class="message-edit-buttons">
                <Show
                    when={!read_only()}
                    fallback={
                        <button
                            type="button"
                            class="message-action-button message-action-button-plain"
                            onClick={cancel}
                        >
                            {$t({defaultMessage: "Close"})}
                        </button>
                    }
                >
                    <button
                        type="submit"
                        class="message-action-button message-action-button-primary message-edit-save"
                        disabled={
                            saving() ||
                            uploads.uploading() ||
                            original() === undefined ||
                            content().trim() === ""
                        }
                    >
                        {saving() ? $t({defaultMessage: "Saving…"}) : $t({defaultMessage: "Save"})}
                    </button>
                    <button
                        type="button"
                        class="message-action-button message-action-button-plain"
                        onClick={cancel}
                    >
                        {$t({defaultMessage: "Cancel"})}
                    </button>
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
