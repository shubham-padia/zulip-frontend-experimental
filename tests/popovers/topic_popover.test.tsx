import {flush} from "solid-js";
import {afterEach, beforeEach, describe, expect, it, vi} from "vitest";

import {PopoverLayer} from "../../src/popovers/popover_layer.tsx";
import {close_popover, toggle_popover} from "../../src/popovers/popover_state.ts";
import {stop_topic_move} from "../../src/popovers/topic_actions.ts";
import type {AppState} from "../../src/state/types.ts";
import {make_app_state, make_user, make_user_group} from "../fixtures/app_state.ts";
import {settle} from "../fixtures/message_actions_feed.tsx";
import {stub_popover_api} from "../fixtures/popover.ts";
import type {RenderedApp} from "../fixtures/render_with_app.tsx";
import {render_with_app} from "../fixtures/render_with_app.tsx";

let rendered: RenderedApp | undefined;
let anchor: HTMLButtonElement | undefined;

// Iago (11), the current user, is an administrator.
function make_state(): AppState {
    return make_app_state({
        current_user_id: 11,
        users: {
            8: make_user({user_id: 8, full_name: "King Hamlet"}),
            11: make_user({user_id: 11, full_name: "Iago", role: 200}),
        },
        user_groups: {
            9: make_user_group({id: 9, name: "role:nobody"}),
            11: make_user_group({id: 11, name: "role:administrators", members: [11]}),
            14: make_user_group({
                id: 14,
                name: "role:members",
                members: [8],
                direct_subgroup_ids: [11],
            }),
            15: make_user_group({id: 15, name: "role:everyone", direct_subgroup_ids: [14]}),
        },
    });
}

beforeEach(() => {
    stub_popover_api();
    // The move dialog's topic typeahead scrolls its list.
    Element.prototype.scrollIntoView = vi.fn();
});

afterEach(() => {
    close_popover();
    stop_topic_move();
    flush();
    rendered?.dispose();
    rendered = undefined;
    anchor?.remove();
    vi.unstubAllGlobals();
    document.body.replaceChildren();
});

function open_topic(topic = "lunch"): RenderedApp {
    rendered = render_with_app(() => <PopoverLayer />, {state: make_state()});
    anchor = document.createElement("button");
    document.body.append(anchor);
    toggle_popover({kind: "topic", channel_id: 9, topic, anchor, placement: "right-start"});
    flush();
    return rendered;
}

function popover(): HTMLElement | null {
    return document.querySelector(".popover-menu");
}

function labels(): string[] {
    return [...document.querySelectorAll(".popover-menu-item-label")].map(
        (label) => label.textContent,
    );
}

function item(label: string): HTMLElement {
    const found = [...document.querySelectorAll<HTMLElement>(".popover-menu-item")].find(
        (candidate) => candidate.textContent === label,
    );
    if (found === undefined) {
        throw new Error(`No item ${label}`);
    }
    return found;
}

function click(element: HTMLElement): void {
    element.click();
    flush();
}

describe("TopicPopover actions", () => {
    it("offers an administrator every action of the web app", () => {
        open_topic();
        expect(labels()).toEqual([
            "Mark all messages as unread",
            "Copy link to topic",
            "Move topic",
            "Mark as resolved",
            "Delete topic",
        ]);
    });

    it("marks the topic as unread", () => {
        const app = open_topic();
        click(item("Mark all messages as unread"));
        expect(app.actions.calls).toEqual([
            ["mark_narrow_as_unread", {kind: "topic", channel_id: 9, topic: "lunch"}],
        ]);
        expect(popover()).toBeNull();
    });

    it("resolves the topic through its newest message, and follows it", async () => {
        const replace = vi.fn();
        vi.stubGlobal("location", {
            ...window.location,
            hash: "#narrow/channel/9-Denmark/topic/lunch",
            replace,
            assign: vi.fn(),
        });
        const app = open_topic();
        click(item("Mark as resolved"));
        expect(popover()).toBeNull();
        await settle();
        expect(app.actions.calls).toEqual([
            ["get_topic_message_id", 9, "lunch"],
            ["toggle_topic_resolved", 1, "lunch"],
        ]);
        expect(replace).toHaveBeenCalledWith("#narrow/channel/9-Denmark/topic/.E2.9C.94.20lunch");
    });

    it("unresolves a resolved topic, leaving other views alone", async () => {
        const replace = vi.fn();
        vi.stubGlobal("location", {...window.location, hash: "#inbox", replace});
        const app = open_topic("✔ lunch");
        click(item("Mark as unresolved"));
        await settle();
        expect(app.actions.calls).toContainEqual(["toggle_topic_resolved", 1, "✔ lunch"]);
        expect(replace).not.toHaveBeenCalled();
    });

    it("asks before deleting the topic", async () => {
        const app = open_topic();
        click(item("Delete topic"));
        expect(popover()?.querySelector(".popover-menu-confirm-question")?.textContent).toBe(
            "Are you sure you want to permanently delete lunch?",
        );
        expect(app.actions.calls).toEqual([]);
        click(item("Cancel"));
        expect(labels()).toContain("Delete topic");
        click(item("Delete topic"));
        click(item("Delete"));
        await settle();
        expect(popover()).toBeNull();
        expect(app.actions.calls).toEqual([["delete_topic", 9, "lunch"]]);
    });

    it("moves the whole topic from a dialog", async () => {
        const app = open_topic();
        click(item("Move topic"));
        expect(popover()).toBeNull();
        const dialog = document.querySelector(".message-move-dialog")!;
        expect(dialog.querySelector(".message-move-title")?.textContent).toBe(
            "Move #Denmark › lunch",
        );
        expect(dialog.querySelector(".message-move-select")).toBeNull();
        const input = dialog.querySelector<HTMLInputElement>(":scope input")!;
        input.value = "dinner";
        input.dispatchEvent(new Event("input", {bubbles: true}));
        await settle();
        click(dialog.querySelector<HTMLButtonElement>(".message-move-confirm")!);
        await settle();
        expect(app.actions.calls).toEqual([
            // The dialog, and its topic typeahead, load the channel's
            // topics.
            ["load_channel_topics", 9],
            ["load_channel_topics", 9],
            ["get_topic_message_id", 9, "lunch"],
            [
                "move_messages",
                1,
                {
                    topic: "dinner",
                    stream_id: undefined,
                    propagate_mode: "change_all",
                    send_notification_to_old_thread: false,
                    send_notification_to_new_thread: true,
                },
            ],
        ]);
        expect(document.querySelector(".message-move-dialog")).toBeNull();
    });
});
