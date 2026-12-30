// A button of the lightbox, with only an icon.

import type {JSX} from "@solidjs/web";

import type {IconComponent} from "../icons.tsx";

export function LightboxButton(props: {
    class: string;
    label: string;
    hotkey?: string;
    icon: IconComponent;
    disabled?: boolean;
    // Why the button does nothing, in place of its name in the tooltip.
    disabled_reason?: string | undefined;
    autofocus?: boolean;
    // For a button that opens a menu.
    menu_open?: boolean;
    ref?: (element: HTMLButtonElement) => void;
    on_click: () => void;
}): JSX.Element {
    return (
        <button
            ref={(element) => {
                props.ref?.(element);
            }}
            type="button"
            class={props.class}
            aria-label={props.label}
            aria-haspopup={props.menu_open === undefined ? undefined : "menu"}
            aria-expanded={props.menu_open === undefined ? undefined : `${props.menu_open}`}
            data-tooltip={props.disabled_reason ?? props.label}
            data-tooltip-hotkey={props.hotkey}
            disabled={props.disabled}
            // Not the disabled attribute, with which some browsers show
            // no tooltip.
            aria-disabled={props.disabled_reason === undefined ? undefined : "true"}
            autofocus={props.autofocus}
            onClick={() => {
                if (props.disabled_reason === undefined) {
                    props.on_click();
                }
            }}
        >
            {props.icon({class: "lightbox-button-icon"})}
        </button>
    );
}
