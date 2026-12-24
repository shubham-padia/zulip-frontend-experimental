import {describe, expect, it} from "vitest";

import {format_time_text, parse_time_text} from "../../src/controls/time_text.ts";

const at = (hours: number, minutes = 0): {hours: number; minutes: number} => ({hours, minutes});

describe("parse_time_text", () => {
    it.each([
        ["2", at(14)],
        ["7", at(7)],
        ["230", at(14, 30)],
        ["2:30", at(14, 30)],
        ["14.30", at(14, 30)],
        ["1430", at(14, 30)],
        [" 2:30 AM ", at(2, 30)],
        ["2:30\u{202F}PM", at(14, 30)],
        ["2:30p", at(14, 30)],
        ["9 a.m.", at(9)],
        ["12 am", at(0)],
        ["12 pm", at(12)],
        ["0:15", at(0, 15)],
    ])("reads %j in 12-hour time", (text, time) => {
        expect(parse_time_text(text, false)).toEqual(time);
    });

    it("takes the hours as they are in 24-hour time", () => {
        expect(parse_time_text("2:30", true)).toEqual(at(2, 30));
        expect(parse_time_text("2:30 pm", true)).toEqual(at(14, 30));
    });

    it.each(["", "soon", "24:00", "9:60", "13 pm", "0 am", "2:3"])("refuses %j", (text) => {
        expect(parse_time_text(text, false)).toBeUndefined();
    });

    it("reads what it writes", () => {
        for (const twenty_four_hour_time of [true, false]) {
            for (const hours of [0, 3, 12, 15, 23]) {
                const text = format_time_text(
                    new Date(2026, 5, 1, hours, 5),
                    twenty_four_hour_time,
                );
                expect(parse_time_text(text, twenty_four_hour_time)).toEqual(at(hours, 5));
            }
        }
    });
});
