// The views that the left sidebar's views section does not show, as
// zulip/zulip's left_sidebar_views_popover.hbs and
// left_sidebar_view_popover_item.hbs (Apache-2.0), in the Frosted
// look. From the collapsed section's ellipsis, it holds the views
// that are not among the section's icons and, outside the home view,
// the home view's options, as in the web app. From the "Other views"
// row, it holds the unpinned views, each with a button to pin it.

import "./more_views_popover.css";

import type {JSX} from "@solidjs/web";
import {For, Show, createMemo} from "solid-js";

import {compose_drafts} from "../compose/compose_drafts.ts";
import {report_failure} from "../hotkeys/report_failure.ts";
import {$t} from "../i18n.ts";
import {EyeIcon, EyeOffIcon, MarkAsReadIcon, PinIcon} from "../icons.tsx";
import type {SidebarView} from "../left_sidebar/navigation_views.ts";
import {
    get_sidebar_views,
    popover_condensed_views,
    view_fragment,
} from "../left_sidebar/navigation_views.ts";
import {UnreadCount} from "../left_sidebar/sidebar_row_parts.tsx";
import {use_app} from "../state/app_context.ts";
import {make_narrow_url_context} from "../state/narrow_url_context.ts";
import {get_unread_counts} from "../state/unread_counts.ts";

import type {PopoverAnchor, PopoverCloseReason} from "./popover.tsx";
import {Popover, PopoverMenuItem, PopoverMenuSeparator} from "./popover.tsx";
import type {PopoverPlacement} from "./popover_position.ts";
import {open_view_confirm} from "./view_confirm_dialog.tsx";

export function MoreViewsPopover(props: {
    condensed: boolean;
    in_home_view: boolean;
    anchor: PopoverAnchor;
    placement: PopoverPlacement;
    on_close: (reason: PopoverCloseReason) => void;
}): JSX.Element {
    const {state, actions} = use_app();
    const drafts = compose_drafts(state);
    const url_context = make_narrow_url_context(state);
    const all_views = createMemo((): SidebarView[] =>
        get_sidebar_views(state, {
            counts: get_unread_counts(state),
            draft_count: drafts.count(),
            url_context,
        }),
    );
    const views = createMemo((): SidebarView[] =>
        props.condensed
            ? popover_condensed_views(all_views())
            : all_views().filter((view) => !view.is_pinned),
    );
    // As the web app, the home view's options show outside the home
    // view, whose own row has them.
    const show_home_view_options = (): boolean => props.condensed && !props.in_home_view;
    const anchor_element = (): HTMLElement | undefined =>
        props.anchor instanceof HTMLElement ? props.anchor : undefined;

    return (
        <Show when={views().length > 0 || show_home_view_options()}>
            <Popover
                anchor={props.anchor}
                placement={props.placement}
                label={
                    props.condensed
                        ? $t({defaultMessage: "Other views"})
                        : $t({defaultMessage: "Other views"})
                }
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
                                        void report_failure(
                                            state,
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
                <Show when={show_home_view_options()}>
                    <Show when={views().length > 0}>
                        <PopoverMenuSeparator />
                    </Show>
                    <Show when={Object.keys(state.unread_message_ids).length > 0}>
                        <PopoverMenuItem
                            icon={<MarkAsReadIcon class="popover-menu-item-icon" />}
                            label={$t({defaultMessage: "Mark messages as read"})}
                            on_click={() => {
                                open_view_confirm("mark_all_as_read", anchor_element());
                            }}
                        />
                    </Show>
                    <PopoverMenuItem
                        icon={
                            state.user_settings.web_left_sidebar_unreads_count_summary ? (
                                <EyeOffIcon class="popover-menu-item-icon" />
                            ) : (
                                <EyeIcon class="popover-menu-item-icon" />
                            )
                        }
                        label={
                            state.user_settings.web_left_sidebar_unreads_count_summary
                                ? $t({defaultMessage: "Hide unread counter"})
                                : $t({defaultMessage: "Show unread counter"})
                        }
                        on_click={() => {
                            void report_failure(
                                state,
                                actions.update_view_settings({
                                    web_left_sidebar_unreads_count_summary:
                                        !state.user_settings.web_left_sidebar_unreads_count_summary,
                                }),
                            );
                        }}
                    />
                </Show>
            </Popover>
        </Show>
    );
}
