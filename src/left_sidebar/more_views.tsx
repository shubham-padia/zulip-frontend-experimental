// The views section's controls for the views it does not list: with
// the section collapsed, the icons of the main views beside its
// title, then an ellipsis that opens the others, as zulip/zulip's
// left_sidebar.hbs and left_sidebar_primary_condensed_view_item.hbs
// (Apache-2.0); and with the section open, a "Other views" row after
// the pinned views, which opens the unpinned ones.

import "../controls/icon_button.css";
import "./more_views.css";

import type {JSX} from "@solidjs/web";
import {For} from "solid-js";

import {$t} from "../i18n.ts";
import {MoreVerticalIcon} from "../icons.tsx";
import {is_popover_open_from, toggle_popover} from "../popovers/popover_state.ts";
import {create_tooltip} from "../tooltips/tooltip.tsx";

import type {BuiltInView, SidebarView} from "./navigation_views.ts";
import {UnreadCount} from "./sidebar_row_parts.tsx";
import {ViewTooltipContent} from "./view_tooltip.tsx";

function MoreViewsButton(props: {
    condensed: boolean;
    in_home_view: boolean;
    class: string;
    label: string;
    children: JSX.Element;
}): JSX.Element {
    let button: HTMLButtonElement | undefined;
    return (
        <button
            ref={(element) => {
                button = element;
            }}
            type="button"
            class={props.class}
            aria-label={props.label}
            aria-haspopup="menu"
            aria-expanded={is_popover_open_from(button) ? "true" : "false"}
            onClick={(event) => {
                toggle_popover({
                    kind: "more_views",
                    condensed: props.condensed,
                    in_home_view: props.in_home_view,
                    anchor: event.currentTarget,
                    placement: "right-start",
                });
            }}
        >
            {props.children}
        </button>
    );
}

function CondensedView(props: {
    view: SidebarView;
    current_view: BuiltInView | undefined;
}): JSX.Element {
    const tooltip = create_tooltip({placement: "bottom"});
    return (
        <li class="condensed-view-item" data-view={props.view.id}>
            <a
                class="condensed-view"
                href={props.view.href}
                aria-label={props.view.label}
                aria-describedby={tooltip.described_by()}
                aria-current={props.current_view === props.view.id ? "page" : undefined}
                {...tooltip.anchor_props}
            >
                {props.view.icon({class: "condensed-view-icon"})}
                <UnreadCount count={props.view.count} quiet={props.view.quiet} />
            </a>
            <tooltip.Tooltip>{() => <ViewTooltipContent view={props.view} />}</tooltip.Tooltip>
        </li>
    );
}

export function CondensedViews(props: {
    views: SidebarView[];
    current_view: BuiltInView | undefined;
    in_home_view: boolean;
}): JSX.Element {
    return (
        <span class="condensed-views">
            <ul class="condensed-views-list">
                <For each={props.views} keyed={(view) => view.id}>
                    {(view) => <CondensedView view={view()} current_view={props.current_view} />}
                </For>
            </ul>
            <MoreViewsButton
                condensed
                in_home_view={props.in_home_view}
                class="icon-button icon-button-small condensed-views-menu-button"
                // As the web app's label.
                label={$t({defaultMessage: "Other views"})}
            >
                <MoreVerticalIcon class="icon-button-icon" />
            </MoreViewsButton>
        </span>
    );
}

export function MoreViewsRow(): JSX.Element {
    const label = (): string => $t({defaultMessage: "Other views"});
    return (
        <li class="left-sidebar-item view-item more-views-item-row">
            <MoreViewsButton
                condensed={false}
                in_home_view={false}
                class="left-sidebar-row view-row more-views-row"
                label={label()}
            >
                <MoreVerticalIcon class="view-icon" />
                <span class="row-name">{label()}</span>
            </MoreViewsButton>
        </li>
    );
}
