// @vitest-environment jsdom

import {type Accessor, createRoot, createStore, flush} from "solid-js";
import {afterEach, describe, expect, it, vi} from "vitest";

import {
    type NarrowRoute,
    create_narrow_route,
    current_route,
    parse_route,
} from "../../src/routing/narrow_route.ts";
import {make_narrow_url_context} from "../../src/state/narrow_url_context.ts";
import type {AppState} from "../../src/state/types.ts";
import {make_app_state} from "../fixtures/app_state.ts";
import {make_channel} from "../fixtures/example_channel.ts";

afterEach(() => {
    window.location.hash = "";
});

describe("parse_route", () => {
    const context = make_narrow_url_context(make_app_state());

    it("treats an empty hash as the combined feed", () => {
        expect(parse_route("", context)).toEqual({
            kind: "narrow",
            narrow: {kind: "combined_feed"},
        });
    });

    it("parses narrows", () => {
        expect(parse_route("#narrow/channel/9-Denmark/topic/lunch", context)).toEqual({
            kind: "narrow",
            narrow: {kind: "topic", channel_id: 9, topic: "lunch"},
        });
    });

    it("parses Inbox, Recent conversations and Drafts", () => {
        expect(parse_route("#inbox", context)).toEqual({kind: "inbox"});
        expect(parse_route("#recent", context)).toEqual({kind: "recent"});
        expect(parse_route("#recent_topics", context)).toEqual({kind: "recent"});
        expect(parse_route("#drafts", context)).toEqual({kind: "drafts"});
    });

    it("parses the Inbox view of one channel", () => {
        expect(parse_route("#topics/channel/9-Denmark", context)).toEqual({
            kind: "channel_topics",
            channel_id: 9,
        });
        expect(parse_route("#topics/channel/404", context)).toEqual({
            kind: "channel_topics",
            channel_id: undefined,
        });
    });

    it("parses Scheduled messages", () => {
        expect(parse_route("#scheduled", context)).toEqual({kind: "scheduled"});
        expect(parse_route("#reminders", context)).toEqual({kind: "reminders"});
    });

    it("opens links to a message at that message", () => {
        expect(parse_route("#narrow/channel/9-Denmark/topic/lunch/near/42", context)).toEqual({
            kind: "narrow",
            narrow: {kind: "topic", channel_id: 9, topic: "lunch"},
            anchor_message_id: 42,
        });
    });

    it("opens a date link as a view at that day", () => {
        expect(parse_route("#narrow/channel/9-Denmark/date/2024-01-01", context)).toEqual({
            kind: "narrow",
            narrow: {
                kind: "filter",
                terms: [
                    {operator: "channel", operand: 9, negated: false},
                    {operator: "date", operand: "2024-01-01", negated: false},
                ],
            },
        });
    });

    it("marks other views as unsupported", () => {
        expect(parse_route("#settings", context)).toEqual({kind: "unsupported", hash: "#settings"});
    });
});

describe("create_narrow_route", () => {
    function mount_route(state: AppState): {route: Accessor<NarrowRoute>; dispose: () => void} {
        const mounted = createRoot((dispose) => ({route: create_narrow_route(state), dispose}));
        flush();
        return mounted;
    }

    async function next_task(): Promise<void> {
        await new Promise((resolve) => {
            setTimeout(resolve, 0);
        });
    }

    it("follows hash changes until disposed", async () => {
        window.location.hash = "#narrow/channel/10-Verona";
        await next_task();
        const {route, dispose} = mount_route(make_app_state());
        expect(route()).toEqual({kind: "narrow", narrow: {kind: "channel", channel_id: 10}});

        window.location.hash = "#narrow/dm/8-King-Hamlet";
        await vi.waitFor(() => {
            flush();
            expect(route()).toEqual({kind: "narrow", narrow: {kind: "dm", user_ids: [8]}});
        });

        window.location.hash = "#unknown-view";
        await vi.waitFor(() => {
            flush();
            // Not a view of the app, so the home view opens.
            expect(route()).toEqual({kind: "inbox"});
        });

        window.location.hash = "#narrow/unknown/8";
        const invalid = {kind: "unsupported", hash: "#narrow/unknown/8"};
        await vi.waitFor(() => {
            flush();
            expect(route()).toEqual(invalid);
        });

        dispose();
        window.location.hash = "";
        await next_task();
        flush();
        expect(route()).toEqual(invalid);
    });

    it("keeps the view behind the settings overlay", async () => {
        window.location.hash = "#inbox";
        await next_task();
        const {route, dispose} = mount_route(make_app_state());
        window.location.hash = "#settings/preferences";
        await next_task();
        flush();
        expect(route()).toEqual({kind: "inbox"});
        window.location.hash = "#organization";
        await next_task();
        flush();
        expect(route()).toEqual({kind: "inbox"});
        dispose();
    });

    it("opens the home view for an empty hash", () => {
        const [state, set_state] = createStore(make_app_state());
        const {route, dispose} = mount_route(state);
        expect(route()).toEqual({kind: "inbox"});
        expect(current_route(state)).toEqual({kind: "inbox"});
        set_state((draft) => {
            draft.user_settings.web_home_view = "all_messages";
        });
        flush();
        expect(route()).toEqual({kind: "narrow", narrow: {kind: "combined_feed"}});
        dispose();
    });

    it("keeps the view behind the overlays, user profiles and the invite dialog", async () => {
        window.location.hash = "#narrow/dm/8-King-Hamlet";
        await next_task();
        const {route, dispose} = mount_route(make_app_state());
        window.location.hash = "#channels/all";
        await next_task();
        flush();
        expect(route()).toEqual({kind: "narrow", narrow: {kind: "dm", user_ids: [8]}});
        window.location.hash = "#streams/new";
        await next_task();
        flush();
        expect(route()).toEqual({kind: "narrow", narrow: {kind: "dm", user_ids: [8]}});
        window.location.hash = "#user/12";
        await next_task();
        flush();
        expect(route()).toEqual({kind: "narrow", narrow: {kind: "dm", user_ids: [8]}});
        window.location.hash = "#groups/24/hamletcharacters/members";
        await next_task();
        flush();
        expect(route()).toEqual({kind: "narrow", narrow: {kind: "dm", user_ids: [8]}});
        window.location.hash = "#invite";
        await next_task();
        flush();
        expect(route()).toEqual({kind: "narrow", narrow: {kind: "dm", user_ids: [8]}});
        for (const hash of ["#keyboard-shortcuts", "#about-zulip"]) {
            window.location.hash = hash;
            await next_task();
            flush();
            expect(route()).toEqual({kind: "narrow", narrow: {kind: "dm", user_ids: [8]}});
        }
        window.location.hash = "#feed";
        await vi.waitFor(() => {
            flush();
            expect(route()).toEqual({kind: "narrow", narrow: {kind: "combined_feed"}});
        });
        dispose();
    });

    it("resolves channel names once the channel is known", () => {
        window.location.hash = "#narrow/channel/Rome";
        const [state, set_state] = createStore(make_app_state());
        const {route, dispose} = mount_route(state);
        expect(route()).toEqual({kind: "narrow", narrow: {kind: "channel", channel_id: -1}});

        set_state((draft) => {
            draft.channels[20] = make_channel({stream_id: 20, name: "Rome"});
        });
        flush();
        expect(route()).toEqual({kind: "narrow", narrow: {kind: "channel", channel_id: 20}});
        dispose();
    });

    it("keeps the same route when the narrow does not change", () => {
        window.location.hash = "#narrow/channel/9-Denmark";
        const [state, set_state] = createStore(make_app_state());
        const {route, dispose} = mount_route(state);
        const first = route();

        set_state((draft) => {
            draft.channels[9]!.description = "A new description";
        });
        flush();
        expect(route()).toBe(first);
        dispose();
    });
});
