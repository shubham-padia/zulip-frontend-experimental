// The feed of a topic whose messages another user moves, from the
// user's side: what they were doing goes on in the topic's new place.

import {createSignal, flush} from "solid-js";
import {afterEach, beforeEach, describe, expect, it, vi} from "vitest";

import {MessageFeed} from "../../src/message_feed/message_feed.tsx";
import type {Narrow} from "../../src/narrow_url.ts";
import {notify_messages_moved} from "../../src/state/message_moves.ts";
import {
    clean_up_feed_environment,
    control,
    narrow as lunch,
    make_state,
    row,
    settle,
    setup_feed_environment,
} from "../fixtures/message_actions_feed.tsx";
import type {RenderedApp} from "../fixtures/render_with_app.tsx";
import {render_with_app} from "../fixtures/render_with_app.tsx";

const dinner: Narrow = {kind: "topic", channel_id: 9, topic: "dinner"};

beforeEach(setup_feed_environment);
afterEach(clean_up_feed_environment);

type TopicFeed = RenderedApp & {
    // Another user renames the topic, or the user opens the new one.
    rename: () => Promise<void>;
    open_dinner: () => Promise<void>;
};

async function render_topic(): Promise<TopicFeed> {
    await import("../../src/message_feed/feed_dialogs.tsx");
    const [narrow, set_narrow] = createSignal<Narrow>(lunch);
    const app = render_with_app(() => <MessageFeed narrow={narrow()} />, {
        state: make_state(),
        actions: {get_raw_content: vi.fn().mockResolvedValue("Me")},
    });
    await settle();
    async function open_dinner(): Promise<void> {
        app.update((draft) => {
            for (const id of [1, 2]) {
                const message = draft.messages[id];
                if (message?.type === "stream") {
                    message.topic = "dinner";
                }
            }
            draft.narrows["topic:9:dinner"] = {...draft.narrows["topic:9:lunch"]!};
        });
        set_narrow(dinner);
        flush();
        await settle();
    }
    return {
        ...app,
        open_dinner,
        async rename() {
            vi.stubGlobal("location", {...window.location, replace: vi.fn(), assign: vi.fn()});
            notify_messages_moved([
                {
                    from: {stream_id: 9, topic: "lunch"},
                    to: {stream_id: 9, topic: "dinner"},
                    message_ids: [1, 2],
                    propagate_mode: "change_all",
                },
            ]);
            await open_dinner();
        },
    };
}

describe("when the topic moves", () => {
    async function open_move_dialog(app: RenderedApp): Promise<HTMLInputElement> {
        control(app, 2, "menu").click();
        await settle();
        document.querySelector<HTMLButtonElement>(".message-menu-move")!.click();
        await settle();
        const topic = document.querySelector<HTMLInputElement>(
            ".message-move-dialog .topic-input",
        )!;
        topic.value = "breakfast";
        topic.dispatchEvent(new InputEvent("input", {bubbles: true}));
        flush();
        return topic;
    }

    it("keeps an open dialog and what is typed in it", async () => {
        const app = await render_topic();
        const topic = await open_move_dialog(app);
        await app.rename();
        expect(topic.isConnected).toBe(true);
        expect(topic.value).toBe("breakfast");
        app.dispose();
    });

    it("closes the dialog when the user goes to another view", async () => {
        const app = await render_topic();
        await open_move_dialog(app);
        await app.open_dinner();
        expect(document.querySelector(".message-move-dialog")).toBeNull();
        app.dispose();
    });

    it("keeps the cursor in a message that the user edits", async () => {
        const app = await render_topic();
        control(app, 2, "edit").click();
        await settle();
        const textarea = row(app, 2).querySelector("textarea")!;
        expect(document.activeElement).toBe(textarea);
        await app.rename();
        expect(textarea.isConnected).toBe(false);
        expect(document.activeElement).toBe(row(app, 2).querySelector("textarea"));
        app.dispose();
    });

    it("does not give a message the cursor that it did not have", async () => {
        const app = await render_topic();
        control(app, 2, "edit").click();
        await settle();
        row(app, 2).querySelector("textarea")!.blur();
        await app.rename();
        expect(row(app, 2).querySelector("textarea")).not.toBeNull();
        expect(document.activeElement).toBe(document.body);
        app.dispose();
    });
});
