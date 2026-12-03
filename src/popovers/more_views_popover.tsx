// The views that the left sidebar's views section does not show,
// from its "More views" row: the unpinned views, each with a button
// to pin it. Its items are those of zulip/zulip's
// left_sidebar_view_popover_item.hbs (Apache-2.0), in the Frosted
// look.

import "./more_views_popover.css";

import type {JSX} from "@solidjs/web";
import {For, Show, createMemo} from "solid-js";

import {compose_drafts} from "../compose/compose_drafts.ts";
import {$t} from "../i18n.ts";
import {PinIcon} from "../icons.tsx";
import type {SidebarView} from "../left_sidebar/navigation_views.ts";
import {get_sidebar_views, view_fragment} from "../left_sidebar/navigation_views.ts";
import {UnreadCount} from "../left_sidebar/sidebar_row_parts.tsx";
import {use_app} from "../state/app_context.ts";
import {make_narrow_url_context} from "../state/narrow_url_context.ts";
import {get_unread_counts} from "../state/unread_counts.ts";

import {ignore_failure} from "./channel_popover.tsx";
import type {PopoverAnchor, PopoverCloseReason} from "./popover.tsx";
import {Popover, PopoverMenuItem} from "./popover.tsx";
import type {PopoverPlacement} from "./popover_position.ts";

export function MoreViewsPopover(props: {
    anchor: PopoverAnchor;
    placement: PopoverPlacement;
    on_close: (reason: PopoverCloseReason) => void;
}): JSX.Element {
    const {state, actions} = use_app();
    const drafts = compose_drafts(state);
    const url_context = make_narrow_url_context(state);
    const views = createMemo((): SidebarView[] =>
        get_sidebar_views(state, {
            counts: get_unread_counts(state),
            draft_count: drafts.count(),
            url_context,
        }).filter((view) => !view.is_pinned),
    );

    return (
        <Show when={views().length > 0}>
            <Popover
                anchor={props.anchor}
                placement={props.placement}
                label={$t({defaultMessage: "More views"})}
                role="menu"
                class="more-views-popover"
                on_close={props.on_close}
            >
                <For each={views()} keyed={(view) => view.id}>
                    {(view) => (
                        <div class="more-views-item" role="none" data-view={view().id}>
                            <PopoverMenuItem
                                class="more-views-link"
                                href={view().href}
                                icon={view().icon({class: "popover-menu-item-icon"})}
                                label={
                                    <>
                                        <span class="more-views-label">{view().label}</span>
                                        <UnreadCount count={view().count} quiet={view().quiet} />
                                    </>
                                }
                            />
                            <Show when={!view().is_pinned}>
                                <button
                                    type="button"
                                    class="popover-menu-item more-views-pin-button"
                                    role="menuitem"
                                    data-keep-open=""
                                    aria-label={$t(
                                        {defaultMessage: "Pin {view_name} to views"},
                                        {view_name: view().label},
                                    )}
                                    onClick={() => {
                                        void ignore_failure(
                                            actions.set_navigation_view_pinned(
                                                view_fragment(view().id),
                                                true,
                                            ),
                                        );
                                    }}
                                >
                                    <PinIcon class="popover-menu-item-icon" />
                                </button>
                            </Show>
                        </div>
                    )}
                </For>
            </Popover>
        </Show>
    );
}
