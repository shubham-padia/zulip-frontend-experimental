import {afterEach, beforeEach, expect, it, vi} from "vitest";

import type {ComposeRequest} from "../../src/compose/compose_state.ts";
import {compose_controller} from "../../src/compose/compose_state.ts";
import {EmptyNarrowNotice} from "../../src/message_feed/empty_narrow_help.tsx";
import type {NarrowCanonicalTerm} from "../../src/narrow_terms.ts";
import type {Narrow} from "../../src/narrow_url.ts";
import type {AppState} from "../../src/state/types.ts";
import {make_app_state} from "../fixtures/app_state.ts";
import {make_channel} from "../fixtures/example_channel.ts";
import {make_user} from "../fixtures/example_user.ts";
import {render_with_app} from "../fixtures/render_with_app.tsx";

const now = new Date("2026-12-30T04:12:00Z");

beforeEach(() => {
    vi.useFakeTimers({toFake: ["Date"], now});
});

afterEach(() => {
    vi.useRealTimers();
    window.location.hash = "";
});

function render(
    narrow: Narrow,
    overrides: Partial<AppState> = {},
): ReturnType<typeof render_with_app> & {
    text: (selector: string) => string | undefined;
    // The labels of the buttons or rows below the card.
    button_labels: () => string[];
} {
    const app = render_with_app(() => <EmptyNarrowNotice narrow={narrow} />, {
        state: make_app_state(overrides),
    });
    return {
        ...app,
        text: (selector) =>
            app.container.querySelector(selector)?.textContent.replaceAll("\u{202F}", " "),
        button_labels: () =>
            [
                ...app.container.querySelectorAll(
                    ":scope :is(.centered-page-buttons, .centered-page-steps) > *",
                ),
            ].map((action) => action.textContent),
    };
}

const people = {
    8: make_user({user_id: 8, full_name: "King Hamlet", timezone: "Asia/Tokyo"}),
    11: make_user({user_id: 11, full_name: "Iago"}),
    12: make_user({user_id: 12, full_name: "Othello"}),
    13: make_user({user_id: 13, full_name: "Former", is_active: false}),
    14: make_user({user_id: 14, full_name: "Helper", is_bot: true}),
};

it("shows whom a conversation without messages is with", () => {
    const seconds = now.getTime() / 1000;
    const presence = {
        active_timestamp: seconds,
        idle_timestamp: seconds,
        server_timestamp: seconds,
    };
    const app = render({kind: "dm", user_ids: [8]}, {users: people, presences: {8: presence}});
    expect(app.container.querySelector(".conversation-picture")).not.toBeNull();
    expect(app.text(".centered-page-title")).toBe("King Hamlet");
    expect(app.text(".empty-narrow-fact")).toBe("Member");
    expect(app.text(".empty-narrow-presence")).toBe("Active now1:12 PM local time");
    expect(app.container.querySelector(".empty-narrow-presence-active")).not.toBeNull();
    expect(app.text(".centered-page-description")).toBe(
        "You have no direct messages with King Hamlet yet.Why not start the conversation?",
    );

    const requests: ComposeRequest[] = [];
    const stop = compose_controller(app.state).handle_requests((request) => {
        requests.push(request);
    });
    app.container.querySelector<HTMLAnchorElement>(":scope .centered-page-description a")!.click();
    expect(requests).toEqual([
        {kind: "start", options: {message_type: "dm", trigger: "empty_feed_message"}},
    ]);
    stop();

    expect(app.button_labels()).toEqual(["View profile"]);
    app.container.querySelector("button")!.click();
    expect(window.location.hash).toBe("#user/8");
    app.dispose();
});

it("says nothing of the presence of those who have none", () => {
    for (const user_id of [11, 13, 14]) {
        const app = render({kind: "dm", user_ids: [user_id]}, {users: people});
        expect(app.container.querySelector(".empty-narrow-fact")).not.toBeNull();
        expect(app.container.querySelector(".empty-narrow-presence")).toBeNull();
        app.dispose();
    }
});

it("says once that a person is a guest", () => {
    const {realm} = make_app_state();
    const app = render(
        {kind: "dm", user_ids: [15]},
        {
            users: {...people, 15: make_user({user_id: 15, full_name: "Polonius", is_guest: true})},
            realm: {...realm, realm_enable_guest_user_indicator: true},
        },
    );
    expect(app.text(".centered-page-title")).toBe("Polonius");
    expect(app.text(".empty-narrow-fact")).toBe("Guest");
    app.dispose();
});

it("asks when a person was last there before it says so", async () => {
    const app = render({kind: "dm", user_ids: [8]}, {users: people});
    expect(app.text(".empty-narrow-presence-status")).toBe("Loading…");
    await vi.waitFor(() => {
        expect(app.text(".empty-narrow-presence-status")).toBe("Not active in the last year");
    });
    app.dispose();
});

it("tells only the time where the organization has no presence", () => {
    const {realm} = make_app_state();
    const app = render(
        {kind: "dm", user_ids: [8]},
        {users: people, realm: {...realm, realm_presence_disabled: true}},
    );
    expect(app.text(".empty-narrow-presence")).toBe("1:12 PM local time");
    app.dispose();
});

it("names the people of a group conversation", () => {
    const app = render({kind: "dm", user_ids: [8, 12]}, {users: people});
    expect(app.text(".centered-page-title")).toBe("King Hamlet and Othello");
    expect(app.container.querySelectorAll(".conversation-picture")).toHaveLength(2);
    expect(app.button_labels()).toEqual([]);
    app.dispose();
});

it("says why the user may not write to a person", () => {
    const nobody = {direct_members: [], direct_subgroups: []};
    const {realm} = make_app_state();
    const app = render(
        {kind: "dm", user_ids: [8]},
        {users: people, realm: {...realm, realm_direct_message_permission_group: nobody}},
    );
    expect(app.text(".centered-page-description")).toBe(
        "Direct messages are disabled in this organization.",
    );
    expect(app.button_labels()).toEqual(["View profile", "Learn more"]);
    app.dispose();
});

it("shows what a new channel is for and how many people it has", () => {
    const channel = make_channel({
        stream_id: 9,
        name: "roof garden",
        rendered_description: "<p>The garden on our <b>roof</b></p>",
        subscriber_count: 4,
    });
    const app = render({kind: "channel", channel_id: 9}, {channels: {9: channel}});
    expect(app.text(".centered-page-title")).toBe("roof garden");
    expect(
        [...app.container.querySelectorAll(".empty-narrow-fact")].map((fact) => fact.textContent),
    ).toEqual(["The garden on our roof", "4 subscribers"]);
    expect(app.text(".centered-page-description")).toBe(
        "There are no messages here.Why not start the conversation?",
    );
    expect(app.button_labels()[0]).toBe("Add subscribers");
    app.dispose();
});

const search = (operand: string): NarrowCanonicalTerm => ({
    operator: "search",
    operand,
    negated: false,
});
const in_channel = (operand: number): NarrowCanonicalTerm => ({
    operator: "channel",
    operand,
    negated: false,
});

it("shows what a search without results looked for, and how to widen it", () => {
    const app = render(
        {
            kind: "filter",
            terms: [
                search("summer party"),
                in_channel(9),
                {operator: "dm-including", operand: [8, 99], negated: true},
            ],
        },
        {users: people, channels: {9: make_channel({stream_id: 9, name: "design"})}},
    );
    expect(app.text(".centered-page-title")).toBe("No search results.");
    expect(app.text(".centered-page-description")).toBeUndefined();
    expect(
        [...app.container.querySelectorAll(".empty-narrow-term")].map((chip) => chip.textContent),
    ).toEqual(["summer party", "channel:design", "-dm-including:King HamletUnknown user"]);
    expect(app.button_labels()).toEqual([
        "Remove “-dm-including: King Hamlet, Unknown user”",
        "Search all messages for “summer party”",
    ]);
    expect(app.container.querySelector("a.next-step")!.getAttribute("href")).toBe(
        "#narrow/search/summer.20party/channel/9-design",
    );
    app.dispose();
});

it("names the filter to remove by its channel", () => {
    const channels = {9: make_channel({stream_id: 9, name: "design"})};
    for (const [channel_id, name] of [
        [9, "design"],
        [99, "Unknown channel"],
    ] as const) {
        const terms = [in_channel(channel_id), search("x")];
        const app = render({kind: "filter", terms}, {channels});
        expect(app.button_labels()).toEqual([`Remove “channel: ${name}”`]);
        app.dispose();
    }
});

it("links an empty search to the same search in all public channels", () => {
    const app = render({kind: "filter", terms: [search("lunch")]});
    expect(app.text(".centered-page-title")).toBe("No search results from your message history.");
    expect(app.button_labels()).toEqual(["Search all public channels", "Learn more"]);
    expect(
        [...app.container.querySelectorAll<HTMLAnchorElement>(":scope .centered-page-steps a")].map(
            (step) => step.href,
        ),
    ).toEqual([
        "http://localhost:3000/#narrow/channels/public/search/lunch",
        "http://localhost:9991/help/search-for-messages#search-shared-history",
    ]);
    app.dispose();
});

it("strikes out the stop words of an empty search", () => {
    const app = render({kind: "filter", terms: [search("the lunch")]});
    expect(app.text(".centered-page-description")).toBe(
        "Common words were excluded from your search:the lunch",
    );
    expect(app.text("del")).toBe("the");
    app.dispose();
});
