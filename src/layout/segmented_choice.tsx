// A choice of one of a few values, side by side on a track. For the
// parts of a page, use Tabs instead.

import "../controls/segmented_control.css";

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
        <div class={["segmented-control", props.class]} role="radiogroup" aria-label={props.label}>
            <For each={props.choices} keyed={(choice) => choice.value}>
                {(choice) => (
                    <label class="segmented-control-choice">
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
