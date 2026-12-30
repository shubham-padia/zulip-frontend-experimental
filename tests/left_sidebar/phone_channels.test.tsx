import {createSignal, flush} from "solid-js";
import {afterEach, beforeAll, expect, it, vi} from "vitest";

import {PhoneChannels} from "../../src/left_sidebar/phone_channels.tsx";
import type {PhoneList} from "../../src/left_sidebar/phone_list.ts";
import {create_phone_list} from "../../src/left_sidebar/phone_list.ts";
import type {AppState} from "../../src/state/types.ts";
import {make_app_state} from "../fixtures/app_state.ts";
import {make_channel} from "../fixtures/example_channel.ts";
import {make_direct_message} from "../fixtures/example_message.ts";
import {render_with_app} from "../fixtures/render_with_app.tsx";

let dispose: (() => void) | undefined;

beforeAll(() => {
    // jsdom does not lay out, so it has no scrollIntoView.
    Element.prototype.scrollIntoView = vi.fn();
});

afterEach(() => {
    dispose?.();
    dispose = undefined;
    localStorage.clear();
});

const now = Math.floor(Date.now() / 1000);

function make_state(): AppState {
    return make_app_state({
        channels: {9: make_channel({stream_id: 9, name: "Denmark"})},
        messages: {
            30: make_direct_message({
                id: 30,
                sender_id: 12,
                sender_full_name: "Othello, the Moor of Venice",
                recipient_ids: [8, 11, 12],
                content: "<p>Bring the\n<strong>sketches</strong></p>",
                timestamp: now,
            }),
            20: make_direct_message({
                id: 20,
                sender_id: 11,
                sender_full_name: "Iago",
                recipient_ids: [8, 11],
                content: "<p>See you</p>",
                timestamp: now,
            }),
        },
        recent_dm_conversations: {"8,12": 30, "8": 20, "12": 10},
        unread_direct_message_counts: {"8,12": 2},
        unread_direct_messages: {29: "8,12", 30: "8,12"},
        unread_message_ids: {29: true, 30: true},
    });
}

function render_screen(state = make_state()): ReturnType<typeof render_with_app> {
    const [list, set_list] = createSignal<PhoneList>("channels");
    const app = render_with_app(
        () => <PhoneChannels narrow={undefined} hash="#inbox" list={list()} on_list={set_list} />,
        {state},
    );
    dispose = app.dispose;
    return app;
}

function conversations(container: HTMLElement): (string | null | undefined)[][] {
    return [...container.querySelectorAll(".phone-dm")].map((row) => [
        row.querySelector(".phone-row-name")?.textContent,
        row.querySelector(".phone-row-detail")?.textContent,
        row.querySelector(".unread-count")?.textContent,
    ]);
}

it("shows the channels and the direct messages, one tap apart", () => {
    const {container} = render_screen();
    const tabs = [...container.querySelectorAll<HTMLButtonElement>("[role=tab]")];
    expect(tabs.map((tab) => tab.textContent)).toEqual(["Channels", "Direct messages 2"]);
    expect(container.querySelector(".phone-channels-list[hidden]")).toBeNull();
    expect(conversations(container)).toEqual([]);

    tabs[1]!.click();
    flush();
    expect(container.querySelector(".phone-channels-list[hidden]")).not.toBeNull();
    expect(conversations(container)).toEqual([
        [
            "King Hamlet, Othello, the Moor of Venice",
            "Othello, the Moor of Venice: Bring the sketches",
            "2",
        ],
        ["King Hamlet", "You: See you", ""],
        // The app doesn't have its last message.
        ["Othello, the Moor of Venice", undefined, ""],
    ]);
    expect(container.querySelectorAll(".phone-row-time")).toHaveLength(2);
    expect(container.querySelector(".phone-dm")!.getAttribute("href")).toMatch(
        /^#narrow\/dm\/8,12/,
    );
});

it("leaves out what a muted user wrote", () => {
    const {container, update} = render_screen();
    container.querySelectorAll<HTMLButtonElement>("[role=tab]")[1]!.click();
    update((draft) => {
        draft.muted_users[12] = 1_764_000_000;
    });
    expect(conversations(container)[0]).toEqual(["King Hamlet, Muted user", undefined, "2"]);
});

it("filters the direct messages", () => {
    const {container} = render_screen();
    container.querySelectorAll<HTMLButtonElement>("[role=tab]")[1]!.click();
    flush();
    const filter = container.querySelector<HTMLInputElement>(
        "[aria-label='Filter direct messages']",
    )!;
    filter.focus();
    const type = (text: string): void => {
        filter.value = text;
        filter.dispatchEvent(new InputEvent("input", {bubbles: true}));
        flush();
    };
    type("king");
    expect(conversations(container)).toHaveLength(2);
    expect(container.querySelector(".phone-dm-highlighted")).not.toBeNull();
    type("nobody");
    expect(container.querySelector(".phone-dms-empty")!.textContent).toBe("No matches.");
});

it("has only the channels for a spectator", () => {
    const state = make_state();
    state.is_spectator = true;
    const {container} = render_screen(state);
    expect(container.querySelector("[role=tab]")).toBeNull();
    expect(container.querySelector(".channel-row")).not.toBeNull();
});

it("remembers the list that showed last", () => {
    const [list, set_list] = create_phone_list();
    expect(list()).toBe("channels");
    set_list("direct_messages");
    flush();
    expect(list()).toBe("direct_messages");
    expect(create_phone_list()[0]()).toBe("direct_messages");
});
