// The icon buttons of the settings, such as a table row's delete
// button, as zulip/zulip's icon_button.hbs (Apache-2.0).

import type {JSX} from "@solidjs/web";
import {createUniqueId} from "solid-js";

import {IconButton} from "../../controls/icon_button.tsx";
import type {IconComponent} from "../../icons.tsx";

export function SettingsIconButton(props: {
    // For screen readers, and the tooltip.
    label: string;
    // The id of what the button is for, which screen readers say after
    // the label.
    subject_id?: string;
    icon: IconComponent;
    // A tooltip other than the label, such as why it is disabled.
    tooltip?: string | undefined;
    intent?: "neutral" | "danger" | "success";
    disabled?: boolean;
    // While what it does is on its way: it takes no clicks, but keeps
    // the focus, which a disabled button loses.
    busy?: boolean;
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
            <IconButton
                id={id}
                class={[
                    "settings-icon-button",
                    {"settings-icon-button-danger": props.intent === "danger"},
                    props.class,
                ]}
                label={props.label}
                tooltip={false}
                icon={props.icon}
                tone={props.intent === "danger" ? "danger" : "muted"}
                aria-labelledby={
                    props.subject_id === undefined ? undefined : `${id} ${props.subject_id}`
                }
                disabled={props.disabled}
                aria-disabled={props.busy === true ? "true" : undefined}
                tabindex={props.tabindex}
                onClick={() => {
                    if (props.busy !== true) {
                        props.on_click();
                    }
                }}
            />
        </span>
    );
}
