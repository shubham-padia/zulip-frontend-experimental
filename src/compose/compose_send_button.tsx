import type {JSX} from "@solidjs/web";

import {Button} from "../controls/button.tsx";
import {$t} from "../i18n.ts";
import {SendIcon} from "../icons.tsx";

// A paper plane, as in Zulip. Its tooltip has the key that sends, or why
// the message can't be sent.
export function ComposeSendButton(props: {
    ref: (element: HTMLButtonElement) => void;
    enter_sends: boolean;
    disabled_reason: string | undefined;
    // What it says where it does not just send the message.
    words?: string | undefined;
}): JSX.Element {
    const hotkey = (): string => (props.enter_sends ? "Enter" : "Ctrl Enter");
    return (
        <Button
            ref={(element) => {
                props.ref(element);
            }}
            type="submit"
            variant="primary"
            class={[
                "compose-send-button",
                {"compose-send-button-disabled": props.disabled_reason !== undefined},
                {"compose-send-button-words": props.words !== undefined},
            ]}
            data-tooltip={
                props.disabled_reason ??
                (props.words === undefined ? $t({defaultMessage: "Send"}) : undefined)
            }
            data-tooltip-hotkey={props.disabled_reason === undefined ? hotkey() : undefined}
        >
            <SendIcon class="compose-send-icon" />
            <span class={{"visually-hidden": props.words === undefined}}>
                {props.words ?? $t({defaultMessage: "Send"})}
            </span>
        </Button>
    );
}
