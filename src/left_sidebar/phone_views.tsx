// The views that have no tab on a phone, as a row of links above the
// channels that scrolls sideways.

import "./phone_views.css";

import type {JSX} from "@solidjs/web";
import {For, Show} from "solid-js";

import {compose_drafts} from "../compose/compose_drafts.ts";
import {$t} from "../i18n.ts";
import {SidebarPopoverButton} from "../popovers/sidebar_popover_buttons.tsx";
import {has_view_menu} from "../popovers/view_popover_data.ts";
import {use_app} from "../state/app_context.ts";

import type {SidebarView} from "./navigation_views.ts";

export function PhoneViews(props: {views: SidebarView[]}): JSX.Element {
    const {state} = use_app();
    const drafts = compose_drafts(state);
    return (
        <ul class="phone-views" aria-label={$t({defaultMessage: "Views"})}>
            <For each={props.views} keyed={(view) => view.id}>
                {(view) => (
                    <li class="phone-view-item" data-view={view().id}>
                        <a class="phone-view" draggable="false" href={view().href}>
                            {view().icon({class: "phone-view-icon"})}
                            {view().label}
                            <Show when={view().count > 0}>
                                <span
                                    class={[
                                        "phone-view-count",
                                        {"phone-view-count-unread": !view().quiet},
                                    ]}
                                >
                                    {view().count}
                                </span>
                            </Show>
                        </a>
                        <Show
                            when={
                                !state.is_spectator &&
                                has_view_menu(state, view().id, drafts.count())
                            }
                        >
                            <SidebarPopoverButton target={{kind: "view", view: view().id}} />
                        </Show>
                    </li>
                )}
            </For>
        </ul>
    );
}
