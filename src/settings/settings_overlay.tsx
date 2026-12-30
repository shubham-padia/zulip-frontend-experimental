// The settings overlay: personal and organization settings, as
// zulip/zulip's settings_overlay.hbs and settings.ts (Apache-2.0). It
// opens over the app at #settings/<section> or
// #organization/<section>, and closing it returns to the view it
// opened over.

import "./settings_overlay.css";

import type {JSX} from "@solidjs/web";
import {For, Show, createEffect, createMemo, onSettled} from "solid-js";

import {has_mac_keyboard} from "../compose/compose_textarea.ts";
import {HelpLink} from "../controls/help_link.tsx";
import {IconButton, IconButtonLink} from "../controls/icon_button.tsx";
import {DemoOrganizationWarning} from "../demo_organizations/demo_organization_warning.tsx";
import {trap_tab} from "../focus_trap.ts";
import {hotkey_name} from "../hotkeys/hotkey_name.ts";
import {$t} from "../i18n.ts";
import {ChevronDownIcon, ChevronLeftIcon, ChevronRightIcon, CloseIcon} from "../icons.tsx";
import {create_backdrop_click} from "../layout/backdrop_click.ts";
import {min_width_query, user_font_size_px} from "../layout/information_density.ts";
import {create_media_query} from "../layout/media_query.ts";
import {use_overlay_escape} from "../layout/overlay_escape.ts";
import {reading_order_key} from "../layout/page_direction.ts";
import {TabLinks} from "../layout/tabs.tsx";
import {replace_hash} from "../routing/history_entry.ts";
import {use_app} from "../state/app_context.ts";
import {is_organization_admin} from "../state/permissions.ts";

import {KeptChangesContext, create_kept_changes} from "./pending_changes.tsx";
import {can_see_section, section_lock_reason} from "./section_locks.ts";
import type {SectionPage} from "./section_page.ts";
import {SectionPageContext} from "./section_page.ts";
import {settings_section_views} from "./section_views.tsx";
import {SettingsIcon} from "./settings_icons.tsx";
import type {SettingsRoute, SettingsSection, SettingsTab} from "./settings_sections.ts";
import {first_section, settings_sections} from "./settings_sections.ts";

function tab_title(tab: SettingsTab): string {
    return tab === "settings"
        ? $t({defaultMessage: "Personal settings"})
        : $t({defaultMessage: "Organization settings"});
}

function SectionPlaceholder(): JSX.Element {
    return (
        <p class="settings-placeholder">
            {$t({defaultMessage: "This section is not available yet."})}
        </p>
    );
}

function SettingsNavRow(props: {
    section: SettingsSection;
    href: string;
    current: boolean;
    // Whether the section takes the place of the list.
    opens_page: boolean;
}): JSX.Element {
    const {state} = use_app();
    let link: HTMLAnchorElement | undefined;
    // In a low window, the page that a link opens can be further down.
    createEffect(
        () => props.current,
        (is_current) => {
            if (is_current) {
                link?.scrollIntoView?.({block: "nearest"});
            }
        },
    );
    return (
        <li>
            <a
                ref={(element) => {
                    link = element;
                }}
                class={["settings-nav-row", {"settings-nav-row-current": props.current}]}
                href={props.href}
                aria-current={props.current ? "page" : undefined}
            >
                <SettingsIcon name={props.section.icon} class="settings-nav-icon" />
                <span class="settings-nav-label">{props.section.label()}</span>
                <Show when={section_lock_reason(state, props.section)}>
                    {(reason) => (
                        <span
                            class="settings-nav-lock"
                            role="img"
                            aria-label={reason()}
                            data-tooltip={reason()}
                        >
                            <SettingsIcon name="lock" class="settings-nav-lock-icon" />
                        </span>
                    )}
                </Show>
                <Show when={props.opens_page}>
                    <ChevronRightIcon class="settings-nav-arrow" />
                </Show>
            </a>
        </li>
    );
}

export function SettingsOverlay(props: {
    route: SettingsRoute;
    // The hash of a section in the navigation.
    section_hash: (section: SettingsSection) => string;
    // The hash of the section last shown of a tab.
    tab_hash: (tab: SettingsTab) => string;
    // Whether the user asked for the organization's less used sections.
    shows_minor_sections: boolean;
    on_show_minor_sections: (show: boolean) => void;
    on_close: () => void;
}): JSX.Element {
    const {state} = use_app();
    // Below Zulip's md breakpoint, the overlay shows either the
    // navigation or a section, as the web app's mobile settings do.
    const is_wide = create_media_query(() =>
        min_width_query(768, user_font_size_px(state.settings_data)),
    );
    const is_narrow = (): boolean => !is_wide();
    const section_page: SectionPage = {
        get title() {
            return current_section().label();
        },
        get icon() {
            return current_section().icon;
        },
    };
    const current_section = createMemo(() =>
        can_see_section(state, props.route.section)
            ? props.route.section
            : first_section(props.route.tab),
    );
    const available_sections = createMemo(() =>
        settings_sections.filter(
            (section) => section.tab === props.route.tab && can_see_section(state, section),
        ),
    );
    // As in the web app, users who are not administrators see the
    // organization's main sections first, and the others on asking.
    const has_minor_sections = (): boolean =>
        !is_organization_admin(state) &&
        available_sections().some((section) => section.is_minor === true);
    const shows_minor_sections = (): boolean =>
        !has_minor_sections() || props.shows_minor_sections || current_section().is_minor === true;
    const visible_sections = createMemo(() =>
        available_sections().filter(
            (section) => section.is_minor !== true || shows_minor_sections(),
        ),
    );
    function toggle_minor_sections(): void {
        const show = !shows_minor_sections();
        props.on_show_minor_sections(show);
        if (!show && current_section().is_minor === true) {
            window.location.hash = props.section_hash(first_section("organization"));
        }
    }
    const section_view = createMemo(
        () => settings_section_views[`${props.route.tab}/${current_section().key}`],
    );
    // On narrow screens, the bare "#settings" hash shows the
    // navigation, and a section hash shows the section.
    const show_nav_only = (): boolean => is_narrow() && !props.route.section_given;

    const tab_href = (tab: SettingsTab): string => (is_narrow() ? `#${tab}` : props.tab_hash(tab));

    const kept_changes = create_kept_changes();

    // As in the web app, the address names the section shown, except
    // on narrow screens, where a hash without one shows the navigation.
    createEffect(
        () =>
            current_section() === props.route.section && (is_narrow() || props.route.section_given)
                ? undefined
                : props.section_hash(current_section()),
        (hash) => {
            if (hash !== undefined) {
                replace_hash(hash);
            }
        },
    );

    // Focus moves into the overlay, onto the current section's row,
    // so that the arrow keys go through the sections, or onto the
    // section where the navigation is not beside it. It goes back to
    // where it was when the overlay closes.
    let page: HTMLDivElement | undefined;
    let nav: HTMLUListElement | undefined;
    let content: HTMLDivElement | undefined;
    const nav_rows = (): HTMLElement[] => [
        ...(nav?.querySelectorAll<HTMLElement>(":scope a.settings-nav-row") ?? []),
    ];
    onSettled(() => {
        const opener = document.activeElement;
        const current_row = nav_rows().find((row) => row.hasAttribute("aria-current"));
        (is_narrow() ? content : current_row)?.focus({preventScroll: true});
        return () => {
            if (opener instanceof HTMLElement && opener.isConnected) {
                opener.focus({preventScroll: true});
            }
        };
    });
    use_overlay_escape(
        () => page,
        () => {
            props.on_close();
        },
    );

    // A section shows from its top, also when the one before it was
    // scrolled down.
    createEffect(
        current_section,
        () => {
            content?.scrollTo?.({top: 0});
        },
        {defer: true},
    );

    // The keys of the web app's settings_panel_menu.ts: up and down
    // show the section above or below, left and right the personal or
    // the organization settings, and Enter goes to the section's
    // first control.
    function handle_nav_key(event: KeyboardEvent): void {
        const key = hotkey_name(event, has_mac_keyboard());
        if (key === undefined) {
            return;
        }
        const rows = nav_rows();
        const focused = rows.findIndex((row) => row === document.activeElement);
        if (focused === -1) {
            return;
        }
        const show_row = (index: number): void => {
            const row = rows[index];
            row?.focus();
            row?.click();
        };
        const show_tab = (tab: SettingsTab): void => {
            if (tab !== props.route.tab) {
                window.location.hash = props.tab_hash(tab);
                focus_current_row = true;
            }
        };
        switch (reading_order_key(key)) {
            case "ArrowUp":
            case "K":
                show_row(focused - 1);
                break;
            case "ArrowDown":
            case "J":
                show_row(focused + 1);
                break;
            case "ArrowLeft":
            case "H":
                show_tab("settings");
                break;
            case "ArrowRight":
            case "L":
                show_tab("organization");
                break;
            case "Enter": {
                if (rows[focused]?.hasAttribute("aria-current") !== true) {
                    return;
                }
                [
                    ...(content?.querySelectorAll<HTMLElement>(
                        ":scope :is(input, button, select, textarea):not(:disabled)",
                    ) ?? []),
                ]
                    .find((control) => control.checkVisibility?.() ?? true)
                    ?.focus();
                break;
            }
            default:
                return;
        }
        event.preventDefault();
        event.stopPropagation();
    }
    // The other tab's rows show once its hash is the address.
    let focus_current_row = false;
    createEffect(visible_sections, () => {
        if (focus_current_row) {
            focus_current_row = false;
            nav_rows()
                .find((row) => row.hasAttribute("aria-current"))
                ?.focus();
        }
    });

    return (
        <div
            class="settings-overlay"
            {...create_backdrop_click(() => {
                props.on_close();
            })}
        >
            <div
                ref={(element) => {
                    page = element;
                }}
                class={[
                    "settings-page",
                    {
                        "settings-page-nav-only": show_nav_only(),
                        "settings-page-section-only": is_narrow() && !show_nav_only(),
                    },
                ]}
                role="dialog"
                aria-modal="true"
                aria-label={tab_title(props.route.tab)}
                onKeyDown={(event) => {
                    // Focus stays in the overlay, as in a modal.
                    if (event.key === "Tab" && page !== undefined) {
                        trap_tab(page, event);
                    }
                }}
            >
                <div class="settings-nav-column">
                    <Show when={!is_narrow()}>
                        <p class="settings-nav-title">{$t({defaultMessage: "Settings"})}</p>
                    </Show>
                    <TabLinks<SettingsTab>
                        class="settings-tabs"
                        label={$t({defaultMessage: "Settings categories"})}
                        value={props.route.tab}
                        tabs={[
                            {
                                key: "settings",
                                label: $t({defaultMessage: "Personal"}),
                                href: tab_href("settings"),
                            },
                            {
                                key: "organization",
                                label: $t({defaultMessage: "Organization"}),
                                href: tab_href("organization"),
                            },
                        ]}
                    />
                    <ul
                        ref={(element) => {
                            nav = element;
                        }}
                        class="settings-nav"
                        aria-label={tab_title(props.route.tab)}
                        onKeyDown={handle_nav_key}
                    >
                        <For each={visible_sections()}>
                            {(section) => (
                                <SettingsNavRow
                                    section={section}
                                    href={props.section_hash(section)}
                                    current={section === current_section()}
                                    opens_page={show_nav_only()}
                                />
                            )}
                        </For>
                        <Show when={has_minor_sections()}>
                            <li>
                                <button
                                    type="button"
                                    class="settings-nav-row settings-nav-more-button"
                                    aria-expanded={shows_minor_sections() ? "true" : "false"}
                                    onClick={toggle_minor_sections}
                                >
                                    <ChevronDownIcon class="settings-nav-icon" />
                                    <span class="settings-nav-label">
                                        {shows_minor_sections()
                                            ? $t({defaultMessage: "Show fewer"})
                                            : $t({defaultMessage: "Show more"})}
                                    </span>
                                </button>
                            </li>
                        </Show>
                    </ul>
                </div>
                <div class="settings-content-column gray-ground">
                    <div class="settings-header">
                        <Show when={is_narrow() && !show_nav_only()}>
                            <IconButtonLink
                                class="settings-back-button"
                                href={`#${props.route.tab}`}
                                label={$t({defaultMessage: "Back"})}
                                icon={ChevronLeftIcon}
                                size="large"
                            />
                        </Show>
                        <h1 class="settings-header-title">
                            {show_nav_only()
                                ? $t({defaultMessage: "Settings"})
                                : current_section().label()}
                        </h1>
                        <Show when={!show_nav_only() && current_section().help_url}>
                            {(url) => <HelpLink url={url()} />}
                        </Show>
                        <IconButton
                            class="settings-close-button"
                            label={$t({defaultMessage: "Close"})}
                            icon={CloseIcon}
                            size="large"
                            onClick={() => {
                                props.on_close();
                            }}
                        />
                    </div>
                    <div
                        ref={(element) => {
                            content = element;
                        }}
                        class="settings-content"
                        tabindex="-1"
                    >
                        <Show when={props.route.tab === "organization"}>
                            <DemoOrganizationWarning />
                        </Show>
                        <KeptChangesContext value={kept_changes}>
                            <SectionPageContext value={section_page}>
                                <Show when={section_view()} keyed fallback={<SectionPlaceholder />}>
                                    {(view) => view()}
                                </Show>
                            </SectionPageContext>
                        </KeptChangesContext>
                    </div>
                </div>
            </div>
        </div>
    );
}
