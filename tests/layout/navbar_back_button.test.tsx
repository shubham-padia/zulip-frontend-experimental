import {afterEach, describe, expect, it, vi} from "vitest";

import {NavbarBackButton, up_hash} from "../../src/layout/navbar_back_button.tsx";
import type {Narrow} from "../../src/narrow_url.ts";
import {make_app_state} from "../fixtures/app_state.ts";
import type {RenderedApp} from "../fixtures/render_with_app.tsx";
import {render_with_app} from "../fixtures/render_with_app.tsx";

let rendered: RenderedApp | undefined;

afterEach(() => {
    rendered?.dispose();
    rendered = undefined;
    vi.restoreAllMocks();
});

function button(narrow: Narrow, history_depth: number): HTMLAnchorElement | null {
    rendered = render_with_app(() => (
        <NavbarBackButton narrow={narrow} history_depth={history_depth} />
    ));
    return rendered.container.querySelector<HTMLAnchorElement>(".navbar-back-button");
}

describe("up_hash", () => {
    it("goes from a topic to its channel", () => {
        expect(up_hash({kind: "topic", channel_id: 9, topic: "lunch"}, make_app_state())).toBe(
            "#narrow/channel/9-Denmark",
        );
    });

    it("goes from other narrows to the home view", () => {
        const state = make_app_state();
        expect(up_hash({kind: "channel", channel_id: 9}, state)).toBe("#inbox");
        expect(up_hash({kind: "dm", user_ids: [5]}, state)).toBe("#inbox");
        state.user_settings.web_home_view = "recent_topics";
        expect(up_hash({kind: "starred"}, state)).toBe("#recent");
        state.user_settings.web_home_view = "all_messages";
        expect(up_hash({kind: "mentions"}, state)).toBe("#feed");
        // The home view has nothing above it.
        expect(up_hash({kind: "combined_feed"}, state)).toBeUndefined();
    });
});

describe("NavbarBackButton", () => {
    it("goes up on the first page of a visit", () => {
        const back = vi.spyOn(window.history, "back");
        const link = button({kind: "topic", channel_id: 9, topic: "lunch"}, 0)!;
        expect(link.getAttribute("aria-label")).toBe("Back");
        expect(link.getAttribute("href")).toBe("#narrow/channel/9-Denmark");
        const click = new MouseEvent("click", {bubbles: true, cancelable: true});
        link.dispatchEvent(click);
        expect(click.defaultPrevented).toBe(false);
        expect(back).not.toHaveBeenCalled();
    });

    it("goes back where the user came from in the app", () => {
        const back = vi.spyOn(window.history, "back").mockImplementation(() => undefined);
        const link = button({kind: "channel", channel_id: 9}, 2)!;
        const click = new MouseEvent("click", {bubbles: true, cancelable: true});
        link.dispatchEvent(click);
        expect(click.defaultPrevented).toBe(true);
        expect(back).toHaveBeenCalledOnce();
    });

    it("hides in the home view, unless there is somewhere to go back to", () => {
        const state = make_app_state();
        state.user_settings.web_home_view = "all_messages";
        rendered = render_with_app(
            () => <NavbarBackButton narrow={{kind: "combined_feed"}} history_depth={0} />,
            {state},
        );
        expect(rendered.container.querySelector(".navbar-back-button")).toBeNull();
        rendered.dispose();
        rendered = render_with_app(
            () => <NavbarBackButton narrow={{kind: "combined_feed"}} history_depth={1} />,
            {state},
        );
        expect(rendered.container.querySelector(".navbar-back-button")?.getAttribute("href")).toBe(
            "#feed",
        );
    });
});
