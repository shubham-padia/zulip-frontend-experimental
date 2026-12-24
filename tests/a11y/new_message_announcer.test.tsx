import {createSignal} from "solid-js";
import {afterEach, expect, it} from "vitest";

import {LiveAnnouncer, announce} from "../../src/a11y/live_announcer.tsx";
import {NewMessageAnnouncer, message_text} from "../../src/a11y/new_message_announcer.tsx";
import type {Narrow} from "../../src/narrow_url.ts";
import {make_app_state} from "../fixtures/app_state.ts";
import {make_channel_message} from "../fixtures/example_message.ts";
import {make_narrow_messages} from "../fixtures/feed_state.ts";
import {render_with_app} from "../fixtures/render_with_app.tsx";

const rendered: ReturnType<typeof render_with_app>[] = [];

afterEach(() => {
    for (const app of rendered.splice(0)) {
        app.dispose();
    }
});

const lunch: Narrow = {kind: "topic", channel_id: 9, topic: "lunch"};
const dinner: Narrow = {kind: "topic", channel_id: 9, topic: "dinner"};

function announced(container: HTMLElement): string[] {
    return [...container.querySelectorAll(".live-announcer-text")].map(
        (element) => element.textContent,
    );
}

function render(narrow: () => Narrow): ReturnType<typeof render_with_app> {
    const state = make_app_state({
        current_user_id: 11,
        messages: {
            1: make_channel_message({id: 1, sender_id: 8, sender_full_name: "King Hamlet"}),
        },
        narrows: {"topic:9:lunch": make_narrow_messages({message_ids: [1]})},
    });
    const app = render_with_app(
        () => (
            <>
                <NewMessageAnnouncer narrow={narrow()} />
                <LiveAnnouncer />
            </>
        ),
        {state},
    );
    rendered.push(app);
    return app;
}

it("announces new messages from others in the narrow", () => {
    const app = render(() => lunch);
    const region = app.container.querySelector(".live-announcer");
    expect(region?.getAttribute("aria-live")).toBe("polite");
    // What was there when the narrow opened is not announced.
    expect(announced(app.container)).toEqual([]);

    app.update((draft) => {
        draft.messages[2] = make_channel_message({
            id: 2,
            sender_id: 12,
            sender_full_name: "Othello",
            content: "<p>Fish  <strong>tonight</strong>?</p>",
        });
        draft.messages[3] = make_channel_message({
            id: 3,
            sender_id: 8,
            sender_full_name: "King Hamlet",
            content: "<p>Yes.</p>",
        });
        draft.narrows["topic:9:lunch"]!.message_ids.push(2, 3);
    });
    expect(announced(app.container)).toEqual(["Othello: Fish tonight?", "King Hamlet: Yes."]);
});

it("leaves out the user's own, muted users' and older messages", () => {
    const app = render(() => lunch);
    app.update((draft) => {
        draft.muted_users[12] = 1_764_000_000;
        draft.messages[0] = make_channel_message({id: 0, sender_id: 8});
        draft.messages[4] = make_channel_message({id: 4, sender_id: 11});
        draft.messages[4.01] = make_channel_message({id: 4.01, sender_id: 8});
        draft.messages[5] = make_channel_message({id: 5, sender_id: 12});
        draft.narrows["topic:9:lunch"]!.message_ids = [0, 1, 4, 4.01, 5];
    });
    expect(announced(app.container)).toEqual([]);
});

it("announces nothing while a narrow loads its messages", () => {
    const [narrow, set_narrow] = createSignal(lunch);
    const app = render(narrow);
    app.update((draft) => {
        draft.narrows["topic:9:dinner"] = make_narrow_messages({
            found_newest: false,
            loading: true,
        });
    });
    set_narrow(dinner);
    app.update((draft) => {
        draft.messages[6] = make_channel_message({id: 6, sender_id: 8, topic: "dinner"});
        draft.narrows["topic:9:dinner"] = make_narrow_messages({message_ids: [6]});
    });
    expect(announced(app.container)).toEqual([]);
});

it("keeps the last few announcements", () => {
    const app = render(() => lunch);
    for (const text of ["a", "b", "c", "d", "e", "f"]) {
        announce(text);
    }
    app.update(() => undefined);
    expect(announced(app.container)).toEqual(["b", "c", "d", "e", "f"]);
});

it("reads messages as plain, shortened text", () => {
    expect(message_text("<p>Hi <img src=x onerror=alert(1)> there</p>")).toBe("Hi there");
    expect(message_text(`<p>${"word ".repeat(100)}</p>`)).toHaveLength(301);
});
