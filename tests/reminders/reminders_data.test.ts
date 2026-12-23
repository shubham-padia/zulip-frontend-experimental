import {describe, expect, it} from "vitest";

import {
    reminder_notes_supported,
    reminders_for_message,
    reminders_supported,
    sorted_reminders,
} from "../../src/reminders/reminders_data.ts";
import {make_app_state} from "../fixtures/app_state.ts";
import {make_reminder} from "../fixtures/example_message.ts";

describe("reminders_data", () => {
    it("lists reminders by their time, then by id", () => {
        const state = make_app_state({
            reminders: {
                19: make_reminder({reminder_id: 19, scheduled_delivery_timestamp: 300}),
                17: make_reminder({
                    reminder_id: 17,
                    scheduled_delivery_timestamp: 100,
                    reminder_target_message_id: 5,
                }),
                18: make_reminder({reminder_id: 18, scheduled_delivery_timestamp: 300}),
                16: make_reminder({
                    reminder_id: 16,
                    scheduled_delivery_timestamp: 200,
                    reminder_target_message_id: 5,
                }),
            },
        });
        expect(sorted_reminders(state).map((reminder) => reminder.reminder_id)).toEqual([
            17, 16, 18, 19,
        ]);
        expect(reminders_for_message(state, 5).map((reminder) => reminder.reminder_id)).toEqual([
            17, 16,
        ]);
        expect(reminders_for_message(state, 6)).toEqual([]);
    });

    it("needs feature level 399 for reminders, and 415 for notes", () => {
        const at = (zulip_feature_level: number): ReturnType<typeof make_app_state> => {
            const state = make_app_state();
            state.realm.zulip_feature_level = zulip_feature_level;
            return state;
        };
        expect(reminders_supported(at(398))).toBe(false);
        expect(reminders_supported(at(399))).toBe(true);
        expect(reminder_notes_supported(at(414))).toBe(false);
        expect(reminder_notes_supported(at(415))).toBe(true);
    });
});
