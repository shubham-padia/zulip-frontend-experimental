// The info overlay, as zulip/zulip's informational overlays in
// web/src/info_overlay.ts (Apache-2.0), in Frosted's dialog look:
// tabs for the keyboard shortcuts, which ? opens, the message
// formatting help and the search filters.

import "./info_overlay.css";

import type {JSX} from "@solidjs/web";
import {
    For,
    Match,
    Show,
    Switch,
    createEffect,
    createMemo,
    createSignal,
    createUniqueId,
} from "solid-js";

import {has_mac_keyboard} from "../compose/compose_textarea.ts";
import {FilterField} from "../controls/filter_field.tsx";
import {IconButton} from "../controls/icon_button.tsx";
import {hotkey_name} from "../hotkeys/hotkey_name.ts";
import {
    KeyboardShortcutsList,
    shortcut_sections,
    shortcut_text,
} from "../hotkeys/keyboard_shortcuts.tsx";
import {$t} from "../i18n.ts";
import {CloseIcon, SearchIcon} from "../icons.tsx";
import {create_backdrop_click} from "../layout/backdrop_click.ts";
import {min_width_query, user_font_size_px} from "../layout/information_density.ts";
import {create_media_query} from "../layout/media_query.ts";
import {reading_order_key} from "../layout/page_direction.ts";
import {Tabs} from "../layout/tabs.tsx";
import {watch_leaving_view} from "../routing/on_leave_view.ts";
import {create_overlay_hash} from "../routing/overlay_hash.ts";
import {use_app} from "../state/app_context.ts";
import {is_current_user_guest} from "../state/permissions.ts";
import {EmptyState} from "../views/empty_state.tsx";
import {NextStepButton} from "../views/next_steps.tsx";

import {count_rows, find_in_help} from "./find_in_help.ts";
import type {InfoTab} from "./help_hash.ts";
import {parse_info_hash} from "./help_hash.ts";
import type {InfoOverlay} from "./info_overlay_state.ts";
import {MessageFormattingHelp} from "./message_formatting.tsx";
import {formatting_sections, formatting_text} from "./message_formatting_rows.ts";
import {SearchFiltersHelp, filter_sections, filter_text} from "./search_filters.tsx";

type HelpTab = {key: InfoTab; label: string; short_label: string; count: number};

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

// Where the tab has nothing of what the user looks for: the tabs that do.
function NoMatches(props: {
    tabs: readonly {key: InfoTab; label: string; count: number}[];
    on_open: (tab: InfoTab) => void;
}): JSX.Element {
    const others = createMemo(() => props.tabs.filter((tab) => tab.count > 0));
    return (
        <EmptyState
            icon={SearchIcon}
            title={
                others().length > 0
                    ? $t({defaultMessage: "No matches in this tab"})
                    : $t({defaultMessage: "No matches"})
            }
        >
            <Show when={others().length > 0}>
                <For each={others()} keyed={(tab) => tab.key}>
                    {(tab) => (
                        <NextStepButton
                            icon={SearchIcon}
                            on_click={() => {
                                props.on_open(tab().key);
                            }}
                        >
                            {$t(
                                {defaultMessage: "{tab} ({count, number})"},
                                {tab: tab().label, count: tab().count},
                            )}
                        </NextStepButton>
                    )}
                </For>
            </Show>
        </EmptyState>
    );
}

export function InfoOverlayDialog(props: {overlay: InfoOverlay}): JSX.Element {
    let dialog: HTMLDialogElement | undefined;
    let body: HTMLDivElement | undefined;
    const panel_id = createUniqueId();
    const {state} = use_app();
    const is_open = createMemo(() => props.overlay.tab() !== undefined);
    // Each time it opens, the overlay shows everything.
    const [query, set_query] = createSignal(() => {
        is_open();
        return "";
    });
    // The same rows for every query, so that the ones that stay are not
    // drawn again.
    const all_shortcuts = createMemo(shortcut_sections);
    const all_formatting = createMemo(formatting_sections);
    const all_filters = createMemo(() => filter_sections(is_current_user_guest(state)));
    const shortcuts = createMemo(() => find_in_help(all_shortcuts(), shortcut_text, query()));
    const formatting = createMemo(() => find_in_help(all_formatting(), formatting_text, query()));
    const filters = createMemo(() => find_in_help(all_filters(), filter_text, query()));
    // On a phone, short names keep the tabs on one line.
    const has_long_names = create_media_query(() =>
        min_width_query(640, user_font_size_px(state.settings_data)),
    );
    const tabs = createMemo((): HelpTab[] => [
        {
            key: "keyboard-shortcuts",
            label: $t({defaultMessage: "Keyboard shortcuts"}),
            short_label: $t({defaultMessage: "Shortcuts"}),
            count: count_rows(shortcuts()),
        },
        {
            key: "message-formatting",
            label: $t({defaultMessage: "Message formatting"}),
            short_label: $t({defaultMessage: "Formatting"}),
            count: count_rows(formatting()),
        },
        {
            key: "search-filters",
            label: $t({defaultMessage: "Search filters"}),
            short_label: $t({defaultMessage: "Search filters"}),
            count: count_rows(filters()),
        },
    ]);
    const is_finding = (): boolean => query().trim() !== "";
    const current_tab = (): InfoTab => props.overlay.tab() ?? "keyboard-shortcuts";
    const shown_tab = (): {label: string; count: number} | undefined =>
        tabs().find((tab) => tab.key === current_tab());

    createEffect(
        () => props.overlay.tab() !== undefined,
        (open) => {
            if (dialog === undefined) {
                return;
            }
            if (open && !dialog.open) {
                dialog.showModal();
                // The browser would focus the first tab.
                dialog.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]')?.focus();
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

    // Opened with a key or a button, it has no URL of its own.
    createEffect(
        () => props.overlay.tab() !== undefined,
        (open) =>
            open
                ? watch_leaving_view(() => {
                      if (parse_info_hash(window.location.hash) === undefined) {
                          props.overlay.close();
                      }
                  })
                : undefined,
    );

    // Each tab, and what is found in it, starts at its top.
    createEffect(
        () => [props.overlay.tab(), query()],
        () => {
            if (body !== undefined) {
                body.scrollTop = 0;
            }
        },
    );

    // The link or button that has the focus goes with its tab.
    function keep_focus_in_body(): void {
        if (body?.contains(document.activeElement) === true) {
            body.focus();
        }
    }

    // As Zulip's info overlay, the arrow keys switch tabs from
    // anywhere in the overlay; the tabs themselves handle them too.
    function switch_tab(step: number): void {
        const index = tabs().findIndex((tab) => tab.key === current_tab());
        const next = tabs()[(index + step + tabs().length) % tabs().length];
        if (next !== undefined) {
            keep_focus_in_body();
            props.overlay.open(next.key);
        }
    }

    return (
        <dialog
            ref={(element) => {
                dialog = element;
            }}
            class="info-overlay page-colors"
            aria-label={shown_tab()?.label}
            onClose={() => {
                props.overlay.close();
            }}
            {...create_backdrop_click(() => {
                props.overlay.close();
            })}
            onKeyDown={(event) => {
                if (event.defaultPrevented) {
                    return;
                }
                const key = hotkey_name(event, has_mac_keyboard());
                if ((key === "Ctrl+P" || key === "Cmd+P") && body !== undefined) {
                    event.preventDefault();
                    print_info_pane(shown_tab()?.label ?? "", body);
                    return;
                }
                // In the field, these are for its text.
                if (event.target instanceof HTMLInputElement) {
                    return;
                }
                // As in Zulip, ? closes the overlay too.
                if (key === "?") {
                    event.preventDefault();
                    props.overlay.close();
                    return;
                }
                const arrow = reading_order_key(event.key);
                if (arrow === "ArrowLeft" || arrow === "ArrowRight") {
                    event.preventDefault();
                    switch_tab(arrow === "ArrowLeft" ? -1 : 1);
                }
            }}
        >
            <div class="info-overlay-box">
                <div class="info-overlay-header">
                    <Tabs
                        label={$t({defaultMessage: "Help"})}
                        value={current_tab()}
                        tabs={tabs().map((tab) => ({
                            key: tab.key,
                            label: has_long_names() ? tab.label : tab.short_label,
                            count: is_finding() ? tab.count : undefined,
                        }))}
                        panel_id={panel_id}
                        on_change={(tab) => {
                            props.overlay.open(tab);
                        }}
                    />
                    <FilterField
                        class="info-overlay-find"
                        value={query()}
                        placeholder={$t({defaultMessage: "Find in all tabs"})}
                        label={$t({defaultMessage: "Find in all tabs"})}
                        on_input={set_query}
                    />
                    <IconButton
                        class="info-overlay-close"
                        label={$t({defaultMessage: "Close"})}
                        icon={CloseIcon}
                        size="large"
                        onClick={() => {
                            props.overlay.close();
                        }}
                    />
                </div>
                <p class="visually-hidden" role="status">
                    {is_finding() &&
                        $t(
                            {
                                defaultMessage:
                                    "{count, plural, =0 {No matches in this tab} one {# match in this tab} other {# matches in this tab}}",
                            },
                            {count: shown_tab()?.count ?? 0},
                        )}
                </p>
                <div
                    ref={(element) => {
                        body = element;
                    }}
                    id={panel_id}
                    class="info-overlay-body"
                    role="tabpanel"
                    aria-label={shown_tab()?.label}
                    // Focusable, so that the keyboard scrolls the tab.
                    tabindex="0"
                >
                    <Show
                        when={shown_tab()?.count !== 0}
                        fallback={
                            <NoMatches
                                tabs={tabs()}
                                on_open={(tab) => {
                                    keep_focus_in_body();
                                    props.overlay.open(tab);
                                }}
                            />
                        }
                    >
                        <Switch>
                            <Match when={current_tab() === "keyboard-shortcuts"}>
                                <KeyboardShortcutsList sections={shortcuts()} />
                            </Match>
                            <Match when={current_tab() === "message-formatting"}>
                                <MessageFormattingHelp sections={formatting()} />
                            </Match>
                            <Match when={current_tab() === "search-filters"}>
                                <SearchFiltersHelp sections={filters()} />
                            </Match>
                        </Switch>
                    </Show>
                </div>
            </div>
        </dialog>
    );
}
