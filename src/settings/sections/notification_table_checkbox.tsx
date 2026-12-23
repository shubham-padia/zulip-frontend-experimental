// A checkbox of the notification triggers table.

import "./notifications_form.css";

import type {JSX} from "@solidjs/web";

// A checkbox of the notification triggers table. Its row and column
// headers name it. If on_change does not save, it goes back.
export function TableCheckbox(props: {
    labelled_by: string;
    checked: boolean;
    disabled: boolean;
    on_change: (checked: boolean) => Promise<boolean>;
}): JSX.Element {
    return (
        <input
            type="checkbox"
            class="field-checkbox settings-checkbox-input notification-table-checkbox"
            aria-labelledby={props.labelled_by}
            checked={props.checked}
            disabled={props.disabled}
            onChange={(event) => {
                const input = event.currentTarget;
                const checked = input.checked;
                void (async () => {
                    if (!(await props.on_change(checked))) {
                        input.checked = props.checked;
                    }
                })();
            }}
        />
    );
}
