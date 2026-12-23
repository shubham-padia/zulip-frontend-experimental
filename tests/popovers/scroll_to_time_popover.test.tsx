import {flush} from "solid-js";
import {afterEach, beforeEach, describe, expect, it, vi} from "vitest";

import {PopoverLayer} from "../../src/popovers/popover_layer.tsx";
import {close_popover, toggle_popover} from "../../src/popovers/popover_state.ts";
import type {AppActions, AppState} from "../../src/state/types.ts";
import {make_app_state} from "../fixtures/app_state.ts";
import {make_channel_message} from "../fixtures/example_message.ts";
import {stub_popover_api} from "../fixtures/popover.ts";
import type {RenderedApp} from "../fixtures/render_with_app.tsx";
import {render_with_app} from "../fixtures/render_with_app.tsx";

let rendered: RenderedApp | undefined;
let anchor: HTMLButtonElement | undefined;

beforeEach(() => {
    stub_popover_api();
    vi.useFakeTimers({now: new Date(2026, 11, 2, 15), toFake: ["Date"]});
});

afterEach(() => {
    close_popover();
    flush();
    rendered?.dispose();
    rendered = undefined;
    anchor?.remove();
    window.location.hash = "";
    vi.useRealTimers();
});

function noon(month: number, day: number): number {
    return new Date(2026, month - 1, day, 12).getTime() / 1000;
}

// Denmark's messages 10 to 13, on November 3, 10, 20 and today.
function make_state(found_oldest: boolean): AppState {
    const state = make_app_state();
    const days: [number, number][] = [
        [10, noon(11, 3)],
        [11, noon(11, 10)],
        [12, noon(11, 20)],
        [13, noon(12, 2)],
    ];
    for (const [id, timestamp] of days) {
        state.messages[id] = make_channel_message({id, stream_id: 9, timestamp});
    }
    state.narrows["channel:9"] = {
        message_ids: days.map(([id]) => id),
        found_oldest,
        found_newest: true,
        loading: false,
        failed: false,
    };
    return state;
}

function open(state: AppState, actions: Partial<AppActions> = {}): HTMLElement {
    rendered = render_with_app(() => <PopoverLayer />, {state, actions});
    anchor = document.createElement("button");
    document.body.append(anchor);
    toggle_popover({
        kind: "scroll_to_time",
        narrow: {kind: "channel", channel_id: 9},
        timestamp: noon(11, 20),
        anchor,
        placement: "bottom-end",
    });
    flush();
    return rendered.container.querySelector<HTMLElement>(".scroll-to-time-popover")!;
}

function labels(popover: HTMLElement): string[] {
    return [...popover.querySelectorAll(".popover-menu-item-label")].map(
        (label) => label.textContent,
    );
}

function click(popover: HTMLElement, label: string): void {
    const item = [...popover.querySelectorAll<HTMLElement>(".popover-menu-item")].find(
        (candidate) => candidate.textContent === label,
    )!;
    item.click();
    flush();
}

describe("ScrollToTimePopover", () => {
    it("offers the oldest message, the loaded days and a custom date", () => {
        const popover = open(make_state(true));
        expect(popover.getAttribute("aria-label")).toBe("Scroll to");
        expect(popover.getAttribute("role")).toBe("menu");
        // Not the clicked day, nor today.
        expect(labels(popover)).toEqual(["Oldest message", "November 3", "November 10", "Custom"]);
        click(popover, "November 10");
        expect(window.location.hash).toBe("#narrow/channel/9-Denmark/near/11");
        expect(document.querySelector(".scroll-to-time-popover")).toBeNull();
    });

    it("opens at the oldest message, asking the server when it is not loaded", async () => {
        click(open(make_state(true)), "Oldest message");
        expect(window.location.hash).toBe("#narrow/channel/9-Denmark/near/10");
        rendered?.dispose();
        window.location.hash = "";

        const find_message_id = vi.fn(async () => {
            await Promise.resolve();
            return 3;
        });
        click(open(make_state(false), {find_message_id}), "Oldest message");
        await vi.waitFor(() => {
            expect(window.location.hash).toBe("#narrow/channel/9-Denmark/near/3");
        });
        expect(find_message_id).toHaveBeenCalledWith(
            {kind: "channel", channel_id: 9},
            {anchor: "oldest"},
        );
    });

    it("opens at a custom date, from the loaded messages or the server", async () => {
        const find_message_id = vi.fn(async () => {
            await Promise.resolve();
            return 2;
        });
        const popover = open(make_state(false), {find_message_id});
        click(popover, "Custom");
        const input = popover.querySelector<HTMLInputElement>("input[type='date']")!;
        expect(document.activeElement).toBe(input);
        // A menu can't hold a field.
        expect(input.closest("[role='menu']")).toBeNull();
        expect(
            popover.querySelector(".popover-menu-item")!.closest("[role='menu']"),
        ).not.toBeNull();
        expect(input.value).toBe("2026-11-20");
        expect(input.max).toBe("2026-12-31");
        input.value = "2026-11-15";
        popover.querySelector<HTMLButtonElement>("button[type='submit']")!.click();
        flush();
        expect(window.location.hash).toBe("#narrow/channel/9-Denmark/near/12");
        expect(find_message_id).not.toHaveBeenCalled();
        rendered?.dispose();
        anchor?.remove();

        const again = open(make_state(false), {find_message_id});
        click(again, "Custom");
        again.querySelector<HTMLInputElement>("input[type='date']")!.value = "2026-10-01";
        again.querySelector<HTMLButtonElement>("button[type='submit']")!.click();
        flush();
        await vi.waitFor(() => {
            expect(window.location.hash).toBe("#narrow/channel/9-Denmark/near/2");
        });
        expect(find_message_id).toHaveBeenCalledWith(
            {kind: "channel", channel_id: 9},
            {anchor: "date", date: new Date(2026, 9, 1).toISOString()},
        );
    });

    it("has no custom date on servers without the date anchor", () => {
        const state = make_state(true);
        state.realm.zulip_feature_level = 444;
        expect(labels(open(state))).not.toContain("Custom");
    });
});
