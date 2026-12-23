import "./scroll_to_bottom_button.css";

import type {JSX} from "@solidjs/web";
import {Show, createMemo} from "solid-js";

import {$t} from "../i18n.ts";
import {ArrowRightIcon, ChevronDownIcon} from "../icons.tsx";

export type ScrollToBottomButtonMode =
    "scroll_to_bottom" | "next_unread_topic" | "next_unread_direct_message";

const mode_hotkeys: Record<ScrollToBottomButtonMode, string> = {
    scroll_to_bottom: "End",
    next_unread_topic: "N",
    next_unread_direct_message: "P",
};

function mode_label(mode: ScrollToBottomButtonMode): string {
    switch (mode) {
        case "scroll_to_bottom":
            return $t({defaultMessage: "Scroll to bottom"});
        case "next_unread_topic":
            return $t({defaultMessage: "Go to next unread topic"});
    }
    return $t({defaultMessage: "Go to next unread direct message"});
}

// As in the web app, the button is for the mouse: keyboard users
// have End, n and p, so it stays out of the tab order and the accessibility
// tree. Its tooltip names the shortcut, as Zulip's does.
export function ScrollToBottomButtonView(props: {
    // What the button does, or undefined while it is hidden.
    mode: ScrollToBottomButtonMode | undefined;
    on_click: () => void;
    ref: (element: HTMLButtonElement) => void;
}): JSX.Element {
    const shown = (): boolean => props.mode !== undefined;
    // The button keeps its icon while it fades out.
    const icon_mode = createMemo(
        (previous: ScrollToBottomButtonMode = "scroll_to_bottom") => props.mode ?? previous,
    );
    return (
        <button
            ref={props.ref}
            type="button"
            class={[
                "scroll-to-bottom-button",
                {
                    "scroll-to-bottom-button-shown": shown(),
                    "scroll-to-bottom-button-next": icon_mode() !== "scroll_to_bottom",
                },
            ]}
            aria-hidden="true"
            data-tooltip={props.mode && mode_label(props.mode)}
            data-tooltip-hotkey={props.mode && mode_hotkeys[props.mode]}
            data-tooltip-placement="top"
            tabindex="-1"
            onClick={(event) => {
                event.currentTarget.blur();
                props.on_click();
            }}
        >
            <Show
                when={icon_mode() === "scroll_to_bottom"}
                fallback={<ArrowRightIcon class="scroll-to-bottom-button-icon" />}
            >
                <ChevronDownIcon class="scroll-to-bottom-button-icon" />
            </Show>
        </button>
    );
}
