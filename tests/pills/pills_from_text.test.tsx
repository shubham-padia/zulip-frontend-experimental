import {createSignal, flush} from "solid-js";
import {beforeEach, expect, it, vi} from "vitest";

import type {MemberSelection} from "../../src/groups/browse_groups.ts";
import {GroupMemberInput} from "../../src/groups/group_member_input.tsx";
import {MemberPillInput} from "../../src/pills/member_pill_input.tsx";
import type {GroupPill} from "../../src/settings/group_pills.ts";
import {subscriber_suggestions} from "../../src/settings/group_pills.ts";
import {make_app_state} from "../fixtures/app_state.ts";
import {make_user_group} from "../fixtures/example_group.ts";
import {paste_text} from "../fixtures/paste_text.ts";
import {render_with_app} from "../fixtures/render_with_app.tsx";

const staff = make_user_group({id: 30, name: "staff", members: [8]});

beforeEach(() => {
    Element.prototype.scrollIntoView = vi.fn();
});

function press_enter(input: HTMLInputElement): void {
    input.dispatchEvent(
        new KeyboardEvent("keydown", {key: "Enter", bubbles: true, cancelable: true}),
    );
    flush();
}

it("adds pasted members of a group, and marks text that names no one on Enter", () => {
    const [selection, set_selection] = createSignal<MemberSelection>({
        user_ids: [],
        group_ids: [],
    });
    const app = render_with_app(() => (
        <GroupMemberInput
            selection={selection()}
            on_change={set_selection}
            groups={[staff]}
            allow_channels
            placeholder="Add members"
            label="Members"
        />
    ));
    const input = app.container.querySelector("input")!;
    paste_text(input, "Iago, #denmark\nstaff, Nobody");
    expect(selection()).toEqual({user_ids: [11], group_ids: [30], channel_ids: [9]});
    expect(input.value).toBe("Nobody");
    expect(input.getAttribute("aria-invalid")).toBeNull();
    press_enter(input);
    expect(input.getAttribute("aria-invalid")).toBe("true");
    app.dispose();
});

it("adds pasted subscribers, and removes one with the focus back in the input", () => {
    const [pills, set_pills] = createSignal<GroupPill[]>([]);
    const state = make_app_state({user_groups: {30: staff}});
    const app = render_with_app(
        () => (
            <MemberPillInput
                label="Add subscribers"
                placeholder="Add subscribers"
                pills={pills()}
                suggest={(query) =>
                    subscriber_suggestions(query, state, {
                        pills: pills(),
                        subscriber_ids: new Set([8]),
                        include_channels: true,
                    })
                }
                on_change={set_pills}
            />
        ),
        {state},
    );
    const input = app.container.querySelector("input")!;
    // King Hamlet is subscribed already.
    paste_text(input, "Iago, King Hamlet, staff");
    expect(pills()).toEqual([
        {type: "user", user_id: 11},
        {type: "user_group", group_id: 30},
    ]);
    expect(input.value).toBe("King Hamlet");
    press_enter(input);
    expect(input.getAttribute("aria-invalid")).toBe("true");
    app.container.querySelector<HTMLButtonElement>(".pill-remove")!.click();
    flush();
    expect(pills()).toEqual([{type: "user_group", group_id: 30}]);
    expect(document.activeElement).toBe(input);
    app.dispose();
});
