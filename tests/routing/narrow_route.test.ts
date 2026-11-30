import {type Accessor, createRoot, createStore, flush} from "solid-js";
import {afterEach, describe, expect, it, vi} from "vitest";

import {
    type NarrowRoute,
    create_narrow_route,
    make_narrow_url_context,
    parse_route,
} from "../../src/routing/narrow_route.ts";
import type {AppState} from "../../src/state/types.ts";
import {make_app_state, make_channel} from "../fixtures/app_state.ts";

afterEach(() => {
    window.location.hash = "";
});

describe("make_narrow_url_context", () => {
    const context = make_narrow_url_context(make_app_state());

    it("looks up channels by id and by name, regardless of case", () => {
        expect(context.channel_name(9)).toBe("Denmark");
        expect(context.channel_name(99)).toBeUndefined();
        expect(context.channel_id_by_name("denmark")).toBe(9);
        expect(context.channel_id_by_name("Nowhere")).toBeUndefined();
    });

    it("looks up users and the current user", () => {
        expect(context.user_full_name(8)).toBe("King Hamlet");
        expect(context.user_full_name(99)).toBeUndefined();
        expect(context.current_user_id).toBe(11);
    });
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

    it("marks other views as unsupported", () => {
        expect(parse_route("#inbox", context)).toEqual({kind: "unsupported", hash: "#inbox"});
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

        window.location.hash = "#settings";
        await vi.waitFor(() => {
            flush();
            expect(route()).toEqual({kind: "unsupported", hash: "#settings"});
        });

        dispose();
        window.location.hash = "";
        await next_task();
        flush();
        expect(route()).toEqual({kind: "unsupported", hash: "#settings"});
    });

    it("resolves channel names once the channel is known", () => {
        window.location.hash = "#narrow/channel/Rome";
        const [state, set_state] = createStore(make_app_state());
        const {route, dispose} = mount_route(state);
        expect(route()).toEqual({kind: "unsupported", hash: "#narrow/channel/Rome"});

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
