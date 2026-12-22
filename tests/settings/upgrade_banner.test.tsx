import {afterEach, expect, it} from "vitest";

import {UpgradeBanner} from "../../src/settings/upgrade_banner.tsx";
import {DESDEMONA, HAMLET, POLONIUS, dev_state} from "../fixtures/realm_sections.ts";
import type {RenderedApp} from "../fixtures/render_with_app.tsx";
import {render_with_app} from "../fixtures/render_with_app.tsx";

let rendered: RenderedApp | undefined;

afterEach(() => {
    rendered?.dispose();
    rendered = undefined;
});

function banner(user_id: number, fields: Record<string, unknown> = {}): HTMLElement | null {
    rendered?.dispose();
    rendered = render_with_app(() => <UpgradeBanner />, {
        state: dev_state(user_id, {
            zulip_plan_is_not_limited: false,
            realm_can_manage_billing_group: {direct_members: [DESDEMONA], direct_subgroups: []},
            realm_org_type: 20,
            ...fields,
        }),
    });
    return rendered.container.querySelector(".settings-banner");
}

function links(element: HTMLElement | null): (string | null)[][] {
    return [...element!.querySelectorAll("a")].map((link) => [
        link.textContent,
        link.getAttribute("href"),
    ]);
}

it("offers an upgrade to those who manage billing", () => {
    const upgrade = ["Upgrade", "http://localhost:9991/upgrade/"];
    expect(links(banner(DESDEMONA))).toEqual([
        upgrade,
        ["Request sponsorship", "http://localhost:9991/sponsorship/"],
    ]);
    // Zulip does not sponsor businesses.
    expect(links(banner(DESDEMONA, {realm_org_type: 10}))).toEqual([upgrade]);
});

it("only tells other users that the plan lacks something", () => {
    const element = banner(HAMLET);
    expect(element!.textContent).toBe("Available on Zulip Cloud Standard.");
    expect(element!.classList).toContain("settings-banner-neutral");
});

it("stays away from guests, and from plans that have everything", () => {
    expect(banner(POLONIUS)).toBeNull();
    expect(banner(DESDEMONA, {zulip_plan_is_not_limited: true})).toBeNull();
});
