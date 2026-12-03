import "./scroll_to_bottom_button.css";

import type {JSX} from "@solidjs/web";
import {Show} from "solid-js";

import {$t} from "../i18n.ts";
import {ChevronDownIcon} from "../icons.tsx";
import {create_tooltip} from "../tooltips/tooltip.tsx";

// As in the web app, the button is for the mouse: keyboard users
// have End, so it stays out of the tab order and the accessibility
// tree. Its tooltip names that shortcut, as Zulip's does.
export function ScrollToBottomButtonView(props: {
    shown: boolean;
    on_click: () => void;
    ref: (element: HTMLButtonElement) => void;
}): JSX.Element {
    const tooltip = create_tooltip({placement: "top"});
    return (
        <button
            {...tooltip.anchor_props}
            ref={props.ref}
            type="button"
            class={["scroll-to-bottom-button", {"scroll-to-bottom-button-shown": props.shown}]}
            aria-hidden="true"
            tabindex="-1"
            onClick={(event) => {
                event.currentTarget.blur();
                tooltip.hide();
                props.on_click();
            }}
        >
            <ChevronDownIcon class="scroll-to-bottom-button-icon" />
            <Show when={props.shown}>
                <tooltip.Tooltip>
                    {() => (
                        <>
                            {$t({defaultMessage: "Scroll to bottom"})}
                            <kbd class="tooltip-hotkey">End</kbd>
                        </>
                    )}
                </tooltip.Tooltip>
            </Show>
        </button>
    );
}
