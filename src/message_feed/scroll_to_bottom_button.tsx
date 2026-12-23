import "./scroll_to_bottom_button.css";

import type {JSX} from "@solidjs/web";
import {Match, Show, Switch, createMemo} from "solid-js";

import {$t} from "../i18n.ts";
import {ArrowRightIcon, ChevronDownIcon} from "../icons.tsx";
import {TooltipHotkeys, create_tooltip} from "../tooltips/tooltip.tsx";

export type ScrollToBottomButtonMode =
    "scroll_to_bottom" | "next_unread_topic" | "next_unread_direct_message";

// As in the web app, the button is for the mouse: keyboard users
// have End, n and p, so it stays out of the tab order and the accessibility
// tree. Its tooltip names the shortcut, as Zulip's does.
export function ScrollToBottomButtonView(props: {
    // What the button does, or undefined while it is hidden.
    mode: ScrollToBottomButtonMode | undefined;
    on_click: () => void;
    ref: (element: HTMLButtonElement) => void;
}): JSX.Element {
    const tooltip = create_tooltip({placement: "top"});
    const shown = (): boolean => props.mode !== undefined;
    // The button keeps its icon while it fades out.
    const icon_mode = createMemo(
        (previous: ScrollToBottomButtonMode = "scroll_to_bottom") => props.mode ?? previous,
    );
    return (
        <button
            {...tooltip.anchor_props}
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
            tabindex="-1"
            onClick={(event) => {
                event.currentTarget.blur();
                tooltip.hide();
                props.on_click();
            }}
        >
            <Show
                when={icon_mode() === "scroll_to_bottom"}
                fallback={<ArrowRightIcon class="scroll-to-bottom-button-icon" />}
            >
                <ChevronDownIcon class="scroll-to-bottom-button-icon" />
            </Show>
            <Show when={shown()}>
                <tooltip.Tooltip>
                    {() => (
                        <Switch>
                            <Match when={props.mode === "scroll_to_bottom"}>
                                {$t({defaultMessage: "Scroll to bottom"})}
                                <TooltipHotkeys keys={["End"]} />
                            </Match>
                            <Match when={props.mode === "next_unread_topic"}>
                                {$t({defaultMessage: "Go to next unread topic"})}
                                <TooltipHotkeys keys={["N"]} />
                            </Match>
                            <Match when={props.mode === "next_unread_direct_message"}>
                                {$t({defaultMessage: "Go to next unread direct message"})}
                                <TooltipHotkeys keys={["P"]} />
                            </Match>
                        </Switch>
                    )}
                </tooltip.Tooltip>
            </Show>
        </button>
    );
}
