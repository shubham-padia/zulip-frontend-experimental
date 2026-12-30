import {flush} from "solid-js";
import {afterEach, beforeEach, describe, expect, it, vi} from "vitest";

import {end_of_results} from "../../src/message_feed/empty_narrow.ts";
import {MessageFeed} from "../../src/message_feed/message_feed.tsx";
import type {NarrowCanonicalTerm} from "../../src/narrow_terms.ts";
import type {Narrow} from "../../src/narrow_url.ts";
import type {AppState} from "../../src/state/types.ts";
import {make_app_state} from "../fixtures/app_state.ts";
import {make_channel_message} from "../fixtures/example_message.ts";
import {make_user} from "../fixtures/example_user.ts";
import {install_fake_layout} from "../fixtures/fake_layout.ts";
import {make_feed_state} from "../fixtures/feed_state.ts";
import {render_with_app} from "../fixtures/render_with_app.tsx";
import type {RenderedApp} from "../fixtures/render_with_app.tsx";

const search_term: NarrowCanonicalTerm = {operator: "search", operand: "lunch", negated: false};
const search: Narrow = {kind: "filter", terms: [search_term]};
const combined_feed: Narrow = {kind: "combined_feed"};

describe("end_of_results", () => {
    const state = make_app_state();

    it("offers the same search in all public channels", () => {
        expect(end_of_results(search, state)).toEqual({
            kind: "search",
            expand_hash: "#narrow/channels/public/search/lunch",
        });
    });

    it("offers all public channels for the combined feed", () => {
        const notice = {kind: "combined_feed", expand_hash: "#narrow/channels/public"};
        expect(end_of_results(combined_feed, state)).toEqual(notice);
        const not_muted: Narrow = {
            kind: "filter",
            terms: [{operator: "is", operand: "muted", negated: true}],
        };
        expect(end_of_results(not_muted, state)).toEqual(notice);
    });

    it("says nothing for a view that has all of its messages", () => {
        expect(end_of_results({kind: "channel", channel_id: 9}, state)).toBeUndefined();
        expect(end_of_results({kind: "dm", user_ids: [12]}, state)).toBeUndefined();
        expect(end_of_results({kind: "starred"}, state)).toBeUndefined();
        // Spectators already see all that they may.
        expect(end_of_results(combined_feed, {...state, is_spectator: true})).toBeUndefined();
        const public_search: Narrow = {
            kind: "filter",
            terms: [{operator: "channels", operand: "public", negated: false}, search_term],
        };
        expect(end_of_results(public_search, state)).toBeUndefined();
    });
});

describe("EndOfResultsNotice", () => {
    let app: RenderedApp | undefined;

    beforeEach(() => {
        install_fake_layout();
    });

    afterEach(() => {
        app?.dispose();
        app = undefined;
        vi.unstubAllGlobals();
        document.body.replaceChildren();
    });

    async function show(narrow: Narrow, state: AppState): Promise<Element[]> {
        app = render_with_app(() => <MessageFeed narrow={narrow} />, {state});
        await new Promise((resolve) => setTimeout(resolve, 0));
        flush();
        return [...app.container.querySelectorAll(".end-of-results-notice")];
    }

    const messages = [
        make_channel_message({id: 1, topic: "lunch"}),
        make_channel_message({id: 2, topic: "dinner"}),
    ];

    it("shows once, above the oldest message", async () => {
        const notices = await show(search, make_feed_state(search, messages));
        expect(notices).toHaveLength(1);
        expect(notices[0]!.textContent).toBe(
            "End of results from your message history. Include messages in public channels sent when you weren't subscribed?Expand search",
        );
        expect(notices[0]!.parentElement!.nextElementSibling?.textContent).toContain("lunch");
        expect(
            notices[0]!.querySelector(".end-of-results-notice-action")!.getAttribute("href"),
        ).toBe("#narrow/channels/public/search/lunch");
    });

    it("speaks of the guest's own channels to a guest", async () => {
        const state = make_feed_state(combined_feed, messages);
        state.users[state.current_user_id] = make_user({
            user_id: state.current_user_id,
            is_guest: true,
        });
        const [notice] = await show(combined_feed, state);
        expect(notice!.textContent).toBe(
            "End of messages in your combined feed.View all messages in your public channels",
        );
    });

    it("waits until the oldest message is loaded", async () => {
        const state = make_feed_state(search, messages);
        for (const narrow of Object.values(state.narrows)) {
            narrow.found_oldest = false;
        }
        expect(await show(search, state)).toHaveLength(0);
    });

    it("says when the organization's plan hides older messages", async () => {
        const channel: Narrow = {kind: "channel", channel_id: 9};
        const text =
            "Some older messages are unavailable. Upgrade your organization to access your full message history.";
        const limited = {fields: {history_limited: true}};
        const [notice] = await show(channel, make_feed_state(channel, messages, limited));
        expect(notice!.textContent).toBe(text);
        expect(new URL(notice!.querySelector("a")!.href).pathname).toBe("/plans/");
        app?.dispose();
        // Even when it hides all of them.
        const notices = await show(channel, make_feed_state(channel, [], limited));
        expect(notices.map((element) => element.textContent)).toEqual([text]);
        expect(app!.container.querySelector(".centered-page")).toBeNull();
    });
});
