// The info overlay, as zulip/zulip's informational overlays in
// web/src/info_overlay.ts (Apache-2.0), in Frosted's dialog look:
// tabs for the keyboard shortcuts, which ? opens, the message
// formatting help and the search filters.

import "./info_overlay.css";

import type {JSX} from "@solidjs/web";
import type {Accessor} from "solid-js";
import {Match, Switch, createEffect, createSignal} from "solid-js";

import {has_mac_keyboard} from "../compose/compose_textarea.ts";
import {hotkey_name} from "../hotkeys/hotkey_name.ts";
import {KeyboardShortcutsList} from "../hotkeys/keyboard_shortcuts.tsx";
import {$t} from "../i18n.ts";
import {CloseIcon} from "../icons.tsx";
import {create_overlay_hash} from "../routing/overlay_hash.ts";
import {SettingsTabSwitcher} from "../settings/controls/settings_tab_switcher.tsx";
import type {AppState} from "../state/types.ts";

import type {InfoTab} from "./help_hash.ts";
import {parse_info_hash} from "./help_hash.ts";
import {MessageFormattingHelp} from "./message_formatting.tsx";
import {SearchFiltersHelp} from "./search_filters.tsx";

export type InfoOverlay = {
    // The tab shown, or undefined while the overlay is closed.
    tab: Accessor<InfoTab | undefined>;
    open: (tab: InfoTab) => void;
    close: () => void;
};

const overlays_by_state = new WeakMap<AppState, InfoOverlay>();

// Which tab of the overlay is open, shared by the session's
// components, such as the help menu and the ? key.
export function info_overlay(state: AppState): InfoOverlay {
    let overlay = overlays_by_state.get(state);
    if (overlay === undefined) {
        const [tab, set_tab] = createSignal<InfoTab | undefined>(undefined);
        overlay = {
            tab,
            open(tab) {
                set_tab(tab);
            },
            close() {
                set_tab(undefined);
            },
        };
        overlays_by_state.set(state, overlay);
    }
    return overlay;
}

// As Zulip's info_overlay.print_current_pane: prints the tab's
// content alone, under its title, rather than the page behind the
// overlay.
export function print_info_pane(title: string, body: Element): void {
    const container = document.createElement("div");
    container.id = "zulip-print-container";
    const heading = document.createElement("h1");
    heading.className = "zulip-print-title";
    heading.textContent = title;
    const content = document.createElement("div");
    content.className = "zulip-print-body";
    content.append(...[...body.childNodes].map((node) => node.cloneNode(true)));
    container.append(heading, content);
    document.body.append(container);

    const after_print = (): void => {
        container.remove();
        window.removeEventListener("afterprint", after_print);
    };
    window.addEventListener("afterprint", after_print);
    window.print();
}

function info_tabs(): {key: InfoTab; label: string}[] {
    return [
        {key: "keyboard-shortcuts", label: $t({defaultMessage: "Keyboard shortcuts"})},
        {key: "message-formatting", label: $t({defaultMessage: "Message formatting"})},
        {key: "search-filters", label: $t({defaultMessage: "Search filters"})},
    ];
}

export function InfoOverlayDialog(props: {overlay: InfoOverlay}): JSX.Element {
    let dialog: HTMLDialogElement | undefined;
    let body: HTMLDivElement | undefined;
    const tabs = info_tabs();
    const current_tab = (): InfoTab => props.overlay.tab() ?? "keyboard-shortcuts";

    createEffect(
        () => props.overlay.tab() !== undefined,
        (open) => {
            if (dialog === undefined) {
                return;
            }
            if (open && !dialog.open) {
                dialog.showModal();
            } else if (!open && dialog.open) {
                dialog.close();
            }
        },
    );

    // A link such as #keyboard-shortcuts opens its tab, and closing the
    // overlay then goes back to the view behind it.
    const overlay_hash = create_overlay_hash((hash) => parse_info_hash(hash) !== undefined);
    createEffect(
        () => {
            const hash = overlay_hash.hash();
            return hash === undefined ? undefined : parse_info_hash(hash);
        },
        (tab, previous_tab) => {
            if (tab !== undefined) {
                props.overlay.open(tab);
            } else if (previous_tab !== undefined) {
                props.overlay.close();
            }
        },
    );
    createEffect(
        () => props.overlay.tab() !== undefined,
        (open, was_open) => {
            if (!open && was_open === true) {
                overlay_hash.leave();
            }
        },
    );

    // Each tab starts at its top.
    createEffect(
        () => props.overlay.tab(),
        () => {
            if (body !== undefined) {
                body.scrollTop = 0;
            }
        },
    );

    // As Zulip's info overlay, the arrow keys switch tabs from
    // anywhere in the overlay; the tabs themselves handle them too.
    function switch_tab(step: number): void {
        const index = tabs.findIndex((tab) => tab.key === current_tab());
        const next = tabs[(index + step + tabs.length) % tabs.length];
        if (next !== undefined) {
            props.overlay.open(next.key);
        }
    }

    return (
        <dialog
            ref={(element) => {
                dialog = element;
            }}
            class="info-overlay"
            aria-label={tabs.find((tab) => tab.key === current_tab())?.label}
            onClose={() => {
                props.overlay.close();
            }}
            onClick={(event) => {
                // A click on the backdrop, outside the dialog's box.
                if (event.target === event.currentTarget) {
                    props.overlay.close();
                }
            }}
            onKeyDown={(event) => {
                if (event.defaultPrevented) {
                    return;
                }
                const key = hotkey_name(event, has_mac_keyboard());
                if ((key === "Ctrl+P" || key === "Cmd+P") && body !== undefined) {
                    event.preventDefault();
                    print_info_pane(
                        tabs.find((tab) => tab.key === current_tab())?.label ?? "",
                        body,
                    );
                    return;
                }
                // As in Zulip, ? closes the overlay too.
                if (event.key === "?") {
                    event.preventDefault();
                    props.overlay.close();
                } else if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
                    event.preventDefault();
                    switch_tab(event.key === "ArrowLeft" ? -1 : 1);
                }
            }}
        >
            <div class="info-overlay-box">
                <div class="info-overlay-header">
                    <SettingsTabSwitcher
                        label={$t({defaultMessage: "Help"})}
                        value={current_tab()}
                        tabs={tabs}
                        on_change={(tab) => {
                            props.overlay.open(tab);
                        }}
                    />
                    <button
                        type="button"
                        class="info-overlay-close"
                        aria-label={$t({defaultMessage: "Close"})}
                        title={$t({defaultMessage: "Close"})}
                        onClick={() => {
                            props.overlay.close();
                        }}
                    >
                        <CloseIcon class="info-overlay-close-icon" />
                    </button>
                </div>
                <div
                    ref={(element) => {
                        body = element;
                    }}
                    class="info-overlay-body"
                    role="tabpanel"
                    // Focusable, so that the keyboard scrolls the tab.
                    tabindex="0"
                >
                    <Switch>
                        <Match when={current_tab() === "keyboard-shortcuts"}>
                            <KeyboardShortcutsList />
                        </Match>
                        <Match when={current_tab() === "message-formatting"}>
                            <MessageFormattingHelp />
                        </Match>
                        <Match when={current_tab() === "search-filters"}>
                            <SearchFiltersHelp />
                        </Match>
                    </Switch>
                </div>
            </div>
        </dialog>
    );
}
