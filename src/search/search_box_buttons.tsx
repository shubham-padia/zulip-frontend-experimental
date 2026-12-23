// The buttons that open the search bar on a narrow screen, and that
// leave the search.

import type {JSX} from "@solidjs/web";

import {IconButton} from "../controls/icon_button.tsx";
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
        <IconButton
            {...clear_tooltip.anchor_props}
            class="search-box-clear"
            label={$t({defaultMessage: "Exit search"})}
            tooltip={false}
            icon={CloseIcon}
            size="bar"
            onMouseDown={(event) => {
                event.preventDefault();
            }}
            onClick={() => {
                props.on_click();
            }}
        >
            <clear_tooltip.Tooltip>{() => $t({defaultMessage: "Close"})}</clear_tooltip.Tooltip>
        </IconButton>
    );
}
