// The buttons that open the search bar on a narrow screen, and that
// leave the search.

import type {JSX} from "@solidjs/web";

import {$t} from "../i18n.ts";
import {CloseIcon, SearchIcon} from "../icons.tsx";
import {LONG_HOVER_DELAY_MS, TooltipHotkeys, create_tooltip} from "../tooltips/tooltip.tsx";

export function OpenSearchButton(props: {on_click: () => void}): JSX.Element {
    // As the web app's, it names its key.
    const open_tooltip = create_tooltip({placement: "bottom"});
    return (
        <button
            {...open_tooltip.anchor_props}
            type="button"
            class="navbar-icon-button search-box-open-button"
            aria-label={$t({defaultMessage: "Search"})}
            onClick={() => {
                props.on_click();
            }}
        >
            <SearchIcon class="app-icon" />
            <open_tooltip.Tooltip>
                {() => (
                    <>
                        {$t({defaultMessage: "Search"})}
                        <TooltipHotkeys keys={["/"]} />
                    </>
                )}
            </open_tooltip.Tooltip>
        </button>
    );
}

export function ExitSearchButton(props: {on_click: () => void}): JSX.Element {
    // Delayed, as the web app's.
    const clear_tooltip = create_tooltip({placement: "bottom", delay_ms: LONG_HOVER_DELAY_MS});
    return (
        <button
            {...clear_tooltip.anchor_props}
            type="button"
            class="search-box-clear"
            aria-label={$t({defaultMessage: "Exit search"})}
            onMouseDown={(event) => {
                event.preventDefault();
            }}
            onClick={() => {
                props.on_click();
            }}
        >
            <CloseIcon class="search-box-clear-icon" />
            <clear_tooltip.Tooltip>{() => $t({defaultMessage: "Close"})}</clear_tooltip.Tooltip>
        </button>
    );
}
