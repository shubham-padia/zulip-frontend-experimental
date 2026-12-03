// The views section's "More views" row, after the pinned views,
// which opens the unpinned ones.

import "./more_views.css";

import type {JSX} from "@solidjs/web";

import {$t} from "../i18n.ts";
import {MoreVerticalIcon} from "../icons.tsx";
import {is_popover_open_from, toggle_popover} from "../popovers/popover_state.ts";

export function MoreViewsRow(): JSX.Element {
    const label = (): string => $t({defaultMessage: "More views"});
    let button: HTMLButtonElement | undefined;
    return (
        <li class="left-sidebar-item view-item more-views-item-row">
            <button
                ref={(element) => {
                    button = element;
                }}
                type="button"
                class="left-sidebar-row view-row more-views-row"
                aria-label={label()}
                aria-haspopup="menu"
                aria-expanded={is_popover_open_from(button) ? "true" : "false"}
                onClick={(event) => {
                    toggle_popover({
                        kind: "more_views",
                        anchor: event.currentTarget,
                        placement: "right-start",
                    });
                }}
            >
                <MoreVerticalIcon class="view-icon" />
                <span class="row-name">{label()}</span>
            </button>
        </li>
    );
}
