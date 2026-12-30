import {flush} from "solid-js";
import {afterEach, beforeAll, beforeEach, describe, expect, it, vi} from "vitest";

import {vivid_channel_color} from "../../src/channel_color.ts";
import {compose_drafts} from "../../src/compose/compose_drafts.ts";
import {hotkey_feedback} from "../../src/hotkeys/hotkey_feedback.ts";
import {scheduled_message_editing} from "../../src/scheduled_messages/scheduled_message_editing.ts";
import {ScheduledMessagesView} from "../../src/scheduled_messages/scheduled_messages_view.tsx";
import type {AppState} from "../../src/state/types.ts";
import {make_app_state} from "../fixtures/app_state.ts";
import {make_channel, make_channel_info} from "../fixtures/example_channel.ts";
import {make_scheduled_message} from "../fixtures/example_message.ts";
import {make_user} from "../fixtures/example_user.ts";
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
        users: {
            8: make_user({user_id: 8, full_name: "King Hamlet"}),
            12: make_user({user_id: 12, full_name: "Iago"}),
        },
        channels: {9: make_channel({stream_id: 9, name: "Denmark", color: "#76ce90"})},
        scheduled_messages: {
            70: make_scheduled_message({
                scheduled_message_id: 70,
                topic: "lunch",
                content: "Pizza at **noon**",
                rendered_content: "<p>Pizza at <strong>noon</strong></p>",
                scheduled_delivery_timestamp: seconds(2026, 12, 2, 16),
            }),
            71: make_scheduled_message({
                scheduled_message_id: 71,
                type: "private",
                user_ids: [8, 12],
                rendered_content: "<p>Psst</p>",
                scheduled_delivery_timestamp: seconds(2026, 12, 2, 9),
                failed: true,
            }),
        },
    });
}

function render_view(state = make_state()): RenderedApp {
    rendered = render_with_app(() => <ScheduledMessagesView />, {state});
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

describe("ScheduledMessagesView", () => {
    it("lists the messages, the next one to be sent first", () => {
        const {container} = render_view();
        expect(texts(container, ".recipient-header")).toEqual([
            "You and Iago, King HamletDec 2",
            "DenmarklunchDec 2",
        ]);
        expect(send_at_texts(container)).toEqual(["Dec 2 9:00 AM", "Dec 2 4:00 PM"]);
        expect(texts(container, ".scheduled-message-content")).toEqual(["Psst", "Pizza at noon"]);
        const channel_message = container.querySelector<HTMLElement>(
            "[data-scheduled-message-id='70']",
        )!;
        const header = channel_message.querySelector<HTMLElement>(".recipient-header")!;
        expect(header.style.getPropertyValue("--color-recipient-channel")).toBe(
            vivid_channel_color("#76ce90"),
        );
        expect(channel_message.querySelector("strong")?.textContent).toBe("noon");
    });

    it("names a channel the user is not subscribed to", () => {
        const state = make_state();
        state.unsubscribed_channels[9] = make_channel_info({stream_id: 9, name: "Denmark"});
        delete state.channels[9];
        const {container} = render_view(state);
        expect(texts(container, ".recipient-header-channel-label")).toEqual(["Denmark"]);
    });

    it("marks a message that failed to send", () => {
        const {container} = render_view();
        const failed = container.querySelectorAll(".scheduled-message-failed");
        expect(failed).toHaveLength(1);
        expect(failed[0]?.closest("[data-scheduled-message-id='71']")).not.toBeNull();
        expect(failed[0]?.getAttribute("aria-label")).toBe(
            "This message could not be sent at the scheduled time.",
        );
    });

    it("names the conversation with oneself and the empty topic", () => {
        const state = make_app_state({
            channels: {9: make_channel({stream_id: 9, name: "Denmark"})},
            scheduled_messages: {
                70: make_scheduled_message({scheduled_message_id: 70, topic: ""}),
                71: make_scheduled_message({
                    scheduled_message_id: 71,
                    type: "private",
                    user_ids: [11],
                    scheduled_delivery_timestamp: 1_764_700_000,
                }),
            },
        });
        const {container} = render_view(state);
        expect(texts(container, ".recipient-header-topic")).toEqual([
            state.realm.realm_empty_topic_display_name,
        ]);
        expect(container.querySelector(".recipient-header-topic-empty")).not.toBeNull();
        expect(texts(container, ".recipient-header-dm-label")).toEqual(["You"]);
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
            const message = draft.scheduled_messages[70];
            if (message !== undefined) {
                message.scheduled_delivery_timestamp = seconds(2026, 12, 1, 16);
            }
        });
        expect(send_at_texts(container)).toEqual(["Today 4:00 PM", "Dec 2 9:00 AM"]);
        update((draft) => {
            draft.scheduled_messages = {};
        });
        expect(container.querySelector(".scheduled-message")).toBeNull();
        expect(texts(container, ".centered-page-title")).toEqual(["No scheduled messages."]);
    });

    it("deletes a message from its button", () => {
        const {container, actions} = render_view();
        container
            .querySelector<HTMLButtonElement>(
                ":scope [data-scheduled-message-id='70'] .scheduled-message-delete",
            )!
            .click();
        expect(actions.calls).toEqual([["delete_scheduled_message", 70]]);
    });

    it.each(["Backspace", "Delete"])("deletes the focused message with %s", (key_name) => {
        const {container, actions} = render_view();
        key(
            container.querySelector(
                ":scope [data-scheduled-message-id='71'] .scheduled-message-body",
            )!,
            key_name,
        );
        expect(actions.calls).toEqual([["delete_scheduled_message", 71]]);
    });

    it("moves the focus on from a message it deletes", () => {
        const {container} = render_view();
        const delete_buttons = container.querySelectorAll<HTMLButtonElement>(
            ".scheduled-message-delete",
        );
        const bodies = container.querySelectorAll<HTMLElement>(".scheduled-message-body");
        delete_buttons[0]!.focus();
        delete_buttons[0]!.click();
        expect(document.activeElement).toBe(bodies[1]);
        key(bodies[1]!, "Delete");
        expect(document.activeElement).toBe(bodies[0]);
    });

    it("moves between messages with the arrow keys", () => {
        const {container} = render_view();
        key(document.body, "ArrowDown");
        const bodies = container.querySelectorAll<HTMLElement>(".scheduled-message-body");
        expect(document.activeElement).toBe(bodies[0]);
        key(bodies[0]!, "j");
        expect(document.activeElement).toBe(bodies[1]);
        key(bodies[1]!, "ArrowUp");
        expect(document.activeElement).toBe(bodies[0]);
    });

    it("says how to edit a message", () => {
        const {container, update} = render_view();
        expect(texts(container, ".card-list-hint")).toEqual([
            "To edit or reschedule a message, click on it or press Enter.",
        ]);
        update((draft) => {
            draft.scheduled_messages = {};
        });
        expect(container.querySelector(".card-list-hint")).toBeNull();
    });

    it("opens a message from anywhere on its card but its buttons", async () => {
        const {container, state, actions} = render_view();
        const editing = scheduled_message_editing(state);
        const card = container.querySelector(":scope [data-scheduled-message-id='70']")!;
        card.querySelector<HTMLElement>(".recipient-header-topic")!.click();
        await vi.waitFor(() => {
            expect(editing.take_request()?.scheduled_message_id).toBe(70);
        });
        container
            .querySelector<HTMLElement>(
                ":scope [data-scheduled-message-id='71'] .scheduled-message-delete",
            )!
            .click();
        expect(editing.take_request()).toBeUndefined();
        expect(actions.calls).toHaveLength(2);
        window.location.hash = "";
    });

    it.each([
        // An archived channel is not in the state.
        ["the channel is archived", {}],
        [
            "the user may not post",
            {
                9: make_channel({
                    stream_id: 9,
                    can_send_message_group: {direct_members: [], direct_subgroups: []},
                }),
            },
        ],
    ])("keeps a message as a draft when %s", async (_reason, channels) => {
        const state = {...make_state(), channels};
        const {container, actions} = render_view(state);
        const drafts = compose_drafts(rendered!.state);
        container
            .querySelector<HTMLElement>(":scope [data-scheduled-message-id='70'] strong")!
            .click();
        await vi.waitFor(() => {
            expect(window.location.hash).toBe("#drafts");
        });
        expect(actions.calls).toEqual([["delete_scheduled_message", 70]]);
        expect(Object.values(drafts.get_all())).toEqual([
            expect.objectContaining({channel_id: 9, topic: "lunch", content: "Pizza at **noon**"}),
        ]);
        expect(scheduled_message_editing(rendered!.state).take_request()).toBeUndefined();
        expect(hotkey_feedback(rendered!.state).current()?.text).toBe(
            "You do not have permission to post in this channel.",
        );
        localStorage.clear();
        window.location.hash = "";
    });

    it("asks the server only once for a double click", async () => {
        const {container, actions} = render_view();
        const body = container.querySelector<HTMLElement>(
            ":scope [data-scheduled-message-id='70'] .scheduled-message-body",
        )!;
        body.click();
        body.click();
        await vi.waitFor(() => {
            expect(window.location.hash).toBe("#narrow/channel/9-Denmark/topic/lunch");
        });
        expect(actions.calls).toEqual([["delete_scheduled_message", 70]]);
        window.location.hash = "";
    });

    it("deletes a message only once for a double click, and again after a failure", async () => {
        const {container, actions} = render_view();
        const button = container.querySelector<HTMLElement>(
            ":scope [data-scheduled-message-id='70'] .scheduled-message-delete",
        )!;
        const delete_message = vi
            .spyOn(actions, "delete_scheduled_message")
            .mockRejectedValueOnce(new Error("Offline"));
        button.click();
        button.click();
        expect(delete_message).toHaveBeenCalledTimes(1);
        await vi.waitFor(() => {
            button.click();
            expect(delete_message).toHaveBeenCalledTimes(2);
        });
    });

    it("leaves the keys of a focused button alone", () => {
        const {container, actions} = render_view();
        container
            .querySelector(":scope [data-scheduled-message-id='70'] .scheduled-message-delete")!
            .dispatchEvent(new KeyboardEvent("keydown", {key: "Backspace", bubbles: true}));
        expect(actions.calls).toEqual([]);
    });

    it("unschedules a message to edit it in its conversation", async () => {
        const {container, state, actions} = render_view();
        const editing = scheduled_message_editing(state);
        const channel_body = container.querySelector<HTMLElement>(
            ":scope [data-scheduled-message-id='70'] .scheduled-message-body",
        )!;
        const click = new MouseEvent("click", {bubbles: true, cancelable: true});
        channel_body.dispatchEvent(click);
        // Otherwise it also closes the compose box, as a click beside
        // the box does.
        expect(click.defaultPrevented).toBe(true);
        // Not before the server has deleted it.
        expect(editing.take_request()).toBeUndefined();
        await vi.waitFor(() => {
            expect(window.location.hash).toBe("#narrow/channel/9-Denmark/topic/lunch");
        });
        expect(actions.calls).toContainEqual(["delete_scheduled_message", 70]);
        expect(editing.take_request()?.scheduled_message_id).toBe(70);
        const dm_body = container.querySelector<HTMLElement>(
            ":scope [data-scheduled-message-id='71'] .scheduled-message-body",
        )!;
        key(dm_body, "Enter");
        await vi.waitFor(() => {
            expect(window.location.hash).toBe("#narrow/dm/8,12-group");
        });
        expect(editing.take_request()?.scheduled_message_id).toBe(71);
        window.location.hash = "";
    });
});
