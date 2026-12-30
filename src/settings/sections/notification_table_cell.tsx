// A cell of the notification triggers table.

import "./notifications_form.css";

import type {JSX} from "@solidjs/web";
import {Show} from "solid-js";

import {$t} from "../../i18n.ts";
import {MinusIcon} from "../../icons.tsx";

export function push_unavailable_text(): string {
    return $t({defaultMessage: "Mobile push notifications are not enabled on this server."});
}

// A checkbox that its row and column headers name, and that a click
// anywhere in the cell changes. If on_change does not save, it goes
// back. Where the setting has no effect, there is a dash.
export function NotificationTableCell(props: {
    labelled_by: string;
    checked: boolean;
    disabled: boolean;
    // Why the setting has no effect, or true if that needs no words.
    unavailable?: string | boolean;
    on_change: (checked: boolean) => Promise<boolean>;
}): JSX.Element {
    return (
        <td class="notification-table-cell">
            <Show
                when={(props.unavailable ?? false) === false}
                fallback={
                    <span
                        class="notification-table-unavailable"
                        role="img"
                        aria-label={$t({defaultMessage: "Not available"})}
                        data-tooltip={
                            typeof props.unavailable === "string" ? props.unavailable : undefined
                        }
                    >
                        <MinusIcon class="notification-table-unavailable-icon" />
                    </span>
                }
            >
                <label class="notification-table-choice">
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
                </label>
            </Show>
        </td>
    );
}
