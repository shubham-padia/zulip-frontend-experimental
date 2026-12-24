// A choice of one of a few values, side by side, with the picked one
// tinted. For the parts of a page, use Tabs instead.

import "../controls/sign_choices.css";

import type {JSX} from "@solidjs/web";
import {For, createUniqueId} from "solid-js";

export function SegmentedChoice<K extends string>(props: {
    label: string;
    value: K;
    choices: readonly {value: K; label: string}[];
    class?: string;
    on_change: (value: K) => void;
}): JSX.Element {
    const name = createUniqueId();
    return (
        <div class={["sign-choices", props.class]} role="radiogroup" aria-label={props.label}>
            <For each={props.choices} keyed={(choice) => choice.value}>
                {(choice) => (
                    <label class="sign-choice">
                        <input
                            type="radio"
                            class="visually-hidden"
                            name={name}
                            value={choice().value}
                            checked={choice().value === props.value}
                            onChange={() => {
                                props.on_change(choice().value);
                            }}
                        />
                        {choice().label}
                    </label>
                )}
            </For>
        </div>
    );
}
