import {flush} from "solid-js";
import {afterEach, beforeAll, beforeEach, describe, expect, it, vi} from "vitest";

import {reminder_to_show} from "../../src/reminders/reminders_data.ts";
import {RemindersView} from "../../src/reminders/reminders_view.tsx";
import {use_app} from "../../src/state/app_context.ts";
import type {AppState} from "../../src/state/types.ts";
import {make_app_state} from "../fixtures/app_state.ts";
import {make_reminder} from "../fixtures/example_message.ts";
import type {RenderedApp} from "../fixtures/render_with_app.tsx";
import {render_with_app} from "../fixtures/render_with_app.tsx";

let rendered: RenderedApp | undefined;

beforeAll(() => {
    // jsdom does not lay out, so it has no scrollIntoView.
    Element.prototype.scrollIntoView = vi.fn();
});

beforeEach(() => {
    vi.useFakeTimers({toFake: ["Date", "setInterval", "clearInterval"]});
    vi.setSystemTime(new Date(2026, 11, 1, 10));
});

afterEach(() => {
    vi.useRealTimers();
    rendered?.dispose();
    rendered = undefined;
});

function seconds(year: number, month: number, day: number, hour: number): number {
    return new Date(year, month - 1, day, hour).getTime() / 1000;
}

function make_state(): AppState {
    return make_app_state({
        reminders: {
            17: make_reminder({
                reminder_id: 17,
                rendered_content: "<p>Note: <strong>reply</strong></p>",
                scheduled_delivery_timestamp: seconds(2026, 12, 2, 16),
            }),
            18: make_reminder({
                reminder_id: 18,
                rendered_content: "<p>Lunch</p>",
                scheduled_delivery_timestamp: seconds(2026, 12, 2, 9),
                failed: true,
            }),
        },
    });
}

function render_view(state = make_state()): RenderedApp {
    rendered = render_with_app(() => <RemindersView />, {state});
    return rendered;
}

function texts(container: Element, selector: string): string[] {
    return [...container.querySelectorAll(selector)].map((element) => element.textContent);
}

// The day in each card's header, with the time below it.
function send_at_texts(container: HTMLElement): string[] {
    return [...container.querySelectorAll(".scheduled-message")].map((card) =>
        texts(card, ".scheduled-message-date, .scheduled-message-time").join(" "),
    );
}

function key(element: Element, key_name: string): void {
    element.dispatchEvent(new KeyboardEvent("keydown", {key: key_name, bubbles: true}));
}

describe("RemindersView", () => {
    it("lists the reminders, the next one to be sent first", () => {
        const {container} = render_view();
        expect(texts(container, ".recipient-header-dm-label")).toEqual([
            "Notification Bot to you",
            "Notification Bot to you",
        ]);
        expect(send_at_texts(container)).toEqual(["Dec 2 9:00 AM", "Dec 2 4:00 PM"]);
        expect(texts(container, ".scheduled-message-content")).toEqual(["Lunch", "Note: reply"]);
        expect(container.querySelector(":scope [data-reminder-id='17'] strong")?.textContent).toBe(
            "reply",
        );
    });

    it("focuses the first reminder, or the one whose link was clicked", () => {
        const focused_id = (): string | null | undefined =>
            document.activeElement?.closest("[data-reminder-id]")?.getAttribute("data-reminder-id");
        render_view();
        expect(focused_id()).toBe("18");
        rendered!.dispose();
        rendered = render_with_app(
            () => {
                reminder_to_show.set(use_app().state, 17);
                return <RemindersView />;
            },
            {state: make_state()},
        );
        expect(focused_id()).toBe("17");
        // Only that time.
        expect(reminder_to_show.get(rendered.state)).toBeUndefined();
    });

    it("marks a reminder that failed to send", () => {
        const {container} = render_view();
        const failed = container.querySelectorAll(".scheduled-message-failed");
        expect(failed).toHaveLength(1);
        expect(failed[0]?.closest("[data-reminder-id='18']")).not.toBeNull();
        expect(failed[0]?.getAttribute("aria-label")).toBe(
            "This message could not be sent at the scheduled time.",
        );
    });

    it("follows the day while it is open", () => {
        const {container} = render_view();
        expect(send_at_texts(container)[0]).toBe("Dec 2 9:00 AM");
        vi.setSystemTime(new Date(2026, 11, 2, 8));
        vi.advanceTimersByTime(60_000);
        flush();
        expect(send_at_texts(container)[0]).toBe("Today 9:00 AM");
    });

    it("updates live, and says when there are none", () => {
        const {container, update} = render_view();
        update((draft) => {
            draft.reminders[19] = make_reminder({
                reminder_id: 19,
                scheduled_delivery_timestamp: seconds(2026, 12, 1, 16),
            });
        });
        expect(send_at_texts(container)).toEqual([
            "Today 4:00 PM",
            "Dec 2 9:00 AM",
            "Dec 2 4:00 PM",
        ]);
        update((draft) => {
            draft.reminders = {};
        });
        expect(container.querySelector(".reminder")).toBeNull();
        expect(texts(container, ".centered-page-title")).toEqual(["No reminders scheduled."]);
    });

    it("deletes a reminder from its button or the Delete key", () => {
        const {container, actions} = render_view();
        container
            .querySelector<HTMLButtonElement>(
                ":scope [data-reminder-id='17'] .scheduled-message-delete",
            )!
            .click();
        const first = container.querySelector(
            ":scope [data-reminder-id='18'] .scheduled-message-body",
        )!;
        key(first, "Backspace");
        expect(actions.calls).toEqual([
            ["delete_reminder", 17],
            ["delete_reminder", 18],
        ]);
    });

    it("moves the focus on from a reminder it deletes", () => {
        const {container} = render_view();
        const bodies = container.querySelectorAll<HTMLElement>(".scheduled-message-body");
        bodies[0]!.focus();
        key(bodies[0]!, "Delete");
        expect(document.activeElement).toBe(bodies[1]);
        key(bodies[1]!, "Delete");
        expect(document.activeElement).toBe(bodies[0]);
    });

    it("moves between reminders with the arrow keys", () => {
        const {container} = render_view();
        key(document.body, "ArrowDown");
        const bodies = container.querySelectorAll<HTMLElement>(".scheduled-message-body");
        expect(document.activeElement).toBe(bodies[0]);
        key(bodies[0]!, "j");
        expect(document.activeElement).toBe(bodies[1]);
        key(bodies[1]!, "ArrowUp");
        expect(document.activeElement).toBe(bodies[0]);
    });
});
