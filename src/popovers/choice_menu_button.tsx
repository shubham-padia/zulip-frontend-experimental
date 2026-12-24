// A button that opens a menu of choices, such as the topics filter of
// Inbox.

import type {JSX} from "@solidjs/web";
import {Show, createSignal, omit} from "solid-js";

import {Popover} from "./popover.tsx";
import type {PopoverChoice} from "./popover_choices.tsx";
import {PopoverChoices} from "./popover_choices.tsx";
import type {PopoverPlacement} from "./popover_position.ts";

// A button that opens a menu of choices under it. The menu exists
// only while it is open: a view has one for every topic.
export function ChoiceMenuButton<T>(
    props: {
        menu_label: string;
        placement: PopoverPlacement;
        choices: readonly PopoverChoice<T>[];
        current: T;
        on_choose: (value: T) => void;
    } & JSX.ButtonHTMLAttributes<HTMLButtonElement>,
): JSX.Element {
    const [anchor, set_anchor] = createSignal<HTMLElement | undefined>(undefined);
    const attributes = omit(
        props,
        "menu_label",
        "placement",
        "choices",
        "current",
        "on_choose",
        "children",
    );
    return (
        <>
            <button
                {...attributes}
                type="button"
                aria-haspopup="menu"
                aria-expanded={anchor() === undefined ? "false" : "true"}
                onClick={(event) => {
                    const button = event.currentTarget;
                    set_anchor((current) => (current === undefined ? button : undefined));
                }}
            >
                {props.children}
            </button>
            <Show when={anchor()}>
                {(button) => (
                    <Popover
                        anchor={button()}
                        placement={props.placement}
                        label={props.menu_label}
                        role="menu"
                        class="view-menu"
                        focus_checked
                        on_close={() => {
                            set_anchor(undefined);
                        }}
                    >
                        <PopoverChoices
                            choices={props.choices}
                            current={props.current}
                            on_choose={props.on_choose}
                        />
                    </Popover>
                )}
            </Show>
        </>
    );
}
