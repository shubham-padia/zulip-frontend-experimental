import {afterEach, describe, expect, it} from "vitest";

import type {Narrow} from "../../src/narrow_url.ts";
import {ScheduledMessagesIndicator} from "../../src/scheduled_messages/scheduled_messages_indicator.tsx";
import {make_app_state} from "../fixtures/app_state.ts";
import {make_scheduled_message} from "../fixtures/example_message.ts";
import type {RenderedApp} from "../fixtures/render_with_app.tsx";
import {render_with_app} from "../fixtures/render_with_app.tsx";

let rendered: RenderedApp | undefined;

afterEach(() => {
    rendered?.dispose();
    rendered = undefined;
});

function render_indicator(narrow: Narrow): RenderedApp {
    rendered = render_with_app(() => <ScheduledMessagesIndicator narrow={narrow} />, {
        state: make_app_state({
            scheduled_messages: {
                70: make_scheduled_message({scheduled_message_id: 70, topic: "lunch"}),
                71: make_scheduled_message({
                    scheduled_message_id: 71,
                    topic: "Lunch",
                    failed: true,
                }),
                72: make_scheduled_message({
                    scheduled_message_id: 72,
                    type: "private",
                    user_ids: [8],
                }),
            },
        }),
    });
    return rendered;
}

function text(container: HTMLElement): string | undefined {
    return container.querySelector(".scheduled-messages-indicator")?.textContent;
}

describe("ScheduledMessagesIndicator", () => {
    it("counts the conversation's scheduled messages, failed ones too", () => {
        const {container} = render_indicator({kind: "topic", channel_id: 9, topic: "lunch"});
        expect(text(container)).toBe("You have 2 scheduled messages for this conversation.");
        expect(
            container
                .querySelector(":scope .scheduled-messages-indicator .text-link")
                ?.getAttribute("href"),
        ).toBe("#scheduled");
    });

    it("says 1 scheduled message, and updates live", () => {
        const {container, update} = render_indicator({kind: "dm", user_ids: [8]});
        expect(text(container)).toBe("You have 1 scheduled message for this conversation.");
        update((draft) => {
            delete draft.scheduled_messages[72];
        });
        expect(container.querySelector(".scheduled-messages-indicator")).toBeNull();
    });

    it("shows only for a conversation", () => {
        const {container} = render_indicator({kind: "channel", channel_id: 9});
        expect(container.querySelector(".scheduled-messages-indicator")).toBeNull();
    });
});
