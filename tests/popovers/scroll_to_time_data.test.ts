import {describe, expect, it} from "vitest";

import type {TimedMessage} from "../../src/popovers/scroll_to_time_data.ts";
import {
    loaded_message_at,
    scroll_to_date_suggestions,
} from "../../src/popovers/scroll_to_time_data.ts";

// Noon on a day of the browser's time zone, in seconds.
function noon(year: number, month: number, day: number, minute = 0): number {
    return new Date(year, month - 1, day, 12, minute).getTime() / 1000;
}

const now = new Date(2026, 11, 2, 15);

describe("scroll_to_date_suggestions", () => {
    it("suggests each day of a few, but not today or the clicked day", () => {
        const messages: TimedMessage[] = [
            {id: 1, timestamp: noon(2025, 6, 3)},
            {id: 2, timestamp: noon(2025, 6, 3, 5)},
            {id: 3, timestamp: noon(2026, 11, 20)},
            {id: 4, timestamp: noon(2026, 11, 30)},
            {id: 5, timestamp: noon(2026, 12, 2)},
        ];
        expect(scroll_to_date_suggestions(messages, noon(2026, 11, 30), now)).toEqual([
            {label: "June 3, 2025", message_id: 1},
            {label: "November 20", message_id: 3},
        ]);
        expect(scroll_to_date_suggestions([], noon(2026, 11, 30), now)).toEqual([]);
        expect(scroll_to_date_suggestions(messages.slice(4), noon(2026, 12, 2), now)).toEqual([]);
    });

    it("picks four days through the messages, after long silences", () => {
        // Ten days, a day apart, with ten messages each, except a
        // silence of a week before November 10.
        const days = [1, 2, 3, 10, 11, 12, 13, 14, 15, 16];
        const messages = days.flatMap((day, index) =>
            Array.from({length: 10}, (_, minute) => ({
                id: index * 10 + minute + 1,
                timestamp: noon(2026, 11, day, minute),
            })),
        );
        const suggestions = scroll_to_date_suggestions(messages, noon(2026, 11, 20), now);
        expect(suggestions.map((suggestion) => suggestion.label)).toEqual([
            "November 2",
            "November 10",
            "November 12",
            "November 14",
        ]);
        // November 10, after the silence, wins over November 2 near
        // the first cut; November 2 then wins near the second cut,
        // where November 10 was already picked. Each opens at its
        // day's first message.
        expect(suggestions[1]!.message_id).toBe(31);
    });

    it("suggests another day in place of the clicked one", () => {
        const messages = Array.from({length: 10}, (_, index) => ({
            id: index + 1,
            timestamp: noon(2026, 11, index + 1),
        }));
        const labels = (clicked: number): string[] =>
            scroll_to_date_suggestions(messages, clicked, now).map(({label}) => label);
        const not_clicked = labels(noon(2026, 11, 20));
        expect(not_clicked).toHaveLength(4);
        expect(not_clicked).toContain("November 4");
        const clicked = labels(noon(2026, 11, 4));
        expect(clicked).toHaveLength(4);
        expect(clicked).not.toContain("November 4");
    });
});

describe("loaded_message_at", () => {
    const messages: TimedMessage[] = [
        {id: 10, timestamp: 1000},
        {id: 11, timestamp: 2000},
        {id: 12, timestamp: 3000},
    ];
    const all = {found_oldest: true, found_newest: true};

    it("is the first loaded message at or after the time", () => {
        expect(loaded_message_at(messages, all, 1500)).toBe(11);
        expect(loaded_message_at(messages, all, 2000)).toBe(11);
        expect(loaded_message_at(messages, all, 500)).toBe(10);
        expect(loaded_message_at(messages, all, 9000)).toBe(12);
    });

    it("is undefined where messages may not be loaded", () => {
        const middle = {found_oldest: false, found_newest: false};
        expect(loaded_message_at(messages, middle, 500)).toBeUndefined();
        expect(loaded_message_at(messages, middle, 1000)).toBeUndefined();
        expect(loaded_message_at(messages, middle, 9000)).toBeUndefined();
        expect(loaded_message_at(messages, middle, 2500)).toBe(12);
        expect(loaded_message_at([], all, 2500)).toBeUndefined();
    });
});
