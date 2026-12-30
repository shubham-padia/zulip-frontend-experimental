// A button of the lightbox, with only an icon.

import type {JSX} from "@solidjs/web";

import type {IconComponent} from "../icons.tsx";

export function LightboxButton(props: {
    class: string;
    label: string;
    hotkey?: string;
    icon: IconComponent;
    disabled?: boolean;
    autofocus?: boolean;
    on_click: () => void;
}): JSX.Element {
    return (
        <button
            type="button"
            class={props.class}
            aria-label={props.label}
            data-tooltip={props.label}
            data-tooltip-hotkey={props.hotkey}
            disabled={props.disabled}
            autofocus={props.autofocus}
            onClick={() => {
                props.on_click();
            }}
        >
            {props.icon({class: "lightbox-button-icon"})}
        </button>
    );
}
