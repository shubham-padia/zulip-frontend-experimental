// Items of a popover's menu of which one is checked, such as the
// values of a setting.

import "./popover_choices.css";

import type {JSX} from "@solidjs/web";
import {For, Show} from "solid-js";

import {CheckIcon} from "../icons.tsx";

export type PopoverChoice<T> = {
    value: T;
    label: string;
    description?: string;
    icon?: JSX.Element;
    // Shown in italics, as the web app's dropdown shows options that
    // are not names, such as "Any folder".
    italic?: boolean;
};

type PopoverChoicesProps<T> = {
    choices: readonly PopoverChoice<T>[];
    current: T;
    // Not called for the current choice.
    on_choose: (value: T) => void;
};

export function PopoverChoices<T>(props: PopoverChoicesProps<T>): JSX.Element {
    return (
        <For each={props.choices}>
            {(choice) => (
                <button
                    type="button"
                    class="popover-menu-item popover-choice"
                    role="menuitemradio"
                    aria-checked={choice.value === props.current ? "true" : "false"}
                    onClick={() => {
                        if (choice.value !== props.current) {
                            props.on_choose(choice.value);
                        }
                    }}
                >
                    {choice.icon}
                    <span class="popover-choice-text">
                        <span
                            class={[
                                "popover-choice-label",
                                {"popover-choice-label-italic": choice.italic === true},
                            ]}
                        >
                            {choice.label}
                        </span>
                        <Show when={choice.description}>
                            {(description) => (
                                <span class="popover-choice-description">{description()}</span>
                            )}
                        </Show>
                    </span>
                    <CheckIcon class="popover-choice-check" />
                </button>
            )}
        </For>
    );
}

// The choices of one setting under its title, in a menu with other
// items.
export function PopoverChoiceGroup<T>(
    props: PopoverChoicesProps<T> & {title: string},
): JSX.Element {
    return (
        <>
            <div class="popover-menu-header" aria-hidden="true">
                {props.title}
            </div>
            <div role="group" aria-label={props.title}>
                <PopoverChoices
                    choices={props.choices}
                    current={props.current}
                    on_choose={props.on_choose}
                />
            </div>
        </>
    );
}
