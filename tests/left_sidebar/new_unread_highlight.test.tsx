import {afterEach, describe, expect, it} from "vitest";

import {COLLAPSED_SECTIONS_KEY} from "../../src/left_sidebar/collapsed_sections.ts";
import {LeftSidebar} from "../../src/left_sidebar/left_sidebar.tsx";
import type {Narrow} from "../../src/narrow_url.ts";
import type {Message} from "../../src/state/types.ts";
import {make_app_state} from "../fixtures/app_state.ts";
import {make_channel_message, make_direct_message} from "../fixtures/example_message.ts";
import type {RenderedApp} from "../fixtures/render_with_app.tsx";
import {render_with_app} from "../fixtures/render_with_app.tsx";

let app: RenderedApp;

afterEach(() => {
    app.dispose();
    localStorage.clear();
});

// King Hamlet (8) wrote to the current user before.
function setup(narrow?: Narrow): void {
    app = render_with_app(() => <LeftSidebar narrow={narrow} hash="" />, {
        state: make_app_state({recent_dm_conversations: {"8": 5}}),
    });
}

function receive(message: Message, options: {read?: boolean; mentions_user?: boolean} = {}): void {
    app.update((draft) => {
        draft.messages[message.id] = message;
        if (options.read !== true) {
            draft.unread_message_ids[message.id] = true;
        }
        if (options.mentions_user === true) {
            draft.unread_mention_ids[message.id] = true;
        }
    });
    app.receive([message.id]);
}

function highlighted(): string[] {
    return [...app.container.querySelectorAll("[data-new-unread]")].map(
        (element) => element.querySelector(".row-name, .left-sidebar-title")?.textContent ?? "",
    );
}

function end_animation(name: string): void {
    const event = new Event("animationend", {bubbles: true});
    Object.defineProperty(event, "animationName", {value: name});
    app.container
        .querySelector(":scope [data-new-unread] :is(.unread-count, .left-sidebar-title)")
        ?.dispatchEvent(event);
}

describe("the highlight of a new unread message", () => {
    it("lights up the direct message conversation until it fades", () => {
        setup();
        expect(highlighted()).toEqual([]);
        receive(make_direct_message({id: 10}));
        receive(make_direct_message({id: 11}));
        expect(highlighted()).toEqual(["King Hamlet"]);
        end_animation("unread-count-pop");
        expect(highlighted()).toEqual(["King Hamlet"]);
        end_animation("new-unread-highlight");
        expect(highlighted()).toEqual([]);
    });

    it("lights up the heading while the conversation is out of sight", () => {
        localStorage.setItem(COLLAPSED_SECTIONS_KEY, JSON.stringify(["dms"]));
        setup();
        receive(make_direct_message({id: 10}));
        expect(highlighted()).toEqual(["Direct messages"]);
    });

    it("lights up the heading while the sidebar is scrolled down", () => {
        setup();
        const scroller = app.container.querySelector(".left-sidebar-scroll");
        if (scroller !== null) {
            scroller.scrollTop = 40;
        }
        receive(make_direct_message({id: 10}));
        expect(highlighted()).toEqual(["Direct messages"]);
    });

    it("leaves the conversation that the user is in alone", () => {
        setup({kind: "dm", user_ids: [8]});
        receive(make_direct_message({id: 10}));
        expect(highlighted()).toEqual([]);
    });

    it("lights up the mentions view for a mention", () => {
        setup();
        receive(make_channel_message({id: 10}), {mentions_user: true});
        expect(highlighted()).toEqual(["Mentions"]);
    });

    it("ignores read messages and other channel messages", () => {
        setup();
        receive(make_direct_message({id: 10}), {read: true});
        receive(make_channel_message({id: 11}));
        expect(highlighted()).toEqual([]);
    });
});
