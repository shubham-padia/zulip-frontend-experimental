// The "Set status" dialog, as zulip/zulip's user_status_ui.ts and
// set_status_overlay.hbs (Apache-2.0), in the app's look: the status
// as others will see it, an emoji button, the status text, Zulip's
// suggested statuses, and Save. The personal menu and Shift+Y open it.

import "../controls/icon_button.css";
import "./user_status_dialog.css";

import type {JSX} from "@solidjs/web";
import type {Accessor} from "solid-js";
import {For, Show, createMemo, createSignal, createUniqueId, onSettled, untrack} from "solid-js";

import {error_text} from "../api/error_text.ts";
import {Button} from "../controls/button.tsx";
import {IconButton} from "../controls/icon_button.tsx";
import {emoji_reaction_details} from "../emoji/emoji_data.ts";
import {EmojiGlyph} from "../emoji/emoji_glyph.tsx";
import {EmojiPicker} from "../emoji/emoji_picker.tsx";
import {use_emoji_data} from "../emoji/use_emoji_data.ts";
import {hotkey_priority, use_hotkeys} from "../hotkeys/hotkey_dispatcher.ts";
import {$t} from "../i18n.ts";
import {CloseIcon, SmileIcon} from "../icons.tsx";
import {FormDialog} from "../layout/dialog.tsx";
import {reading_order_key} from "../layout/page_direction.ts";
import {use_app} from "../state/app_context.ts";
import type {AppState, StatusEmoji} from "../state/types.ts";
import {UserPicture} from "../user_picture/user_picture.tsx";

import {status_emoji_dict} from "./status_emoji.ts";
import {
    STATUS_TEXT_MAX_LENGTH,
    cleared_status,
    default_status_suggestions,
    status_changed,
    status_matches_suggestion,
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

// The suggestions stand in this many columns.
const SUGGESTION_COLUMNS = 2;

// What an arrow key moves to from the text field, item 0, and the
// suggestions after it. Up and Down keep to their column, and wrap
// around by way of the text field.
function item_after_arrow_key(key: string, index: number, count: number): number | undefined {
    const step = {ArrowUp: -SUGGESTION_COLUMNS, ArrowDown: SUGGESTION_COLUMNS}[key];
    if (step !== undefined) {
        if (index === 0) {
            return step > 0 ? 1 : count - 1;
        }
        const next = index + step;
        if (next >= count) {
            // The last suggestion takes the whole row under both columns.
            return index === count - 1 ? 0 : count - 1;
        }
        return Math.max(next, 0);
    }
    const side_step = {ArrowLeft: -1, ArrowRight: 1}[reading_order_key(key)];
    // In the text field, these move the cursor.
    if (side_step === undefined || index === 0) {
        return undefined;
    }
    return Math.max(1, Math.min(index + side_step, count - 1));
}

function StatusForm(props: {on_close: () => void}): JSX.Element {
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
    const [clear_failure, set_clear_failure] = createSignal<string | undefined>(undefined);
    const suggestions = createMemo(() => default_status_suggestions(emoji_data()));
    const suggestions_title_id = createUniqueId();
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
    const had_status = old_status.status_text !== undefined || old_status.emoji !== undefined;
    const emoji_dict = (): ReturnType<typeof status_emoji_dict> => {
        const current = emoji();
        return current === undefined ? undefined : status_emoji_dict(state, current);
    };

    async function save(): Promise<void> {
        await actions.update_user_status(
            status_update({status_text: status_text(), emoji: emoji()}),
        );
    }

    // Clears the status itself, not only the form.
    async function clear(): Promise<void> {
        set_clear_failure(undefined);
        try {
            await actions.update_user_status(cleared_status);
            props.on_close();
        } catch (error) {
            set_clear_failure(
                error_text(error, $t({defaultMessage: "Could not clear your status."})),
            );
        }
    }

    // As the web app, the arrow keys move between the text field and
    // the suggestions, wrapping around.
    function on_arrow_key(event: KeyboardEvent): void {
        if (input === undefined || event.isComposing) {
            return;
        }
        const items = [
            input,
            ...(options?.querySelectorAll<HTMLElement>(".user-status-option") ?? []),
        ];
        const index = items.findIndex((item) => item === document.activeElement);
        const next = item_after_arrow_key(event.key, index, items.length);
        if (next !== undefined) {
            event.preventDefault();
            items[next]?.focus();
        }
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
        <FormDialog
            class="user-status-dialog"
            title={$t({defaultMessage: "Set status"})}
            submit_label={$t({defaultMessage: "Save"})}
            submit_disabled={!changed()}
            on_submit={save}
            failure_text={$t({defaultMessage: "Could not set your status."})}
            error={clear_failure()}
            on_close={props.on_close}
            footer_extra={
                <Show when={had_status}>
                    <Button
                        variant="secondary"
                        class="user-status-clear"
                        onClick={() => {
                            void clear();
                        }}
                    >
                        {$t({defaultMessage: "Clear status"})}
                    </Button>
                </Show>
            }
        >
            <div class="user-status-preview">
                <UserPicture class="user-status-preview-picture" user_id={state.current_user_id} />
                <div class="user-status-preview-text">
                    <div class="user-status-preview-name">
                        <bdi>{state.users[state.current_user_id]?.full_name}</bdi>
                        <Show when={emoji_dict()}>{(dict) => <EmojiGlyph emoji={dict()} />}</Show>
                    </div>
                    <div dir="auto" class="user-status-preview-status">
                        {status_text()}
                    </div>
                </div>
            </div>
            <div class="user-status-field">
                <button
                    ref={(element) => {
                        emoji_button = element;
                    }}
                    type="button"
                    class="icon-button user-status-emoji-button"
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
                    onKeyDown={(event) => {
                        // As the web app, Enter without a change
                        // closes the dialog, though Save is disabled.
                        if (event.key === "Enter" && !event.isComposing && !changed()) {
                            event.preventDefault();
                            props.on_close();
                            return;
                        }
                        on_arrow_key(event);
                    }}
                />
                <Show when={has_status()}>
                    <IconButton
                        icon={CloseIcon}
                        class="user-status-empty"
                        label={$t({defaultMessage: "Clear"})}
                        onClick={() => {
                            set_status_text("");
                            set_emoji(undefined);
                            input?.focus();
                        }}
                    />
                </Show>
            </div>
            <h3 id={suggestions_title_id} class="user-status-options-title">
                {$t({defaultMessage: "Suggestions"})}
            </h3>
            <ul
                ref={(element) => {
                    options = element;
                }}
                class="user-status-options"
                aria-labelledby={suggestions_title_id}
            >
                <For each={suggestions()}>
                    {(suggestion) => (
                        <li>
                            <button
                                type="button"
                                class="user-status-option"
                                aria-pressed={
                                    status_matches_suggestion(
                                        {status_text: status_text(), emoji: emoji()},
                                        suggestion,
                                    )
                                        ? "true"
                                        : "false"
                                }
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
                                <span dir="auto" class="user-status-option-text">
                                    {suggestion.status_text}
                                </span>
                            </button>
                        </li>
                    )}
                </For>
            </ul>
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
        </FormDialog>
    );
}

export function UserStatusDialog(): JSX.Element {
    const {state} = use_app();
    const overlay = user_status_overlay(state);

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

    const close = (): void => {
        overlay.set_open(false);
    };

    return (
        <Show when={overlay.is_open()}>
            <StatusForm on_close={close} />
        </Show>
    );
}
