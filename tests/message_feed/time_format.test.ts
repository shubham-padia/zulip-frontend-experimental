import {describe, expect, it} from "vitest";

import {calendar_days_between} from "../../src/dates.ts";
import {
    format_compact_time,
    format_exact_time,
    format_full_time,
    format_message_time,
    format_recipient_date,
} from "../../src/message_feed/time_format.ts";
import {time_zone_with_utc_offset} from "../../src/rendered_markdown/postprocess_content.ts";

function seconds(date: Date): number {
    return date.getTime() / 1000;
}

const now = new Date(2026, 10, 30, 9, 15);

describe("calendar_days_between", () => {
    it("counts calendar days, not 24 hour periods", () => {
        expect(calendar_days_between(new Date(2026, 10, 29, 23, 59), now)).toBe(1);
        expect(calendar_days_between(new Date(2026, 10, 30, 0, 1), now)).toBe(0);
        expect(calendar_days_between(new Date(2026, 9, 1), now)).toBe(60);
    });
});

describe("format_recipient_date", () => {
    it("says today and yesterday", () => {
        expect(format_recipient_date(seconds(new Date(2026, 10, 30, 8)), now, false).text).toBe(
            "Today",
        );
        expect(format_recipient_date(seconds(new Date(2026, 10, 29, 23)), now, false).text).toBe(
            "Yesterday",
        );
    });

    it("shows older dates without the year in the current year", () => {
        expect(format_recipient_date(seconds(new Date(2026, 6, 27)), now, false)).toEqual({
            text: "Jul 27",
            title: "Monday, July 27, 2026",
        });
    });

    it("shows the year for another year or when asked", () => {
        expect(format_recipient_date(seconds(new Date(2025, 6, 27)), now, false).text).toBe(
            "Jul 27, 2025",
        );
        expect(format_recipient_date(seconds(new Date(2026, 6, 27)), now, true).text).toBe(
            "Jul 27, 2026",
        );
    });
});

describe("message times", () => {
    it("formats the time and the full date and time", () => {
        const timestamp = seconds(new Date(2026, 6, 27, 13, 5));
        expect(format_message_time(timestamp, false)).toBe("1:05 PM");
        expect(format_full_time(timestamp, false)).toBe("Monday, July 27, 2026 at 1:05 PM");
    });

    it("tells the exact time, with the time zone", () => {
        const timestamp = seconds(new Date(2026, 6, 27, 13, 5, 42));
        const zone = time_zone_with_utc_offset(new Date(timestamp * 1000));
        expect(format_exact_time(timestamp, false)).toBe(`7/27/2026 at 1:05:42 PM ${zone}`);
        expect(format_exact_time(timestamp, true)).toBe(`7/27/2026 at 13:05:42 ${zone}`);
    });

    it("follows the twenty_four_hour_time setting", () => {
        const afternoon = seconds(new Date(2026, 6, 27, 13, 5));
        const morning = seconds(new Date(2026, 6, 27, 9, 5));
        const midnight = seconds(new Date(2026, 6, 27, 0, 5));
        expect(format_message_time(afternoon, true)).toBe("13:05");
        expect(format_message_time(morning, true)).toBe("09:05");
        expect(format_message_time(midnight, true)).toBe("00:05");
        expect(format_message_time(midnight, false)).toBe("12:05 AM");
        expect(format_full_time(afternoon, true)).toBe("Monday, July 27, 2026 at 13:05");
    });
});

describe("format_compact_time", () => {
    it("shortens as messages get older", () => {
        const compact = (time: Date): string => format_compact_time(seconds(time), now, true);
        expect(compact(new Date(2026, 10, 30, 8, 5))).toBe("08:05");
        expect(compact(new Date(2026, 10, 29, 23))).toBe("Sun");
        expect(compact(new Date(2026, 10, 24, 1))).toBe("Tue");
        expect(compact(new Date(2026, 10, 23, 23))).toBe("Nov 23");
        expect(compact(new Date(2025, 11, 1))).toBe("Dec 1, 2025");
    });
});
