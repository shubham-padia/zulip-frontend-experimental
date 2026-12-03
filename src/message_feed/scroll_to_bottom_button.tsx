import "./scroll_to_bottom_button.css";

import type {JSX} from "@solidjs/web";

import {$t} from "../i18n.ts";
import {ChevronDownIcon} from "../icons.tsx";

// As in the web app, the button is for the mouse: keyboard users
// have End, so it stays out of the tab order and the accessibility
// tree.
export function ScrollToBottomButtonView(props: {
    shown: boolean;
    on_click: () => void;
    ref: (element: HTMLButtonElement) => void;
}): JSX.Element {
    return (
        <button
            ref={props.ref}
            type="button"
            class={["scroll-to-bottom-button", {"scroll-to-bottom-button-shown": props.shown}]}
            data-tooltip={$t({defaultMessage: "Scroll to bottom"})}
            data-tooltip-hotkey="End"
            aria-hidden="true"
            tabindex="-1"
            onClick={(event) => {
                event.currentTarget.blur();
                props.on_click();
            }}
        >
            <ChevronDownIcon class="scroll-to-bottom-button-icon" />
        </button>
    );
}
