// The button at the end of a sidebar filter that clears it, as the
// close icon of zulip/zulip's web/templates/components/input_wrapper.hbs.

import type {JSX} from "@solidjs/web";

import {$t} from "../i18n.ts";
import {CloseIcon} from "../icons.tsx";

export function FilterClearButton(props: {on_clear: () => void}): JSX.Element {
    return (
        <button
            type="button"
            class="left-sidebar-filter-clear"
            aria-label={$t({defaultMessage: "Clear filter"})}
            onClick={() => {
                props.on_clear();
            }}
        >
            <CloseIcon class="left-sidebar-filter-clear-icon" />
        </button>
    );
}
