// The left sidebar's views, such as Inbox and Drafts, as zulip/zulip's
// left_sidebar.hbs and left_sidebar_navigation_area.ts (Apache-2.0).

import type {JSX} from "@solidjs/web";
import {For, Show} from "solid-js";

import {compose_drafts} from "../compose/compose_drafts.ts";
import {$t} from "../i18n.ts";
import {SidebarPopoverButton} from "../popovers/sidebar_popover_buttons.tsx";
import {has_view_menu} from "../popovers/view_popover_data.ts";
import {use_app} from "../state/app_context.ts";
import {EXTRA_LONG_HOVER_DELAY_MS, create_tooltip} from "../tooltips/tooltip.tsx";

import "./left_sidebar.css";
import {CondensedViews, MoreViewsRow} from "./more_views.tsx";
import type {BuiltInView, SidebarView} from "./navigation_views.ts";
import {home_view} from "./navigation_views.ts";
import {UnreadCount} from "./sidebar_row_parts.tsx";
import {SidebarSection} from "./sidebar_section.tsx";
import {ViewTooltipContent} from "./view_tooltip.tsx";

function ViewRow(props: {view: SidebarView; is_current: boolean}): JSX.Element {
    const {state} = use_app();
    const drafts = compose_drafts(state);
    const tooltip = create_tooltip({
        placement: "right",
        delay_ms: EXTRA_LONG_HOVER_DELAY_MS,
    });
    return (
        <li
            class={["left-sidebar-item", "view-item", {"is-active": props.is_current}]}
            data-view={props.view.id}
        >
            <a
                class="left-sidebar-row view-row"
                href={props.view.href}
                aria-current={props.is_current ? "page" : undefined}
                aria-describedby={tooltip.described_by()}
                {...tooltip.anchor_props}
            >
                {props.view.icon({class: "view-icon"})}
                <span class="row-name">{props.view.label}</span>
                <UnreadCount count={props.view.count} quiet={props.view.quiet} />
            </a>
            <tooltip.Tooltip>{() => <ViewTooltipContent view={props.view} />}</tooltip.Tooltip>
            <Show when={!state.is_spectator && has_view_menu(state, props.view.id, drafts.count())}>
                <SidebarPopoverButton target={{kind: "view", view: props.view.id}} />
            </Show>
        </li>
    );
}

export function ViewsSection(props: {
    // The rows: the pinned views and the current one, or those that the
    // filter matches.
    views: SidebarView[];
    // The icons beside the heading while the section is collapsed.
    condensed_views: SidebarView[];
    // Whether there are views that are not pinned.
    has_more_views: boolean;
    current_view: BuiltInView | undefined;
    collapsed: boolean;
    on_toggle: () => void;
}): JSX.Element {
    const {state} = use_app();
    return (
        <SidebarSection
            title={$t({defaultMessage: "Views"})}
            kind="views"
            class="views-section"
            collapsed={props.collapsed}
            on_toggle={() => {
                props.on_toggle();
            }}
            action={
                <Show when={props.collapsed}>
                    <CondensedViews
                        views={props.condensed_views}
                        current_view={props.current_view}
                        in_home_view={props.current_view === home_view(state)}
                    />
                </Show>
            }
            pinned_rows={
                <Show when={props.views.find((view) => view.id === props.current_view)}>
                    {(view) => (
                        <ul class="left-sidebar-list">
                            <ViewRow view={view()} is_current={view().id === props.current_view} />
                        </ul>
                    )}
                </Show>
            }
        >
            <ul class="left-sidebar-list">
                <For each={props.views} keyed={(view) => view.id}>
                    {(view) => (
                        <ViewRow view={view()} is_current={view().id === props.current_view} />
                    )}
                </For>
                <Show when={props.has_more_views}>
                    <MoreViewsRow />
                </Show>
            </ul>
        </SidebarSection>
    );
}
