// A section of the right sidebar's user list, as zulip/zulip's
// section_header.hbs (Apache-2.0), in the Frosted look.

import "../layout/sidebar_heading.css";

import type {JSX} from "@solidjs/web";
import {For, Show, createUniqueId} from "solid-js";

import {$t, intl} from "../i18n.ts";
import {ChevronDownIcon} from "../icons.tsx";
import {fold_label} from "../tooltips/fold_tooltip.tsx";
import {EXTRA_LONG_HOVER_DELAY_MS, create_tooltip} from "../tooltips/tooltip.tsx";

import {BuddyRow} from "./buddy_row.tsx";

// As the web app's get_formatted_user_count.
function format_user_count(count: number): string {
    if (count < 1000) {
        return String(count);
    }
    return new Intl.NumberFormat(intl.locale, {notation: "compact"}).format(count);
}

export function BuddySection(props: {
    // Undefined for the one section of a view without sections.
    header:
        | {
              title: string;
              count: number;
              // The exact count, and of whom, such as "3 participants".
              tooltip: string;
              collapsed: boolean;
              on_toggle: () => void;
          }
        | undefined;
    user_ids: number[];
    empty_message: string | undefined;
    // Leads to all of the section's users, if the list leaves out
    // some who have been away for long.
    view_all?: {label: string; href: string} | undefined;
    dm_user_ids: readonly number[];
    highlighted_user_id: number | undefined;
    is_unsubscribed_participant?: (user_id: number) => boolean;
    on_open: () => void;
}): JSX.Element {
    const list_id = createUniqueId();
    const tooltip = create_tooltip({placement: "left"});
    const fold_tooltip = create_tooltip({delay_ms: EXTRA_LONG_HOVER_DELAY_MS});
    return (
        <section class="buddy-list-section">
            <Show when={props.header}>
                {(header) => (
                    <h2 class="buddy-list-section-header">
                        <button
                            type="button"
                            class="sidebar-heading-toggle buddy-list-section-toggle"
                            {...tooltip.anchor_props}
                            aria-describedby={tooltip.described_by()}
                            aria-expanded={header().collapsed ? "false" : "true"}
                            aria-controls={list_id}
                            onClick={() => {
                                header().on_toggle();
                            }}
                        >
                            <span
                                class="buddy-list-section-chevron-anchor"
                                onPointerEnter={(event) => {
                                    tooltip.hide();
                                    fold_tooltip.anchor_props.onPointerEnter(event);
                                }}
                                onPointerLeave={(event) => {
                                    fold_tooltip.hide();
                                    const toggle = event.currentTarget.closest("button");
                                    if (toggle !== null && event.pointerType !== "touch") {
                                        tooltip.show(toggle);
                                    }
                                }}
                                onPointerDown={fold_tooltip.hide}
                            >
                                <ChevronDownIcon class="sidebar-heading-chevron buddy-list-section-chevron" />
                            </span>
                            <span class="buddy-list-section-title">
                                {$t(
                                    {defaultMessage: "{section} ({count})"},
                                    {
                                        section: header().title,
                                        count: format_user_count(header().count),
                                    },
                                )}
                            </span>
                        </button>
                        <tooltip.Tooltip>{() => header().tooltip}</tooltip.Tooltip>
                        <fold_tooltip.Tooltip>
                            {() => fold_label("section", header().collapsed)}
                        </fold_tooltip.Tooltip>
                    </h2>
                )}
            </Show>
            <Show when={props.header?.collapsed !== true}>
                <ul id={list_id} class="buddy-list-users">
                    <For each={props.user_ids}>
                        {(user_id) => (
                            <BuddyRow
                                user_id={user_id}
                                dm_user_ids={props.dm_user_ids}
                                is_highlighted={user_id === props.highlighted_user_id}
                                is_unsubscribed_participant={
                                    props.is_unsubscribed_participant?.(user_id) ?? false
                                }
                                on_open={props.on_open}
                            />
                        )}
                    </For>
                </ul>
                <Show when={props.user_ids.length === 0 ? props.empty_message : undefined}>
                    {(message) => <p class="buddy-list-empty">{message()}</p>}
                </Show>
                <Show when={props.view_all}>
                    {(view_all) => (
                        <a class="buddy-list-view-all-link" href={view_all().href}>
                            {view_all().label}
                        </a>
                    )}
                </Show>
            </Show>
        </section>
    );
}
