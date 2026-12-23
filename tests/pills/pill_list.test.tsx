import {expect, it} from "vitest";

import {UserPillImage, UserPillMarks} from "../../src/pills/pill_list.tsx";
import {make_app_state} from "../fixtures/app_state.ts";
import {make_user} from "../fixtures/example_user.ts";
import {render_with_app} from "../fixtures/render_with_app.tsx";

const status_emoji = {
    emoji_name: "car",
    emoji_code: "1f697",
    reaction_type: "unicode_emoji",
} as const;

it("marks guests, bots and deactivated people, and shows the status of recipients", () => {
    const state = make_app_state({
        users: {
            21: make_user({user_id: 21, full_name: "Guest", is_guest: true}),
            22: make_user({user_id: 22, full_name: "Bot", is_bot: true}),
            23: make_user({user_id: 23, full_name: "Gone", is_active: false}),
        },
        user_status_emoji: {21: status_emoji},
    });
    state.realm.realm_enable_guest_user_indicator = true;
    const app = render_with_app(
        () => (
            <>
                <div id="guest">
                    <UserPillMarks user_id={21} />
                </div>
                <div id="recipient">
                    <UserPillMarks user_id={21} show_status />
                </div>
                <div id="bot">
                    <UserPillMarks user_id={22} />
                </div>
                <div id="gone">
                    <UserPillImage user_id={23} />
                    <UserPillMarks user_id={23} />
                </div>
                <div id="unknown">
                    <UserPillImage user_id={99} />
                    <UserPillMarks user_id={99} />
                </div>
            </>
        ),
        {state},
    );
    const find = (selector: string): Element | null => app.container.querySelector(selector);
    expect(find("#guest")!.textContent).toBe("(guest)");
    expect(find("#guest .user-status-emoji")).toBeNull();
    expect(find("#recipient .user-status-emoji")).not.toBeNull();
    expect(find('#bot [role="img"]')!.getAttribute("aria-label")).toBe("Bot");
    expect(find("#gone .pill-deactivated-icon")).not.toBeNull();
    expect(find("#gone")!.textContent).toBe("");
    expect(find("#unknown .pill-deactivated-icon")).toBeNull();
    expect(find("#unknown img")!.getAttribute("src")).toBe("/avatar/99");
    app.dispose();
});
