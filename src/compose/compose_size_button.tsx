// The compose box's size button, as the composebox-buttons of
// zulip/zulip's compose.hbs (Apache-2.0): one button at a time
// expands, maximizes or collapses the box.

import "./compose_size.css";

import type {JSX} from "@solidjs/web";

import {$t} from "../i18n.ts";
import {CollapseDiagonalIcon, ExpandDiagonalIcon, MaximizeDiagonalIcon} from "../icons.tsx";

import type {ComposeSizeButtonKind, ComposeSizing} from "./compose_size.ts";
import {compose_size_after} from "./compose_size.ts";

const size_buttons: Record<
    ComposeSizeButtonKind,
    {label: () => string; icon: (props: {class: string}) => JSX.Element}
> = {
    expand: {
        label: () => $t({defaultMessage: "Expand compose box"}),
        icon: ExpandDiagonalIcon,
    },
    maximize: {
        label: () => $t({defaultMessage: "Maximize compose box"}),
        icon: MaximizeDiagonalIcon,
    },
    collapse: {
        label: () => $t({defaultMessage: "Collapse compose box"}),
        icon: CollapseDiagonalIcon,
    },
};

export function ComposeSizeButton(props: {
    sizing: ComposeSizing;
    // Focuses the message, as Zulip does when the box grows.
    focus_message: () => void;
}): JSX.Element {
    const button = (): (typeof size_buttons)[ComposeSizeButtonKind] =>
        size_buttons[props.sizing.button()];
    return (
        <button
            type="button"
            class={[
                "compose-toolbar-button",
                "compose-size-button",
                `compose-${props.sizing.button()}-button`,
            ]}
            aria-label={button().label()}
            data-tooltip={button().label()}
            onClick={() => {
                const size = compose_size_after(props.sizing.button());
                props.sizing.set_size(size);
                if (size !== "original") {
                    props.focus_message();
                }
            }}
        >
            {button().icon({class: "compose-toolbar-icon"})}
        </button>
    );
}
