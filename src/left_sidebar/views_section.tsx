// The left sidebar's views, such as Inbox and Drafts, as zulip/zulip's
// left_sidebar.hbs and left_sidebar_navigation_area.ts (Apache-2.0).

import type {JSX} from "@solidjs/web";
import {For, Show, createMemo, createSignal, flush} from "solid-js";
import * as z from "zod/mini";

import {compose_drafts} from "../compose/compose_drafts.ts";
import {$t} from "../i18n.ts";
import {ChevronDownIcon, CollapseIcon} from "../icons.tsx";
import {SidebarPopoverButton} from "../popovers/sidebar_popover_buttons.tsx";
import {has_view_menu} from "../popovers/view_popover_data.ts";
import {use_app} from "../state/app_context.ts";
import {load_saved, save} from "../storage/local_storage.ts";
import {fold_label} from "../tooltips/fold_tooltip.tsx";
import {EXTRA_LONG_HOVER_DELAY_MS, create_tooltip} from "../tooltips/tooltip.tsx";

import "../controls/icon_button.css";
import "./left_sidebar.css";
import {CondensedViews, MoreViewsRow} from "./more_views.tsx";
import type {BuiltInView, SidebarView} from "./navigation_views.ts";
import {foldable_views, home_view} from "./navigation_views.ts";
import {UnreadCount} from "./sidebar_row_parts.tsx";
import {SidebarSection} from "./sidebar_section.tsx";
import {ViewTooltipContent} from "./view_tooltip.tsx";
import "./views_section.css";

// Whether the user has "More views" open, across reloads.
export const SHOWS_MORE_VIEWS_KEY = "zulip_new_frontend.shows_more_views";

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

// The row that shows and hides the less used views. Without a heading
// above the open section, it also has the button to collapse it.
function FoldRow(props: {
    shows_more: boolean;
    on_toggle: (by_keyboard: boolean) => void;
    on_collapse: () => void;
}): JSX.Element {
    return (
        <li class="left-sidebar-item views-fold-item">
            <button
                type="button"
                class="left-sidebar-row views-fold-toggle"
                aria-expanded={props.shows_more ? "true" : "false"}
                onClick={(event) => {
                    // A click that no pointer made counts no clicks.
                    props.on_toggle(event.detail === 0);
                }}
            >
                <ChevronDownIcon class="view-icon views-fold-icon" />
                <span class="row-name">
                    {props.shows_more
                        ? $t({defaultMessage: "Fewer views"})
                        : $t({defaultMessage: "More views"})}
                </span>
            </button>
            <button
                type="button"
                class="icon-button icon-button-small views-collapse-button"
                aria-label={fold_label("views", false)}
                data-tooltip={fold_label("views", false)}
                onClick={() => {
                    props.on_collapse();
                }}
            >
                <CollapseIcon class="icon-button-icon" />
            </button>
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
    // A search shows every view it finds.
    is_searching: boolean;
    current_view: BuiltInView | undefined;
    // Whether the current view's row or icon shows that it is.
    marks_current_view: boolean;
    collapsed: boolean;
    on_toggle: () => void;
}): JSX.Element {
    const {state} = use_app();
    const [shows_more, set_shows_more] = createSignal(
        load_saved(SHOWS_MORE_VIEWS_KEY, z.boolean()) ?? false,
    );
    const foldable = createMemo(() =>
        props.is_searching ? [] : foldable_views(props.views).map((view) => view.id),
    );
    const marked_view = (): BuiltInView | undefined =>
        props.marks_current_view ? props.current_view : undefined;
    const is_folded = (): boolean => foldable().length > 0 && !shows_more();
    // The current view shows even so.
    const shown_views = createMemo((): SidebarView[] =>
        is_folded()
            ? props.views.filter(
                  (view) => !foldable().includes(view.id) || view.id === props.current_view,
              )
            : props.views,
    );
    let list: HTMLUListElement | undefined;
    function toggle_shows_more(by_keyboard: boolean): void {
        const hidden_id = is_folded()
            ? foldable().find((id) => id !== props.current_view)
            : undefined;
        save(SHOWS_MORE_VIEWS_KEY, !shows_more());
        set_shows_more((shows) => !shows);
        if (by_keyboard && hidden_id !== undefined) {
            flush();
            // The views show above the button, where Tab would not
            // reach them.
            list?.querySelector<HTMLElement>(
                `:scope > [data-view="${CSS.escape(hidden_id)}"] .view-row`,
            )?.focus();
        }
    }
    function collapse(): void {
        const section = list?.closest(".left-sidebar-section");
        props.on_toggle();
        flush();
        // The button is gone; the heading undoes it.
        section?.querySelector<HTMLElement>(".left-sidebar-section-toggle")?.focus();
    }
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
                        current_view={marked_view()}
                        in_home_view={props.current_view === home_view(state)}
                    />
                </Show>
            }
            pinned_rows={
                <Show when={props.views.find((view) => view.id === marked_view())}>
                    {(view) => (
                        <ul class="left-sidebar-list">
                            <ViewRow view={view()} is_current={view().id === marked_view()} />
                        </ul>
                    )}
                </Show>
            }
        >
            <ul
                ref={(element) => {
                    list = element;
                }}
                class="left-sidebar-list"
            >
                <For each={shown_views()} keyed={(view) => view.id}>
                    {(view) => <ViewRow view={view()} is_current={view().id === marked_view()} />}
                </For>
                <Show when={props.has_more_views && !is_folded()}>
                    <MoreViewsRow />
                </Show>
                <Show when={foldable().length > 0}>
                    <FoldRow
                        shows_more={shows_more()}
                        on_toggle={toggle_shows_more}
                        on_collapse={collapse}
                    />
                </Show>
            </ul>
        </SidebarSection>
    );
}
