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

function button(narrow: Narrow, steps: number): HTMLAnchorElement | null {
    rendered = render_with_app(() => (
        <NavbarBackButton narrow={narrow} steps_to_view_before={steps} />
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
        const go = vi.spyOn(window.history, "go");
        const link = button({kind: "topic", channel_id: 9, topic: "lunch"}, 0)!;
        expect(link.getAttribute("aria-label")).toBe("Back");
        expect(link.getAttribute("href")).toBe("#narrow/channel/9-Denmark");
        const click = new MouseEvent("click", {bubbles: true, cancelable: true});
        link.dispatchEvent(click);
        expect(click.defaultPrevented).toBe(false);
        expect(go).not.toHaveBeenCalled();
    });

    it("goes back where the user came from in the app", () => {
        const go = vi.spyOn(window.history, "go").mockImplementation(() => undefined);
        const link = button({kind: "channel", channel_id: 9}, 2)!;
        const click = new MouseEvent("click", {bubbles: true, cancelable: true});
        link.dispatchEvent(click);
        expect(click.defaultPrevented).toBe(true);
        expect(go).toHaveBeenCalledExactlyOnceWith(-2);
    });

    it("hides in the home view, unless there is somewhere to go back to", () => {
        const state = make_app_state();
        state.user_settings.web_home_view = "all_messages";
        rendered = render_with_app(
            () => <NavbarBackButton narrow={{kind: "combined_feed"}} steps_to_view_before={0} />,
            {state},
        );
        expect(rendered.container.querySelector(".navbar-back-button")).toBeNull();
        rendered.dispose();
        rendered = render_with_app(
            () => <NavbarBackButton narrow={{kind: "combined_feed"}} steps_to_view_before={1} />,
            {state},
        );
        expect(rendered.container.querySelector(".navbar-back-button")?.getAttribute("href")).toBe(
            "#feed",
        );
    });
});
