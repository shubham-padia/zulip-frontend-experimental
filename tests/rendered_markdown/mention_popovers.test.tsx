import {flush} from "solid-js";
import {afterEach, expect, it} from "vitest";

import {close_popover, open_popover} from "../../src/popovers/popover_state.ts";
import {make_app_state} from "../fixtures/app_state.ts";
import {make_user_group} from "../fixtures/example_group.ts";
import {render_content} from "../fixtures/render_content.tsx";

afterEach(() => {
    close_popover();
    document.body.replaceChildren();
});

it("highlights a group mention while the user is in the group, through subgroups too", () => {
    const app = render_content(
        '<p><span class="user-group-mention" data-user-group-id="5">@support</span></p>',
        {
            state: make_app_state({
                user_groups: {
                    5: make_user_group({id: 5, name: "support", direct_subgroup_ids: [6]}),
                    6: make_user_group({id: 6, name: "tier two", members: [11]}),
                },
            }),
        },
    );
    const mention = (): Element => app.container.querySelector(".user-group-mention")!;
    expect(mention().classList.contains("user-mention-me")).toBe(true);

    app.update((state) => {
        state.user_groups[6]!.members = [];
        state.user_groups[5]!.name = "helpers";
    });
    expect(mention().classList.contains("user-mention-me")).toBe(false);
    expect(mention().textContent).toBe("@helpers");
    app.dispose();
});

it("shows system groups by their display names", () => {
    const app = render_content(
        '<p><span class="user-group-mention" data-user-group-id="2">@role:members</span></p>',
        {state: make_app_state({user_groups: {2: make_user_group({id: 2, name: "role:members"})}})},
    );
    expect(app.container.textContent).toBe("@Everyone except guests");
    app.dispose();
});

it("marks mentions of guests while the organization asks to", () => {
    const state = make_app_state();
    state.users[8]!.is_guest = true;
    const app = render_content(
        '<p><span class="user-mention" data-user-id="8">@King Hamlet</span> <span class="user-mention silent" data-user-id="8">King Hamlet</span></p>',
        {state},
    );
    expect(app.container.textContent).toBe("@King Hamlet (guest) King Hamlet (guest)");
    app.update((draft) => {
        draft.realm.realm_enable_guest_user_indicator = false;
    });
    expect(app.container.textContent).toBe("@King Hamlet King Hamlet");
    app.dispose();
});

it("opens the user card of a mentioned user, known or not, but not for a wildcard", () => {
    const app = render_content(
        '<p><span class="user-mention" data-user-id="8">@King Hamlet</span> <span class="user-mention" data-user-id="*">@all</span> <span class="user-mention" data-user-id="404">@Gone</span></p>',
    );
    const mentions = app.container.querySelectorAll<HTMLElement>(".user-mention");
    mentions[1]!.click();
    flush();
    expect(open_popover()).toBeUndefined();
    // A user the client does not know gets the "Unknown user" card.
    mentions[2]!.click();
    flush();
    expect(open_popover()).toMatchObject({kind: "user_card", user_id: 404});
    mentions[2]!.click();
    flush();
    expect(open_popover()).toBeUndefined();
    mentions[0]!.click();
    flush();
    expect(open_popover()).toMatchObject({kind: "user_card", user_id: 8, anchor: mentions[0]});
    mentions[0]!.click();
    flush();
    expect(open_popover()).toBeUndefined();
    app.dispose();
});
