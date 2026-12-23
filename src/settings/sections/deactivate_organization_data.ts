// The choices of when a deactivated organization's data is deleted,
// as zulip/zulip's settings_org.ts deactivate_organization and
// settings_config.realm_deletion_in_values (Apache-2.0): the server's
// limits, narrowed for a demo organization, which is deleted on a
// date of its own anyway.

import {$t, intl} from "../../i18n.ts";

const minutes_per_day = 24 * 60;

// A delay in minutes, "never" or "custom".
export type DeletionChoice = number | "never" | "custom";

export type DeletionUnit = "days" | "weeks";

export type DeletionLimits = {
    min_days: number;
    // Undefined for no limit.
    max_days: number | undefined;
    // Without it, the data is deleted at once, and the dialog offers
    // no choice: for a demo organization whose owner has no email
    // address, or that is a day from its own deletion.
    can_set_data_deletion: boolean;
    // Weeks are offered only when more than two of them fit.
    units: readonly DeletionUnit[];
};

export function deletion_limits(options: {
    server_min_days: number | null | undefined;
    server_max_days: number | null | undefined;
    // When a demo organization will be deleted, in seconds.
    demo_deletion_timestamp: number | undefined;
    owner_email_configured: boolean;
    now: Date;
}): DeletionLimits {
    if (options.demo_deletion_timestamp === undefined) {
        return {
            min_days: options.server_min_days ?? 0,
            max_days: options.server_max_days ?? undefined,
            can_set_data_deletion: true,
            units: ["days", "weeks"],
        };
    }
    const days_remaining = Math.round(
        Math.abs(options.demo_deletion_timestamp * 1000 - options.now.getTime()) /
            (minutes_per_day * 60 * 1000),
    );
    const max_days = days_remaining - 1;
    return {
        min_days: 0,
        max_days,
        can_set_data_deletion: options.owner_email_configured && max_days > 0,
        units: max_days <= 14 ? ["days"] : ["days", "weeks"],
    };
}

export function is_valid_deletion_delay(limits: DeletionLimits, minutes: number): boolean {
    return (
        minutes >= limits.min_days * minutes_per_day &&
        (limits.max_days === undefined || minutes <= limits.max_days * minutes_per_day)
    );
}

export type DeletionOption = {value: DeletionChoice; label: string};

// The fixed choices the limits allow, then "Custom".
export function deletion_options(limits: DeletionLimits): DeletionOption[] {
    const fixed: DeletionOption[] = [
        {value: 0, label: $t({defaultMessage: "Immediately"})},
        {value: 14 * minutes_per_day, label: $t({defaultMessage: "14 days"})},
        {value: 30 * minutes_per_day, label: $t({defaultMessage: "30 days"})},
        {value: 90 * minutes_per_day, label: $t({defaultMessage: "90 days"})},
        {value: 365 * minutes_per_day, label: $t({defaultMessage: "1 year"})},
        {value: 2 * 365 * minutes_per_day, label: $t({defaultMessage: "2 years"})},
    ];
    const options = fixed.filter(
        (option) =>
            typeof option.value === "number" && is_valid_deletion_delay(limits, option.value),
    );
    // Only a server that keeps data for ever allows never deleting it.
    if (limits.max_days === undefined) {
        options.push({value: "never", label: $t({defaultMessage: "Never"})});
    }
    options.push({value: "custom", label: $t({defaultMessage: "Custom"})});
    return options;
}

// 14 days, as the web app, when the limits allow it; otherwise the
// first choice, as the browser selects for the web app's select.
export function default_deletion_choice(options: readonly DeletionOption[]): DeletionChoice {
    const fourteen_days = 14 * minutes_per_day;
    if (options.some((option) => option.value === fourteen_days)) {
        return fourteen_days;
    }
    return options[0]?.value ?? "custom";
}

export function custom_deletion_label(limits: DeletionLimits): string {
    if (limits.max_days === undefined) {
        if (limits.min_days === 0) {
            return $t({defaultMessage: "Custom time"});
        }
        return $t({defaultMessage: "Custom time ({min}+ days)"}, {min: limits.min_days});
    }
    return $t(
        {defaultMessage: "Custom time ({min}-{max} days)"},
        {min: limits.min_days, max: limits.max_days},
    );
}

// The custom time, in minutes, or undefined while it is not a whole
// number the limits allow. As the web app's check_time_input, "24a"
// is not a number, and "2.5" counts as 2.
export function custom_deletion_minutes(
    limits: DeletionLimits,
    input: string,
    unit: DeletionUnit,
): number | undefined {
    if (Number.isNaN(Number(input))) {
        return undefined;
    }
    const count = Number.parseInt(input, 10);
    if (Number.isNaN(count) || count < 0) {
        return undefined;
    }
    const minutes = count * (unit === "weeks" ? 7 : 1) * minutes_per_day;
    return is_valid_deletion_delay(limits, minutes) ? minutes : undefined;
}

// The deletion_delay_days of POST /realm/deactivate, as the chosen
// delay: null for never, or undefined while the custom time is not
// valid.
export function deletion_delay_days(
    choice: DeletionChoice,
    custom_minutes: number | undefined,
): number | null | undefined {
    if (choice === "never") {
        return null;
    }
    const minutes = choice === "custom" ? custom_minutes : choice;
    return minutes === undefined ? undefined : minutes / minutes_per_day;
}

// The text under the select, such as "Data will be deleted after
// Dec 15, 2026", or "" while the custom time is not valid.
export function deletion_description(days: number | null | undefined, now: Date): string {
    if (days === undefined) {
        return "";
    }
    if (days === null) {
        return $t({defaultMessage: "Data will not be automatically deleted"});
    }
    if (days === 0) {
        return $t({defaultMessage: "Data will be deleted immediately"});
    }
    const deletion = new Date(now.getTime() + days * minutes_per_day * 60 * 1000);
    const date = new Intl.DateTimeFormat(intl.locale, {
        month: "short",
        day: "numeric",
        year: "numeric",
    }).format(deletion);
    return $t({defaultMessage: "Data will be deleted after {date}"}, {date});
}
