import {afterEach, beforeEach, describe, expect, it} from "vitest";

import {make_reminder} from "../fixtures/example_message.ts";
import {
    clean_up_feed_environment,
    render_feed,
    row,
    setup_feed_environment,
} from "../fixtures/message_actions_feed.tsx";

beforeEach(setup_feed_environment);
afterEach(clean_up_feed_environment);

function seconds(year: number, month: number, day: number, hour: number): number {
    return new Date(year, month - 1, day, hour).getTime() / 1000;
}

describe("MessageReminders", () => {
    it("notes a message's reminders under it, live, the next one first", async () => {
        const app = await render_feed();
        expect(row(app, 1).querySelector(".message-reminders")).toBeNull();
        app.update((draft) => {
            draft.reminders[17] = make_reminder({
                reminder_id: 17,
                reminder_target_message_id: 1,
                scheduled_delivery_timestamp: seconds(2026, 12, 5, 16),
            });
            draft.reminders[18] = make_reminder({
                reminder_id: 18,
                reminder_target_message_id: 1,
                scheduled_delivery_timestamp: seconds(2026, 12, 5, 9),
            });
        });
        const texts = (): string[] =>
            [...row(app, 1).querySelectorAll(".message-reminder")].map(
                (reminder) => reminder.textContent,
            );
        expect(texts()).toEqual([
            "Reminder scheduled for Dec 5, 2026 at 9:00 AM.",
            "Reminder scheduled for Dec 5, 2026 at 4:00 PM.",
        ]);
        const link = row(app, 1).querySelector<HTMLAnchorElement>(
            ":scope .message-reminder .text-link",
        )!;
        expect(link.textContent).toBe("Reminder");
        expect(link.getAttribute("href")).toBe("#reminders");
        expect(row(app, 2).querySelector(".message-reminders")).toBeNull();
        app.update((draft) => {
            draft.reminders = {};
        });
        expect(row(app, 1).querySelector(".message-reminders")).toBeNull();
        app.dispose();
    });
});
