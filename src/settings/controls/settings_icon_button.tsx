// The icon buttons of the settings, such as a table row's delete
// button, as zulip/zulip's icon_button.hbs (Apache-2.0).

import type {JSX} from "@solidjs/web";
import {createUniqueId} from "solid-js";

export function SettingsIconButton(props: {
    // For screen readers, and the tooltip.
    label: string;
    // The id of what the button is for, which screen readers say after
    // the label.
    subject_id?: string;
    icon: (props: {class: string}) => JSX.Element;
    // A tooltip other than the label, such as why it is disabled.
    tooltip?: string | undefined;
    intent?: "neutral" | "danger" | "success";
    disabled?: boolean;
    class?: string;
    // -1 where Tab has another use.
    tabindex?: number;
    on_click: () => void;
}): JSX.Element {
    const id = createUniqueId();
    return (
        // Browsers send no hover events to a disabled button, so the
        // tooltip is on an element around it.
        <span class="settings-icon-button-wrapper" data-tooltip={props.tooltip ?? props.label}>
            <button
                id={id}
                type="button"
                class={[
                    "settings-icon-button",
                    {
                        "settings-icon-button-danger": props.intent === "danger",
                        "settings-icon-button-success": props.intent === "success",
                    },
                    props.class,
                ]}
                aria-label={props.label}
                aria-labelledby={
                    props.subject_id === undefined ? undefined : `${id} ${props.subject_id}`
                }
                disabled={props.disabled}
                tabindex={props.tabindex}
                onClick={() => {
                    props.on_click();
                }}
            >
                {props.icon({class: "settings-icon-button-icon"})}
            </button>
        </span>
    );
}
