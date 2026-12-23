// A checkbox of the invite dialog, with its label.

import type {JSX} from "@solidjs/web";

export function InviteCheckbox(props: {
    class?: string;
    checked: boolean;
    on_change: (checked: boolean) => void;
    children: JSX.Element;
}): JSX.Element {
    return (
        <label class="invite-checkbox">
            <input
                type="checkbox"
                class={["field-checkbox", props.class]}
                checked={props.checked}
                onChange={(event) => {
                    props.on_change(event.currentTarget.checked);
                }}
            />
            {props.children}
        </label>
    );
}
