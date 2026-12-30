// The buttons of a message being edited, after how much text and time
// is left.

import type {JSX} from "@solidjs/web";
import {Show} from "solid-js";

import {ComposeLimitIndicator} from "../compose/compose_limit_indicator.tsx";
import {has_mac_keyboard} from "../compose/compose_textarea.ts";
import {Button} from "../controls/button.tsx";
import {$t} from "../i18n.ts";
import {use_app} from "../state/app_context.ts";

import type {EditTimeLimit} from "./edit_time_limit.ts";
import {get_edit_time_limit_tooltip, timer_text} from "./message_edit_timer.ts";

export function MessageEditButtons(props: {
    save_button_ref: (element: HTMLButtonElement) => void;
    content: string;
    saving: boolean;
    can_save: boolean;
    save_words: string;
    // Why the message can't be saved, as the button's tooltip.
    save_blocker: string | undefined;
    time_limit: EditTimeLimit;
    on_cancel: () => void;
}): JSX.Element {
    const {state} = use_app();
    return (
        <div class="message-edit-buttons">
            <ComposeLimitIndicator
                content={props.content}
                max_message_length={state.realm.max_message_length}
            />
            <Show when={props.time_limit.seconds_left() !== undefined}>
                <span
                    class={[
                        "message-edit-timer",
                        {"message-edit-timer-expired": props.time_limit.time_is_up()},
                    ]}
                    data-tooltip={get_edit_time_limit_tooltip(
                        props.time_limit.limit_seconds() ?? 0,
                    )}
                >
                    {timer_text(props.time_limit.seconds_left() ?? 0)}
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
            <div class="message-edit-actions">
                {/* Tab goes from the text to Save and then Cancel, as in the web
                    app, though Save shows last. */}
                <Button
                    ref={props.save_button_ref}
                    type="submit"
                    variant="primary"
                    size="small"
                    class="message-edit-save"
                    disabled={!props.can_save}
                    data-tooltip={props.save_blocker}
                >
                    {props.saving ? $t({defaultMessage: "Saving…"}) : props.save_words}
                </Button>
                <Button
                    variant="secondary"
                    size="small"
                    class="message-edit-cancel"
                    onClick={() => {
                        props.on_cancel();
                    }}
                >
                    {$t({defaultMessage: "Cancel"})}
                </Button>
            </div>
        </div>
    );
}
