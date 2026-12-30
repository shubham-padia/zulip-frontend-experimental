import {afterEach, describe, expect, it, vi} from "vitest";

import {calendar_days_between} from "../../src/dates.ts";
import type * as time_format from "../../src/message_feed/time_format.ts";
import {
    format_compact_time,
    format_exact_time,
    format_first_date,
    format_full_time,
    format_message_time,
    format_quoted_time,
    format_recipient_date,
    format_short_message_time,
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

it("writes out the day a conversation began", () => {
    const text = (date: Date): string => format_first_date(seconds(date), now).text;
    expect(text(new Date(2026, 10, 30, 8))).toBe("Today");
    expect(text(new Date(2026, 10, 29, 23))).toBe("Yesterday");
    expect(text(new Date(2026, 6, 27))).toBe("Monday, July 27");
    expect(text(new Date(2025, 6, 27))).toBe("Sunday, July 27, 2025");
    expect(format_first_date(seconds(new Date(2026, 6, 27)), now).title).toBe(
        "Monday, July 27, 2026",
    );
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

it("dates a quoted message unless it is from the same day", () => {
    const quoted = seconds(new Date(2026, 6, 27, 13, 5));
    const same_day = seconds(new Date(2026, 6, 27, 23, 59));
    const next_day = seconds(new Date(2026, 6, 28, 0, 1));
    expect(format_quoted_time(quoted, same_day, false)).toBe("1:05 PM");
    expect(format_quoted_time(quoted, next_day, false)).toBe("Jul 27, 1:05 PM");
    expect(format_quoted_time(quoted, next_day, true)).toBe("Jul 27, 13:05");
    expect(format_quoted_time(quoted, undefined, false)).toBe("Jul 27, 1:05 PM");
});

it("leaves AM and PM out where there is little room", () => {
    const timestamp = seconds(new Date(2026, 6, 27, 13, 5));
    expect(format_short_message_time(timestamp, false)).toBe("1:05");
    expect(format_short_message_time(timestamp, true)).toBe("13:05");
});

describe("in other time zones", () => {
    afterEach(() => {
        vi.unstubAllEnvs();
        vi.resetModules();
    });

    // Formatters keep the time zone they were made in, so each zone
    // gets new ones.
    async function load_in_time_zone(time_zone: string): Promise<typeof time_format> {
        vi.stubEnv("TZ", time_zone);
        vi.resetModules();
        return import("../../src/message_feed/time_format.ts");
    }

    it("tells the exact time where the user is", async () => {
        const timestamp = Date.UTC(2017, 4, 18, 21, 12, 53) / 1000;
        const kolkata = await load_in_time_zone("Asia/Kolkata");
        expect(kolkata.format_exact_time(timestamp, false)).toBe(
            "5/19/2017 at 2:42:53 AM (UTC+05:30)",
        );
        const juneau = await load_in_time_zone("America/Juneau");
        expect(juneau.format_exact_time(timestamp, false)).toBe(
            "5/18/2017 at 1:12:53 PM AKDT (UTC-08:00)",
        );
    });

    it.each([
        // Yesterday in UTC, but two days ago further west.
        {
            sent: "2017-05-17T07:12:53Z",
            today: "2017-05-18T21:12:53Z",
            zone: "UTC",
            text: "Yesterday",
        },
        {
            sent: "2017-05-17T07:12:53Z",
            today: "2017-05-18T21:12:53Z",
            zone: "America/Juneau",
            text: "May 16",
        },
        // Two days ago in UTC, but yesterday further east.
        {sent: "2017-05-16T21:12:53Z", today: "2017-05-18T07:12:53Z", zone: "UTC", text: "May 16"},
        {
            sent: "2017-05-16T21:12:53Z",
            today: "2017-05-18T07:12:53Z",
            zone: "Asia/Brunei",
            text: "Yesterday",
        },
    ])("says $text for $sent in $zone", async ({sent, today, zone, text}) => {
        const {format_recipient_date: format} = await load_in_time_zone(zone);
        expect(format(seconds(new Date(sent)), new Date(today), false).text).toBe(text);
    });
});
