// Tabs that switch between the parts of a dialog: Frosted's segmented
// control, with the keyboard behavior of zulip/zulip's
// components.toggle (Apache-2.0).

import "./segmented_tabs.css";

import type {JSX} from "@solidjs/web";
import {For} from "solid-js";

import {reading_order_key} from "./page_direction.ts";

export function SegmentedTabs<K extends string>(props: {
    label: string;
    value: K;
    tabs: readonly {key: K; label: string}[];
    // The id of the tabpanel element that the tabs switch.
    panel_id: string;
    on_change: (key: K) => void;
}): JSX.Element {
    const buttons: HTMLButtonElement[] = [];
    const move = (step: number): void => {
        const index = props.tabs.findIndex((tab) => tab.key === props.value);
        const next_index = (index + step + props.tabs.length) % props.tabs.length;
        const next = props.tabs[next_index];
        if (next !== undefined) {
            props.on_change(next.key);
            buttons[next_index]?.focus();
        }
    };
    return (
        <div
            class="segmented-tabs"
            role="tablist"
            aria-label={props.label}
            onKeyDown={(event) => {
                const key = reading_order_key(event.key);
                if (key === "ArrowRight" || key === "ArrowLeft") {
                    event.preventDefault();
                    move(key === "ArrowRight" ? 1 : -1);
                }
            }}
        >
            <For each={props.tabs}>
                {(tab, index) => (
                    <button
                        ref={(element) => {
                            buttons[index()] = element;
                        }}
                        type="button"
                        role="tab"
                        class="segmented-tab"
                        data-tab={tab.key}
                        aria-selected={tab.key === props.value ? "true" : "false"}
                        aria-controls={props.panel_id}
                        tabindex={tab.key === props.value ? 0 : -1}
                        onClick={() => {
                            props.on_change(tab.key);
                        }}
                    >
                        {tab.label}
                    </button>
                )}
            </For>
        </div>
    );
}
