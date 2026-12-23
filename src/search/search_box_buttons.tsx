// The buttons that open the search bar on a narrow screen, and that
// leave the search.

import type {JSX} from "@solidjs/web";

import {IconButton} from "../controls/icon_button.tsx";
import {$t} from "../i18n.ts";
import {CloseIcon, SearchIcon} from "../icons.tsx";

export function OpenSearchButton(props: {on_click: () => void}): JSX.Element {
    return (
        <button
            type="button"
            class="navbar-icon-button search-box-open-button"
            aria-label={$t({defaultMessage: "Search"})}
            data-tooltip={$t({defaultMessage: "Search"})}
            data-tooltip-hotkey="/"
            onClick={() => {
                props.on_click();
            }}
        >
            <SearchIcon class="app-icon" />
        </button>
    );
}

export function ExitSearchButton(props: {on_click: () => void}): JSX.Element {
    return (
        <IconButton
            class="search-box-clear"
            label={$t({defaultMessage: "Exit search"})}
            tooltip={$t({defaultMessage: "Close"})}
            data-tooltip-slow=""
            icon={CloseIcon}
            size="bar"
            onMouseDown={(event) => {
                event.preventDefault();
            }}
            onClick={() => {
                props.on_click();
            }}
        />
    );
}
