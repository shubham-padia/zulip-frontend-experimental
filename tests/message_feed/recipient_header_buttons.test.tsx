import {flush} from "solid-js";
import {afterEach, beforeEach, describe, expect, it, vi} from "vitest";

import {RecipientHeaderButtons} from "../../src/message_feed/recipient_header_buttons.tsx";
import {close_popover, open_popover} from "../../src/popovers/popover_state.ts";
import type {AppState} from "../../src/state/types.ts";
import {
    make_app_state,
    make_channel_message,
    make_user,
    make_user_group,
} from "../fixtures/app_state.ts";
import {settle} from "../fixtures/message_actions_feed.tsx";
import type {RenderedApp} from "../fixtures/render_with_app.tsx";
import {render_with_app} from "../fixtures/render_with_app.tsx";

let write_text: ReturnType<typeof vi.fn>;

// Hamlet (8), the current user, is a member, who may resolve topics
// as on the development server.
function make_state(): AppState {
    return make_app_state({
        current_user_id: 8,
        users: {8: make_user({user_id: 8, full_name: "King Hamlet"})},
        user_groups: {
            9: make_user_group({id: 9, name: "role:nobody"}),
            14: make_user_group({id: 14, name: "role:members", members: [8]}),
            15: make_user_group({id: 15, name: "role:everyone", direct_subgroup_ids: [14]}),
        },
    });
}

beforeEach(() => {
    write_text = vi.fn(async () => {
        await Promise.resolve();
    });
    vi.stubGlobal("navigator", {...navigator, clipboard: {writeText: write_text}});
});

afterEach(() => {
    close_popover();
    vi.unstubAllGlobals();
    document.body.replaceChildren();
});

function render_buttons(topic: string, state: AppState = make_state()): RenderedApp {
    const message = make_channel_message({id: 5, stream_id: 9, topic});
    return render_with_app(() => <RecipientHeaderButtons message={message} />, {state});
}

function button(app: RenderedApp, label: string): HTMLButtonElement {
    const found = [
        ...app.container.querySelectorAll<HTMLButtonElement>(".recipient-header-button"),
    ].find((candidate) => candidate.getAttribute("aria-label") === label);
    if (found === undefined) {
        throw new Error(`No button ${label}`);
    }
    return found;
}

function button_labels(app: RenderedApp): (string | null)[] {
    return [...app.container.querySelectorAll(".recipient-header-button")].map((element) =>
        element.getAttribute("aria-label"),
    );
}

describe("RecipientHeaderButtons", () => {
    it("has Frosted's buttons, following the topic live", () => {
        const app = render_buttons("lunch");
        expect(button_labels(app)).toEqual([
            "Mark as resolved",
            "Copy link to topic",
            "Follow topic",
            "Topic actions",
        ]);
        app.update((draft) => {
            draft.user_topics[9] = {lunch: "followed"};
        });
        expect(button(app, "Unfollow topic").getAttribute("aria-pressed")).toBe("true");
    });

    it("resolves the topic through the block's first message", async () => {
        const app = render_buttons("lunch");
        button(app, "Mark as resolved").click();
        flush();
        expect(button(app, "Mark as resolved").disabled).toBe(true);
        await settle();
        expect(app.actions.calls).toEqual([["toggle_topic_resolved", 5, "lunch"]]);
        expect(button(app, "Mark as resolved").disabled).toBe(false);
    });

    it("shows a resolved topic as on, and unresolves it", async () => {
        const app = render_buttons("✔ lunch");
        const resolve = button(app, "Mark as unresolved");
        expect(resolve.classList.contains("recipient-header-button-on")).toBe(true);
        resolve.click();
        await settle();
        expect(app.actions.calls).toEqual([["toggle_topic_resolved", 5, "✔ lunch"]]);
    });

    it("never resolves general chat, nor where the user may not", () => {
        expect(button_labels(render_buttons(""))).not.toContain("Mark as resolved");
        const state = make_state();
        state.realm.realm_can_resolve_topics_group = 9;
        expect(button_labels(render_buttons("lunch", state))).not.toContain("Mark as resolved");
    });

    it("follows and unfollows the topic", () => {
        const app = render_buttons("lunch");
        button(app, "Follow topic").click();
        app.update((draft) => {
            draft.user_topics[9] = {lunch: "followed"};
        });
        button(app, "Unfollow topic").click();
        expect(app.actions.calls).toEqual([
            ["set_topic_visibility_policy", 9, "lunch", "followed"],
            ["set_topic_visibility_policy", 9, "lunch", undefined],
        ]);
    });

    it("copies a link to the topic", () => {
        const app = render_buttons("lunch");
        button(app, "Copy link to topic").click();
        expect(write_text).toHaveBeenCalledWith(
            "http://localhost:9991/#narrow/channel/9-Denmark/topic/lunch",
        );
    });

    it("opens the topic's menu", () => {
        const app = render_buttons("lunch");
        const menu = button(app, "Topic actions");
        menu.click();
        flush();
        expect(open_popover()).toMatchObject({kind: "topic", channel_id: 9, topic: "lunch"});
        expect(menu.getAttribute("aria-expanded")).toBe("true");
    });

    it("has no buttons for a channel the user is not subscribed to", () => {
        const message = make_channel_message({id: 5, stream_id: 99, topic: "lunch"});
        const app = render_with_app(() => <RecipientHeaderButtons message={message} />, {
            state: make_state(),
        });
        expect(app.container.querySelector(".recipient-header-buttons")).toBeNull();
    });
});
