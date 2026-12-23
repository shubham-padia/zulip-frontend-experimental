import {describe, expect, it} from "vitest";

import type {DeletionLimits} from "../../../src/settings/sections/deactivate_organization_data.ts";
import {
    custom_deletion_label,
    custom_deletion_minutes,
    default_deletion_choice,
    deletion_delay_days,
    deletion_description,
    deletion_limits,
    deletion_options,
} from "../../../src/settings/sections/deactivate_organization_data.ts";

const day = 24 * 60;
const now = new Date("2026-12-01T12:00:00Z");

function limits(min_days: number, max_days?: number): DeletionLimits {
    return {min_days, max_days, can_set_data_deletion: true, units: ["days", "weeks"]};
}

function labels(value: DeletionLimits): string[] {
    return deletion_options(value).map((option) => option.label);
}

describe("deletion_limits", () => {
    it("uses the server's limits", () => {
        expect(
            deletion_limits({
                server_min_days: 14,
                server_max_days: null,
                demo_deletion_timestamp: undefined,
                owner_email_configured: true,
                now,
            }),
        ).toEqual({
            min_days: 14,
            max_days: undefined,
            can_set_data_deletion: true,
            units: ["days", "weeks"],
        });
        expect(
            deletion_limits({
                server_min_days: undefined,
                server_max_days: 30,
                demo_deletion_timestamp: undefined,
                owner_email_configured: false,
                now,
            }),
        ).toMatchObject({min_days: 0, max_days: 30, can_set_data_deletion: true});
    });

    it("limits a demo organization to before its own deletion", () => {
        const in_days = (days: number): number => now.getTime() / 1000 + days * day * 60;
        const demo = (days: number, owner_email_configured = true): DeletionLimits =>
            deletion_limits({
                server_min_days: 14,
                server_max_days: null,
                demo_deletion_timestamp: in_days(days),
                owner_email_configured,
                now,
            });
        expect(demo(30)).toEqual({
            min_days: 0,
            max_days: 29,
            can_set_data_deletion: true,
            units: ["days", "weeks"],
        });
        expect(demo(10).units).toEqual(["days"]);
        expect(demo(1).can_set_data_deletion).toBe(false);
        expect(demo(30, false).can_set_data_deletion).toBe(false);
    });
});

describe("deletion_options", () => {
    it("offers the delays the limits allow", () => {
        expect(labels(limits(0))).toEqual([
            "Immediately",
            "14 days",
            "30 days",
            "90 days",
            "1 year",
            "2 years",
            "Never",
            "Custom",
        ]);
        expect(labels(limits(30, 365))).toEqual(["30 days", "90 days", "1 year", "Custom"]);
    });

    it("chooses 14 days, or else the first choice", () => {
        expect(default_deletion_choice(deletion_options(limits(0)))).toBe(14 * day);
        expect(default_deletion_choice(deletion_options(limits(30)))).toBe(30 * day);
        expect(default_deletion_choice(deletion_options(limits(800, 900)))).toBe("custom");
        expect(default_deletion_choice([])).toBe("custom");
    });
});

describe("custom deletion time", () => {
    it("names the limits", () => {
        expect(custom_deletion_label(limits(0))).toBe("Custom time");
        expect(custom_deletion_label(limits(14))).toBe("Custom time (14+ days)");
        expect(custom_deletion_label(limits(0, 29))).toBe("Custom time (0-29 days)");
    });

    it("accepts whole numbers within the limits", () => {
        const value = limits(14, 60);
        expect(custom_deletion_minutes(value, "20", "days")).toBe(20 * day);
        expect(custom_deletion_minutes(value, "20.7", "days")).toBe(20 * day);
        expect(custom_deletion_minutes(value, "3", "weeks")).toBe(21 * day);
        expect(custom_deletion_minutes(value, "10", "days")).toBeUndefined();
        expect(custom_deletion_minutes(value, "9", "weeks")).toBeUndefined();
        expect(custom_deletion_minutes(value, "24a", "days")).toBeUndefined();
        expect(custom_deletion_minutes(value, "", "days")).toBeUndefined();
        expect(custom_deletion_minutes(limits(0), "-1", "days")).toBeUndefined();
    });
});

describe("deletion_delay_days", () => {
    it("gives days, or null for never", () => {
        expect(deletion_delay_days(14 * day, undefined)).toBe(14);
        expect(deletion_delay_days(0, undefined)).toBe(0);
        expect(deletion_delay_days("never", undefined)).toBeNull();
        expect(deletion_delay_days("custom", 21 * day)).toBe(21);
        expect(deletion_delay_days("custom", undefined)).toBeUndefined();
    });
});

describe("deletion_description", () => {
    it("says when the data is deleted", () => {
        expect(deletion_description(null, now)).toBe("Data will not be automatically deleted");
        expect(deletion_description(0, now)).toBe("Data will be deleted immediately");
        expect(deletion_description(14, now)).toBe("Data will be deleted after Dec 15, 2026");
        expect(deletion_description(undefined, now)).toBe("");
    });
});
