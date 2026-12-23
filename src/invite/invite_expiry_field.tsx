// The field for how long an invitation is valid.

import "../controls/field.css";
import "../channels/channels_overlay.css";
import "./invite_dialog.css";

import type {JSX} from "@solidjs/web";
import {For, Show, createUniqueId} from "solid-js";

import {$t, intl} from "../i18n.ts";
import {use_app} from "../state/app_context.ts";

import type {CustomTimeUnit, ExpiryChoice} from "./invite_form.ts";
import {custom_unit_options, expiry_minutes, expiry_options} from "./invite_form.ts";

export type InviteExpiry = {
    choice: ExpiryChoice;
    // For the choice of a custom time.
    custom_value: string;
    custom_unit: CustomTimeUnit;
};

// Null for never, and undefined for a custom time that is not valid.
export function invite_expiry_minutes(expiry: InviteExpiry): number | null | undefined {
    return expiry_minutes(expiry.choice, {value: expiry.custom_value, unit: expiry.custom_unit});
}

export function InviteExpiryField(props: {
    expiry: InviteExpiry;
    on_change: (expiry: InviteExpiry) => void;
}): JSX.Element {
    const {state} = use_app();
    const expiry_id = createUniqueId();
    const custom_id = createUniqueId();
    const minutes = (): number | null | undefined => invite_expiry_minutes(props.expiry);
    function change(changes: Partial<InviteExpiry>): void {
        props.on_change({...props.expiry, ...changes});
    }
    // As the web app's valid_to.
    const expiry_description = (): string => {
        const value = minutes();
        if (value === null) {
            return $t({defaultMessage: "Never expires"});
        }
        if (value === undefined) {
            return "";
        }
        const valid_to = new Date(Date.now() + value * 60 * 1000);
        return $t(
            {defaultMessage: "Expires on {date} at {time}"},
            {
                date: intl.formatDate(valid_to, {dateStyle: "medium"}),
                time: intl.formatTime(valid_to, {
                    hour: "numeric",
                    minute: "2-digit",
                    hourCycle: state.user_settings.twenty_four_hour_time ? "h23" : "h12",
                }),
            },
        );
    };
    return (
        <div class="create-channel-field">
            <label class="create-channel-label" for={expiry_id}>
                {$t({defaultMessage: "Invitation expires after"})}
            </label>
            <select
                id={expiry_id}
                class="field-input invite-expiry"
                value={props.expiry.choice}
                onChange={(event) => {
                    const selected = event.currentTarget.value;
                    const value = expiry_options().find(
                        (option) => option.value === selected,
                    )?.value;
                    if (value !== undefined) {
                        change({choice: value});
                    }
                }}
            >
                <For each={expiry_options()}>
                    {(option) => <option value={option.value}>{option.label}</option>}
                </For>
            </select>
            <Show when={props.expiry.choice === "custom"}>
                <div class="invite-custom-time">
                    <label class="create-channel-label" for={custom_id}>
                        {$t({defaultMessage: "Custom time"})}
                    </label>
                    <input
                        id={custom_id}
                        class="field-input invite-custom-value"
                        type="text"
                        inputmode="numeric"
                        maxlength="3"
                        autocomplete="off"
                        value={props.expiry.custom_value}
                        aria-invalid={minutes() === undefined ? "true" : undefined}
                        onInput={(event) => {
                            change({custom_value: event.currentTarget.value});
                        }}
                    />
                    <select
                        class="field-input invite-custom-unit"
                        aria-label={$t({defaultMessage: "Custom time unit"})}
                        value={props.expiry.custom_unit}
                        onChange={(event) => {
                            const selected = event.currentTarget.value;
                            const value = custom_unit_options().find(
                                (option) => option.value === selected,
                            )?.value;
                            if (value !== undefined) {
                                change({custom_unit: value});
                            }
                        }}
                    >
                        <For each={custom_unit_options()}>
                            {(option) => <option value={option.value}>{option.label}</option>}
                        </For>
                    </select>
                </div>
            </Show>
            <p class="invite-hint invite-expiry-description">{expiry_description()}</p>
        </div>
    );
}
