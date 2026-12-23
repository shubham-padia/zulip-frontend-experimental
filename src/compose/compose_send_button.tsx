import type {JSX} from "@solidjs/web";

import {$t} from "../i18n.ts";
import {SendIcon} from "../icons.tsx";

// Its tooltip has the key that sends, or why the message can't be sent.
export function ComposeSendButton(props: {
    ref: (element: HTMLButtonElement) => void;
    enter_sends: boolean;
    disabled_reason: string | undefined;
}): JSX.Element {
    const hotkey = (): string => (props.enter_sends ? "Enter" : "Ctrl Enter");
    return (
        <button
            ref={(element) => {
                props.ref(element);
            }}
            type="submit"
            class={[
                "compose-send-button",
                {"compose-send-button-disabled": props.disabled_reason !== undefined},
            ]}
            data-tooltip={props.disabled_reason ?? $t({defaultMessage: "Send"})}
            data-tooltip-hotkey={props.disabled_reason === undefined ? hotkey() : undefined}
        >
            <SendIcon class="compose-send-icon" />
            <span class="visually-hidden-narrow">{$t({defaultMessage: "Send"})}</span>
        </button>
    );
}
