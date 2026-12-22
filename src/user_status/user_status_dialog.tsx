// The "Set status" dialog, as zulip/zulip's user_status_ui.ts and
// set_status_overlay.hbs (Apache-2.0), in Frosted's dialog look: an
// emoji button, the status text, Zulip's suggested statuses, and
// Save. The personal menu and Shift+Y open it.

import "./user_status_dialog.css";

import type {JSX} from "@solidjs/web";
import type {Accessor} from "solid-js";
import {For, Show, createEffect, createSignal, createUniqueId, onSettled, untrack} from "solid-js";

import {error_text} from "../api/error_text.ts";
import {emoji_reaction_details} from "../emoji/emoji_data.ts";
import {EmojiGlyph} from "../emoji/emoji_glyph.tsx";
import {EmojiPicker} from "../emoji/emoji_picker.tsx";
import {use_emoji_data} from "../emoji/use_emoji_data.ts";
import {hotkey_priority, use_hotkeys} from "../hotkeys/hotkey_dispatcher.ts";
import {$t} from "../i18n.ts";
import {CloseIcon, SmileIcon} from "../icons.tsx";
import {use_app} from "../state/app_context.ts";
import type {AppState, StatusEmoji} from "../state/types.ts";

import {status_emoji_dict} from "./status_emoji.ts";
import {
    STATUS_TEXT_MAX_LENGTH,
    default_status_suggestions,
    status_changed,
    status_update,
} from "./user_status_data.ts";

export type UserStatusOverlay = {
    is_open: Accessor<boolean>;
    set_open: (open: boolean) => void;
};

const overlays_by_state = new WeakMap<AppState, UserStatusOverlay>();

// Whether the dialog is open, shared by the personal menu and the
// Shift+Y key.
export function user_status_overlay(state: AppState): UserStatusOverlay {
    let overlay = overlays_by_state.get(state);
    if (overlay === undefined) {
        const [is_open, set_open] = createSignal(false);
        overlay = {
            is_open,
            set_open(open) {
                set_open(open);
            },
        };
        overlays_by_state.set(state, overlay);
    }
    return overlay;
}

// The space between the emoji button and the picker under it.
const PICKER_GAP = 6;
const PICKER_EDGE = 8;

function StatusForm(props: {title_id: string; on_close: () => void}): JSX.Element {
    const {state, actions} = use_app();
    const emoji_data = use_emoji_data(state);
    // The status when the dialog opened, which Save compares with.
    const old_status = untrack(() => ({
        status_text: state.user_status_texts[state.current_user_id],
        emoji: state.user_status_emoji[state.current_user_id],
    }));
    const [status_text, set_status_text] = createSignal(old_status.status_text ?? "");
    const [emoji, set_emoji] = createSignal<StatusEmoji | undefined>(old_status.emoji);
    const [picker_open, set_picker_open] = createSignal(false);
    const [saving, set_saving] = createSignal(false);
    const [error, set_error] = createSignal<string | undefined>(undefined);
    let input: HTMLInputElement | undefined;
    let emoji_button: HTMLButtonElement | undefined;
    let options: HTMLUListElement | undefined;
    // Whether the current press is on the emoji button, so that a
    // press that closes the picker does not open it again.
    let press_on_button = false;
    let closed_by_button = false;

    const on_pointerdown = (event: PointerEvent): void => {
        press_on_button =
            emoji_button !== undefined &&
            event.target instanceof Node &&
            emoji_button.contains(event.target);
        closed_by_button = false;
    };
    // The window hears a press before the picker, which listens on
    // the document.
    onSettled(() => {
        window.addEventListener("pointerdown", on_pointerdown, {capture: true});
        return () => {
            window.removeEventListener("pointerdown", on_pointerdown, true);
        };
    });

    const changed = (): boolean =>
        status_changed(old_status, {status_text: status_text(), emoji: emoji()});
    const has_status = (): boolean => status_text() !== "" || emoji() !== undefined;
    const emoji_dict = (): ReturnType<typeof status_emoji_dict> => {
        const current = emoji();
        return current === undefined ? undefined : status_emoji_dict(state, current);
    };

    async function save(): Promise<void> {
        if (saving()) {
            return;
        }
        if (!changed()) {
            props.on_close();
            return;
        }
        set_saving(true);
        set_error(undefined);
        try {
            await actions.update_user_status(
                status_update({status_text: status_text(), emoji: emoji()}),
            );
            props.on_close();
        } catch (error_) {
            set_error(error_text(error_, $t({defaultMessage: "Could not set your status."})));
        } finally {
            set_saving(false);
        }
    }

    // As the web app, the arrow keys move between the text field and
    // the suggestions, wrapping around.
    function on_arrow_key(event: KeyboardEvent): void {
        if ((event.key !== "ArrowUp" && event.key !== "ArrowDown") || input === undefined) {
            return;
        }
        event.preventDefault();
        const items = [
            input,
            ...(options?.querySelectorAll<HTMLElement>(".user-status-option") ?? []),
        ];
        const index = items.findIndex((item) => item === document.activeElement);
        const offset = event.key === "ArrowDown" ? 1 : -1;
        items.at((index + offset) % items.length)?.focus();
    }

    function place_picker(element: HTMLElement): void {
        if (emoji_button === undefined) {
            return;
        }
        // The dialog's backdrop filter makes it the picker's
        // containing block.
        const dialog = element.offsetParent?.getBoundingClientRect() ?? {left: 0, top: 0};
        const rect = emoji_button.getBoundingClientRect();
        const left = Math.min(rect.left, window.innerWidth - element.offsetWidth - PICKER_EDGE);
        element.style.setProperty("left", `${Math.max(PICKER_EDGE, left) - dialog.left}px`);
        element.style.setProperty("top", `${rect.bottom + PICKER_GAP - dialog.top}px`);
    }

    return (
        <>
            <form
                class="user-status-form"
                onSubmit={(event) => {
                    event.preventDefault();
                    void save();
                }}
            >
                <div class="user-status-header">
                    <h2 id={props.title_id} class="user-status-title">
                        {$t({defaultMessage: "Set status"})}
                    </h2>
                    <button
                        type="button"
                        class="user-status-close"
                        aria-label={$t({defaultMessage: "Close"})}
                        data-tooltip={$t({defaultMessage: "Close"})}
                        onClick={() => {
                            props.on_close();
                        }}
                    >
                        <CloseIcon class="user-status-close-icon" />
                    </button>
                </div>
                <div class="user-status-field">
                    <button
                        ref={(element) => {
                            emoji_button = element;
                        }}
                        type="button"
                        class="user-status-emoji-button"
                        aria-label={$t({defaultMessage: "Select emoji"})}
                        data-tooltip={$t({defaultMessage: "Select emoji"})}
                        aria-haspopup="dialog"
                        aria-expanded={picker_open() ? "true" : "false"}
                        onClick={() => {
                            if (closed_by_button) {
                                closed_by_button = false;
                                return;
                            }
                            set_picker_open(!picker_open());
                        }}
                    >
                        <Show
                            when={emoji_dict()}
                            fallback={<SmileIcon class="user-status-emoji-placeholder" />}
                        >
                            {(dict) => <EmojiGlyph emoji={dict()} class="user-status-emoji" />}
                        </Show>
                    </button>
                    <input
                        ref={(element) => {
                            input = element;
                            queueMicrotask(() => {
                                element.focus();
                            });
                        }}
                        type="text"
                        class="user-status-input"
                        placeholder={$t({defaultMessage: "Your status"})}
                        aria-label={$t({defaultMessage: "Your status"})}
                        maxlength={STATUS_TEXT_MAX_LENGTH}
                        autocomplete="off"
                        value={status_text()}
                        onInput={(event) => {
                            set_status_text(event.currentTarget.value);
                        }}
                        onKeyDown={on_arrow_key}
                    />
                    <Show when={has_status()}>
                        <button
                            type="button"
                            class="user-status-clear"
                            aria-label={$t({defaultMessage: "Clear status"})}
                            data-tooltip={$t({defaultMessage: "Clear status"})}
                            onClick={() => {
                                set_status_text("");
                                set_emoji(undefined);
                                input?.focus();
                            }}
                        >
                            <CloseIcon class="user-status-clear-icon" />
                        </button>
                    </Show>
                </div>
                <ul
                    ref={(element) => {
                        options = element;
                    }}
                    class="user-status-options"
                    aria-label={$t({defaultMessage: "Suggested statuses"})}
                >
                    <For each={default_status_suggestions(emoji_data())}>
                        {(suggestion) => (
                            <li class="user-status-option-item">
                                <button
                                    type="button"
                                    class="user-status-option"
                                    onClick={() => {
                                        set_status_text(suggestion.status_text);
                                        set_emoji(suggestion.emoji);
                                    }}
                                    onKeyDown={on_arrow_key}
                                >
                                    <span class="user-status-option-emoji">
                                        <Show when={suggestion.emoji}>
                                            {(current) => (
                                                <Show when={status_emoji_dict(state, current())}>
                                                    {(dict) => <EmojiGlyph emoji={dict()} />}
                                                </Show>
                                            )}
                                        </Show>
                                    </span>
                                    <span class="user-status-option-text">
                                        {suggestion.status_text}
                                    </span>
                                </button>
                            </li>
                        )}
                    </For>
                </ul>
                <Show when={error()}>
                    {(text) => (
                        <p class="user-status-error" role="alert">
                            {text()}
                        </p>
                    )}
                </Show>
                <div class="user-status-buttons">
                    <button
                        type="button"
                        class="user-status-button user-status-button-plain"
                        onClick={() => {
                            props.on_close();
                        }}
                    >
                        {$t({defaultMessage: "Cancel"})}
                    </button>
                    <button
                        type="submit"
                        class="user-status-button user-status-button-primary"
                        disabled={saving() || !changed()}
                    >
                        {saving() ? $t({defaultMessage: "Saving…"}) : $t({defaultMessage: "Save"})}
                    </button>
                </div>
            </form>
            <Show when={picker_open()}>
                <div
                    ref={(element) => {
                        queueMicrotask(() => {
                            place_picker(element);
                        });
                    }}
                    class="user-status-emoji-picker"
                >
                    <EmojiPicker
                        on_select={(emoji_name) => {
                            const picked = emoji_data()?.emojis_by_name.get(emoji_name);
                            if (picked !== undefined) {
                                set_emoji(emoji_reaction_details(picked));
                            }
                            set_picker_open(false);
                            input?.focus();
                        }}
                        on_close={() => {
                            closed_by_button = press_on_button;
                            set_picker_open(false);
                            if (!press_on_button) {
                                emoji_button?.focus();
                            }
                        }}
                    />
                </div>
            </Show>
        </>
    );
}

export function UserStatusDialog(): JSX.Element {
    const {state} = use_app();
    const overlay = user_status_overlay(state);
    const title_id = createUniqueId();
    let dialog: HTMLDialogElement | undefined;
    let opener: Element | null = null;

    use_hotkeys({
        keys: ["Shift+Y"],
        priority: hotkey_priority.app,
        run() {
            if (state.is_spectator) {
                return false;
            }
            overlay.set_open(true);
            return true;
        },
    });

    createEffect(
        () => overlay.is_open(),
        (open) => {
            if (dialog === undefined) {
                return;
            }
            if (open && !dialog.open) {
                opener = document.activeElement;
                dialog.showModal();
            } else if (!open && dialog.open) {
                dialog.close();
                if (opener instanceof HTMLElement && opener.isConnected) {
                    opener.focus();
                }
            }
        },
    );

    const close = (): void => {
        overlay.set_open(false);
    };

    return (
        <dialog
            ref={(element) => {
                dialog = element;
            }}
            class="user-status-dialog"
            aria-labelledby={title_id}
            onClose={close}
            onCancel={(event) => {
                event.preventDefault();
                close();
            }}
            onClick={(event) => {
                // A click on the backdrop, outside the dialog's box.
                if (event.target === event.currentTarget) {
                    close();
                }
            }}
        >
            <Show when={overlay.is_open()}>
                <StatusForm title_id={title_id} on_close={close} />
            </Show>
        </dialog>
    );
}
