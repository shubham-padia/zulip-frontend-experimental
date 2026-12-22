// Tabs that switch between views of one settings section, such as
// the user list's Users, Deactivated and Invitations, in the look of
// zulip/zulip's components.toggle (Apache-2.0).

import "./settings_tab_switcher.css";

import type {JSX} from "@solidjs/web";
import {For} from "solid-js";

import {reading_order_key} from "../../layout/page_direction.ts";

export function SettingsTabSwitcher<K extends string>(props: {
    label: string;
    value: K;
    tabs: readonly {key: K; label: string}[];
    on_change: (key: K) => void;
}): JSX.Element {
    const buttons: HTMLButtonElement[] = [];
    const move = (from: number, step: number): void => {
        const count = props.tabs.length;
        const index = (from + step + count) % count;
        const tab = props.tabs[index];
        if (tab !== undefined) {
            props.on_change(tab.key);
            buttons[index]?.focus();
        }
    };
    return (
        <div class="settings-tab-switcher" role="tablist" aria-label={props.label}>
            <For each={props.tabs}>
                {(tab, index) => (
                    <button
                        ref={(element) => {
                            buttons[index()] = element;
                        }}
                        type="button"
                        role="tab"
                        class={[
                            "settings-tab-switcher-tab",
                            {"settings-tab-switcher-tab-selected": tab.key === props.value},
                        ]}
                        aria-selected={tab.key === props.value ? "true" : "false"}
                        tabindex={tab.key === props.value ? 0 : -1}
                        onClick={() => {
                            props.on_change(tab.key);
                        }}
                        onKeyDown={(event) => {
                            const key = reading_order_key(event.key);
                            if (key === "ArrowRight") {
                                event.preventDefault();
                                move(index(), 1);
                            } else if (key === "ArrowLeft") {
                                event.preventDefault();
                                move(index(), -1);
                            }
                        }}
                    >
                        {tab.label}
                    </button>
                )}
            </For>
        </div>
    );
}
