// A checkbox and its label in the dialog that makes an integration's URL.

import type {JSX} from "@solidjs/web";

export function IntegrationUrlCheckbox(props: {
    label: string;
    class?: string;
    checked: boolean;
    disabled?: boolean;
    on_change: (checked: boolean) => void;
}): JSX.Element {
    return (
        <label class={["integration-url-checkbox", props.class]}>
            <input
                type="checkbox"
                checked={props.checked}
                disabled={props.disabled}
                onChange={(event) => {
                    props.on_change(event.currentTarget.checked);
                }}
            />
            {props.label}
        </label>
    );
}
