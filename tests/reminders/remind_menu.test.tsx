import {afterEach, beforeEach, describe, expect, it, vi} from "vitest";

import {ApiError} from "../../src/api/client.ts";
import {
    clean_up_feed_environment,
    control,
    menu,
    menu_labels,
    press,
    render_feed,
    settle,
    setup_feed_environment,
} from "../fixtures/message_actions_feed.tsx";

function seconds(year: number, month: number, day: number, hour: number, minute = 0): number {
    return new Date(year, month - 1, day, hour, minute).getTime() / 1000;
}

beforeEach(() => {
    setup_feed_environment();
    // A Friday morning, so that every preset time shows.
    vi.useFakeTimers({toFake: ["Date"]});
    vi.setSystemTime(new Date(2026, 11, 4, 8, 0));
});

afterEach(() => {
    vi.useRealTimers();
    clean_up_feed_environment();
});

async function open_remind_menu(app: Awaited<ReturnType<typeof render_feed>>): Promise<void> {
    control(app, 1, "menu").click();
    await settle();
    document.querySelector<HTMLButtonElement>(".message-menu-remind")!.click();
    await settle();
}

function note(): HTMLTextAreaElement | null {
    return document.querySelector<HTMLTextAreaElement>(".remind-menu-note textarea");
}

function option(key: string): HTMLButtonElement {
    return document.querySelector<HTMLButtonElement>(`[data-remind-option="${CSS.escape(key)}"]`)!;
}

describe("Remind me about this", () => {
    it("offers the preset times and a custom time, after a note", async () => {
        const app = await render_feed();
        await open_remind_menu(app);
        expect(document.querySelector(".remind-menu-header")!.textContent).toBe(
            "Schedule reminder",
        );
        expect(document.activeElement).toBe(note());
        expect(note()!.maxLength).toBe(1000);
        expect(menu_labels()).toEqual([
            "Today at 9:00 AM",
            "Today at 4:00 PM",
            "Tomorrow at 9:00 AM",
            "Tomorrow at 4:00 PM",
            "Monday at 9:00 AM",
            "Custom time",
        ]);
        const times = option("today_nine_am").closest("[role='menu']")!;
        expect(times.getAttribute("aria-label")).toBe("Schedule reminder");
        expect(times.contains(note())).toBe(false);
        // Tab leads from the note over its buttons to the times.
        press("Tab", {}, note()!);
        const buttons = [...menu()!.querySelectorAll<HTMLElement>(":scope .text-area-foot button")];
        expect(document.activeElement).toBe(buttons[0]);
        buttons.at(-1)!.focus();
        press("Tab", {}, buttons.at(-1));
        expect(document.activeElement).toBe(option("today_nine_am"));
        note()!.focus();
        // The arrow keys move between the times, not in the note.
        press("ArrowDown", {}, note()!);
        expect(document.activeElement).toBe(note());
        option("today_nine_am").focus();
        press("ArrowDown", {}, option("today_nine_am"));
        expect(document.activeElement).toBe(option("today_four_pm"));
        app.dispose();
    });

    it("schedules a reminder with its note, and confirms it", async () => {
        const app = await render_feed();
        await open_remind_menu(app);
        const textarea = note()!;
        textarea.value = "  Reply to Hamlet ";
        textarea.dispatchEvent(new InputEvent("input", {bubbles: true}));
        await settle();
        option("tomorrow_four_pm").click();
        await settle();
        expect(menu()).toBeNull();
        expect(app.actions.calls).toContainEqual([
            "create_reminder",
            1,
            seconds(2026, 12, 5, 16),
            "Reply to Hamlet",
        ]);
        expect(document.querySelector(".message-notice")!.textContent).toBe(
            "Your reminder has been scheduled for Dec 5, 2026 at 4:00 PM.",
        );
        app.dispose();
    });

    it("schedules a reminder at a custom time", async () => {
        const app = await render_feed();
        await open_remind_menu(app);
        option("custom").click();
        await settle();
        const input = document.querySelector<HTMLInputElement>(".remind-menu-time-input")!;
        expect(document.activeElement).toBe(input);
        // An hour ahead, at the soonest five minutes ahead.
        expect(input.value).toBe("2026-12-04T09:00");
        expect(input.min).toBe("2026-12-04T08:05");
        input.value = "2026-12-24T18:30";
        input.dispatchEvent(new InputEvent("input", {bubbles: true}));
        await settle();
        document.querySelector<HTMLButtonElement>(".remind-menu-schedule")!.click();
        await settle();
        expect(app.actions.calls).toContainEqual([
            "create_reminder",
            1,
            seconds(2026, 12, 24, 18, 30),
            "",
        ]);
        app.dispose();
    });

    it("goes back from the custom time, and closes on Escape", async () => {
        const app = await render_feed();
        await open_remind_menu(app);
        option("custom").click();
        await settle();
        const input = document.querySelector<HTMLInputElement>(".remind-menu-time-input")!;
        input.value = "";
        input.dispatchEvent(new InputEvent("input", {bubbles: true}));
        await settle();
        expect(document.querySelector<HTMLButtonElement>(".remind-menu-schedule")!.disabled).toBe(
            true,
        );
        document.querySelector<HTMLButtonElement>(".remind-menu-buttons button")!.click();
        await settle();
        expect(menu_labels()).toContain("Custom time");
        press("Escape", {}, note()!);
        expect(menu()).toBeNull();
        app.dispose();
    });

    it("says when the reminder could not be scheduled", async () => {
        const app = await render_feed({
            async create_reminder() {
                await Promise.resolve();
                throw new ApiError({
                    msg: "Message not found",
                    code: "BAD_REQUEST",
                    http_status: 400,
                });
            },
        });
        await open_remind_menu(app);
        option("monday_nine_am").click();
        await settle();
        expect(document.querySelector(".message-notice")!.textContent).toBe("Message not found");
        app.dispose();
    });

    it("has no note before feature level 415, and no reminders before 399", async () => {
        const app = await render_feed();
        app.update((draft) => {
            draft.realm.zulip_feature_level = 414;
        });
        await open_remind_menu(app);
        expect(note()).toBeNull();
        expect(document.activeElement).toBe(option("today_nine_am"));
        press("Escape", {}, option("today_nine_am"));
        app.update((draft) => {
            draft.realm.zulip_feature_level = 398;
        });
        control(app, 1, "menu").click();
        await settle();
        expect(menu_labels()).not.toContain("Remind me about this");
        app.dispose();
    });
});
