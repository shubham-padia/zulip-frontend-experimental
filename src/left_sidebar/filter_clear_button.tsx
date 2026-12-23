// The button at the end of a sidebar filter that clears it, as the
// close icon of zulip/zulip's web/templates/components/input_wrapper.hbs.

import type {JSX} from "@solidjs/web";

import {IconButton} from "../controls/icon_button.tsx";
import {$t} from "../i18n.ts";
import {CloseIcon} from "../icons.tsx";

export function FilterClearButton(props: {on_clear: () => void}): JSX.Element {
    return (
        <IconButton
            class="left-sidebar-filter-clear"
            label={$t({defaultMessage: "Clear filter"})}
            icon={CloseIcon}
            size="small"
            onClick={() => {
                props.on_clear();
            }}
        />
    );
}
