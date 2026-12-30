// Names over a line: Tabs switches between the parts of a dialog or
// page, with the keyboard behavior of zulip/zulip's components.toggle
// (Apache-2.0), and TabLinks is for parts that each have a URL.

import "./tabs.css";

import type {JSX} from "@solidjs/web";
import {For, Show, createEffect} from "solid-js";

import {reading_order_key} from "./page_direction.ts";

type Tab<K extends string> = {
    key: K;
    label: string;
    // How many things the part has, such as unread messages.
    count?: number | undefined;
    // Shows the tab, but does not let the user choose it.
    disabled?: boolean;
    // Why it is disabled, as its tooltip.
    disabled_reason?: string;
};

// On a phone, the tabs can be wider than the screen, above all with the
// long words of some languages, and scroll. Gives the ref of the
// element that holds them.
function keep_selected_in_view(selected: () => string): (element: HTMLElement) => void {
    let tabs: HTMLElement | undefined;
    createEffect(selected, () => {
        // A dialog that holds the tabs may only be opening now.
        const frame = requestAnimationFrame(() => {
            // Where all of them fit, this could only scroll the page.
            if (tabs !== undefined && tabs.scrollWidth > tabs.clientWidth) {
                tabs.querySelector("[aria-current], [aria-selected='true']")?.scrollIntoView({
                    block: "nearest",
                    inline: "center",
                });
            }
        });
        return () => {
            cancelAnimationFrame(frame);
        };
    });
    return (element) => {
        tabs = element;
    };
}

// All of a tab's text, to keep the room for it in bold.
function tab_text(tab: {label: string; count?: number | undefined}): string {
    return (tab.count ?? 0) > 0 ? `${tab.label} ${tab.count}` : tab.label;
}

function TabLabel(props: {label: string; count: number | undefined}): JSX.Element {
    return (
        <span>
            {props.label}
            <Show when={(props.count ?? 0) > 0}>
                {" "}
                <span class="line-tab-count">{props.count}</span>
            </Show>
        </span>
    );
}

export function Tabs<K extends string>(props: {
    label: string;
    value: K;
    tabs: readonly Tab<K>[];
    // The id of the tabpanel element that the tabs switch, if they
    // switch only one.
    panel_id?: string;
    class?: string;
    // The selected tab when the tabs first show, such as to focus it.
    selected_ref?: (element: HTMLButtonElement) => void;
    on_change: (key: K) => void;
}): JSX.Element {
    let list: HTMLElement | undefined;
    const buttons = new Map<K, HTMLButtonElement>();
    const keep_selected = keep_selected_in_view(() => props.value);
    const move = (step: number): void => {
        const tabs = props.tabs.filter((tab) => tab.disabled !== true);
        const index = tabs.findIndex((tab) => tab.key === props.value);
        const next = tabs[index + step];
        if (next !== undefined) {
            props.on_change(next.key);
            buttons.get(next.key)?.focus();
        }
    };
    // Where something else switches the tabs, such as a link to one, the
    // focus goes along, as only the selected tab is in the tab order.
    createEffect(
        () => props.value,
        (value) => {
            if (list?.contains(document.activeElement) === true) {
                buttons.get(value)?.focus();
            }
        },
    );
    return (
        <div
            ref={(element) => {
                list = element;
                keep_selected(element);
            }}
            class={["line-tabs", props.class]}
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
            <For each={props.tabs} keyed={(tab) => tab.key}>
                {(tab) => (
                    <button
                        ref={(element) => {
                            buttons.set(tab().key, element);
                            if (tab().key === props.value) {
                                props.selected_ref?.(element);
                            }
                        }}
                        type="button"
                        role="tab"
                        class="line-tab"
                        data-label={tab_text(tab())}
                        data-tab={tab().key}
                        aria-selected={tab().key === props.value ? "true" : "false"}
                        aria-controls={props.panel_id}
                        // Not the disabled attribute, with which some
                        // browsers show no tooltip.
                        aria-disabled={tab().disabled === true ? "true" : undefined}
                        data-tooltip={tab().disabled === true ? tab().disabled_reason : undefined}
                        tabindex={tab().key === props.value ? 0 : -1}
                        onClick={() => {
                            if (tab().disabled !== true) {
                                props.on_change(tab().key);
                            }
                        }}
                    >
                        <TabLabel label={tab().label} count={tab().count} />
                    </button>
                )}
            </For>
        </div>
    );
}

export function TabLinks<K extends string>(props: {
    label: string;
    value: K;
    tabs: readonly (Tab<K> & {href: string})[];
    class?: string;
    on_click?: (key: K) => void;
}): JSX.Element {
    const keep_selected = keep_selected_in_view(() => props.value);
    return (
        <nav ref={keep_selected} class={["line-tabs", props.class]} aria-label={props.label}>
            <For each={props.tabs} keyed={(tab) => tab.key}>
                {(tab) => (
                    <Show
                        when={tab().disabled !== true}
                        fallback={
                            <span
                                class="line-tab"
                                data-label={tab_text(tab())}
                                aria-disabled="true"
                                data-tooltip={tab().disabled_reason}
                            >
                                {tab().label}
                            </span>
                        }
                    >
                        <a
                            class="line-tab"
                            data-label={tab_text(tab())}
                            href={tab().href}
                            aria-current={tab().key === props.value ? "page" : undefined}
                            onClick={() => props.on_click?.(tab().key)}
                        >
                            <TabLabel label={tab().label} count={tab().count} />
                        </a>
                    </Show>
                )}
            </For>
        </nav>
    );
}
