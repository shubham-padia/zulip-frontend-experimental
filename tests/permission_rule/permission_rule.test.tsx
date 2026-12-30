import {createSignal, flush} from "solid-js";
import {afterEach, beforeEach, expect, it, vi} from "vitest";

import type {GroupPermissionSettingConfig} from "../../src/api/register.ts";
import * as i18n from "../../src/i18n.ts";
import type {PermissionRuleProps} from "../../src/permission_rule/permission_rule.tsx";
import {PermissionRule} from "../../src/permission_rule/permission_rule.tsx";
import type {AppState, GroupSettingValue} from "../../src/state/types.ts";
import {make_user} from "../fixtures/example_user.ts";
import {paste_text} from "../fixtures/paste_text.ts";
import {
    choose_holder,
    chooser_field,
    chooser_options,
    open_chooser,
    permission_rule,
    press_in_chooser,
    rule_names,
    rule_text,
    type_in_chooser,
} from "../fixtures/permission_rule.ts";
import {stub_popover_api} from "../fixtures/popover.ts";
import {IAGO, dev_state, settle} from "../fixtures/realm_sections.ts";
import type {RenderedApp} from "../fixtures/render_with_app.tsx";
import {render_with_app} from "../fixtures/render_with_app.tsx";

// The dev server's groups: 9 nobody, 10 owners (Desdemona), 11
// administrators (Iago and the owners), 12 moderators, 14 members, 15
// everyone, 24 hamletcharacters.
const MODERATORS = 12;
const MEMBERS = 14;
const HAMLET_CHARACTERS = 24;

let rendered: RenderedApp | undefined;

beforeEach(() => {
    stub_popover_api();
});

afterEach(async () => {
    rendered?.dispose();
    rendered = undefined;
    await i18n.set_language("en");
});

const config: GroupPermissionSettingConfig = {
    allow_everyone_group: true,
    allow_internet_group: false,
    allow_nobody_group: true,
    allowed_system_groups: [],
    default_group_name: "role:everyone",
    require_system_group: false,
};

function render_rule(
    initial: GroupSettingValue,
    options: Partial<PermissionRuleProps> & {state?: AppState} = {},
): {app: RenderedApp; rule: HTMLElement; value: () => GroupSettingValue} {
    const {state = dev_state(IAGO), ...props} = options;
    const [value, set_value] = createSignal<GroupSettingValue>(initial);
    rendered = render_with_app(
        () => (
            <PermissionRule
                sentence={{defaultMessage: "{who} can create groups."}}
                label="Who can create groups"
                value={value()}
                on_change={set_value}
                config={config}
                disabled={false}
                {...props}
            />
        ),
        {state},
    );
    return {
        app: rendered,
        rule: permission_rule(rendered.container, "Who can create groups"),
        value,
    };
}

it("reads as a sentence, and counts each active person once", () => {
    const state = dev_state(IAGO);
    state.users[8]!.is_active = false;
    const {rule} = render_rule(
        // Desdemona is an administrator too, and the deactivated person 8 is
        // in the group.
        {direct_members: [9, 11], direct_subgroups: [HAMLET_CHARACTERS, 11]},
        {state},
    );
    expect(rule_text(rule)).toBe(
        "Administrators, hamletcharacters, Desdemona, and Iago can create groups. / 3 people",
    );
});

it("leaves out guests where the server lets them do nothing", () => {
    const state = dev_state(IAGO);
    const EVERYONE = 15;
    const everyone_count = (props: Partial<PermissionRuleProps>): number => {
        const {rule} = render_rule(EVERYONE, {state, ...props});
        const count = Number.parseInt(rule_text(rule).split(" / ", 2)[1]!, 10);
        rendered?.dispose();
        return count;
    };
    const guests = Object.values(state.users).filter(
        (user) => user.is_guest && user.is_active,
    ).length;
    expect(guests).toBeGreaterThan(0);
    expect(everyone_count({refuses_guests: true})).toBe(everyone_count({}) - guests);

    const {rule, value} = render_rule(EVERYONE, {
        state,
        refuses_guests: true,
        others: {only: "Only others", also: "Also others"},
    });
    // The two are the same here, so only the true one is there to choose,
    // and nobody else is left.
    expect(rule_text(rule)).toMatch(/^Everyone except guests can create groups\. \/ \d+ people$/);
    open_chooser(rule);
    expect(chooser_options(rule).slice(0, 2)).toEqual(["Everyone except guests ✓", "Moderators"]);
    type_in_chooser(rule, "hamletch");
    press_in_chooser(rule, "Enter");
    expect(value()).toEqual({direct_members: [], direct_subgroups: [MEMBERS, HAMLET_CHARACTERS]});
    rendered?.dispose();

    // A guest whom a group brings along does not count.
    const guest_id = Object.values(state.users).find((user) => user.is_guest)!.user_id;
    state.user_groups[HAMLET_CHARACTERS]!.members = [11, guest_id];
    expect(rule_text(render_rule(HAMLET_CHARACTERS, {state}).rule)).toContain("2 people");
    rendered?.dispose();
    expect(
        rule_text(
            render_rule(HAMLET_CHARACTERS, {
                state,
                config: {...config, allow_everyone_group: false},
            }).rule,
        ),
    ).toContain("1 person");
});

it("tells how many more there are after the first names", () => {
    const state = dev_state(IAGO);
    for (let id = 101; id <= 107; id += 1) {
        state.users[id] = make_user({user_id: id, full_name: `Person ${id}`});
    }
    const six = [101, 102, 103, 104, 105, 106];
    expect(
        rule_names(render_rule({direct_members: six, direct_subgroups: []}, {state}).rule),
    ).toEqual(six.map((id) => `Person ${id}`));
    rendered?.dispose();
    expect(
        rule_text(render_rule({direct_members: [...six, 107], direct_subgroups: []}, {state}).rule),
    ).toBe(
        "Person 101, Person 102, Person 103, Person 104, Person 105, and 2 more can create groups. / 7 people",
    );
});

it("names people whom the user can't see", () => {
    const {rule} = render_rule({direct_members: [999], direct_subgroups: []});
    expect(rule_names(rule)).toEqual(["Unknown user"]);
});

it("changes to another role, and takes groups and people in addition", () => {
    const {rule, value} = render_rule(MODERATORS);
    open_chooser(rule);
    expect(chooser_options(rule).slice(0, 7)).toEqual([
        "Everyone including guests",
        "Everyone except guests",
        "Moderators ✓",
        "Administrators",
        "Owners",
        "Nobody",
        "hamletcharacters",
    ]);
    // Such as the Enter that opened it, pressed once more.
    press_in_chooser(rule, "Enter");
    expect(value()).toBe(MODERATORS);
    press_in_chooser(rule, "ArrowDown");
    press_in_chooser(rule, "ArrowDown");
    press_in_chooser(rule, "Enter");
    expect(value()).toBe(MEMBERS);
    type_in_chooser(rule, "hamletch");
    press_in_chooser(rule, "Enter");
    type_in_chooser(rule, "iago");
    press_in_chooser(rule, "Enter");
    expect(value()).toEqual({direct_members: [11], direct_subgroups: [MEMBERS, HAMLET_CHARACTERS]});
    // Again takes it back.
    type_in_chooser(rule, "iago");
    press_in_chooser(rule, "Enter");
    expect(value()).toEqual({direct_members: [], direct_subgroups: [MEMBERS, HAMLET_CHARACTERS]});
    type_in_chooser(rule, "nobody");
    press_in_chooser(rule, "Enter");
    expect(value()).toBe(9);
    expect(rule_text(rule)).toBe("Nobody can create groups.");
    type_in_chooser(rule, "zzz");
    expect(chooser_options(rule)).toEqual([]);
    expect(rule.textContent).toContain("No matching results");
    // A form around the rule must not be saved.
    expect(press_in_chooser(rule, "Enter").defaultPrevented).toBe(true);
});

it("keeps its order while it is open, and lists who has the permission first", () => {
    const {rule} = render_rule({direct_members: [11], direct_subgroups: [HAMLET_CHARACTERS]});
    open_chooser(rule);
    const names = chooser_options(rule);
    expect(names.slice(6, 8)).toEqual(["hamletcharacters ✓", "Iago ✓"]);
    rule.querySelectorAll<HTMLElement>('[role="option"]')[7]!.click();
    flush();
    expect(chooser_options(rule)).toEqual(names.with(7, "Iago"));
});

it("does not leave a permission to nobody where someone must have it", () => {
    const {rule, value} = render_rule(MODERATORS, {
        config: {...config, allow_nobody_group: false},
    });
    open_chooser(rule);
    expect(chooser_options(rule)).not.toContain("Nobody");
    const moderators = rule.querySelector<HTMLElement>('[role="option"][aria-checked="true"]')!;
    expect(moderators.ariaDisabled).toBe("true");
    expect(moderators.dataset["tooltip"]).toBe("Choose who else has this permission first.");
    moderators.click();
    flush();
    expect(value()).toBe(MODERATORS);
    type_in_chooser(rule, "iago");
    press_in_chooser(rule, "Enter");
    type_in_chooser(rule, "moderators");
    press_in_chooser(rule, "Enter");
    expect(value()).toEqual({direct_members: [11], direct_subgroups: []});
});

it("lists nobody after people whose names begin like it", () => {
    const state = dev_state(IAGO);
    state.users[101] = make_user({user_id: 101, full_name: "Nora"});
    const {rule, value} = render_rule(MODERATORS, {state});
    open_chooser(rule);
    type_in_chooser(rule, "no");
    expect(chooser_options(rule)[0]).toBe("Nora");
    expect(chooser_options(rule).at(-1)).toBe("Nobody");
    press_in_chooser(rule, "Enter");
    expect(value()).toEqual({direct_members: [101], direct_subgroups: [MODERATORS]});
});

it("takes nothing back with a second Enter, until something else is typed", () => {
    const {rule, value} = render_rule(9);
    open_chooser(rule);
    type_in_chooser(rule, "iago");
    press_in_chooser(rule, "Enter");
    press_in_chooser(rule, "Enter");
    expect(value()).toEqual({direct_members: [11], direct_subgroups: []});
    type_in_chooser(rule, "iago");
    press_in_chooser(rule, "Enter");
    expect(value()).toBe(9);
});

it("tells who else has the permission", () => {
    const others = {only: "Only administrators", also: "Also administrators"};
    const {rule} = render_rule(9, {others});
    expect(rule_text(rule)).toBe("Only administrators can create groups.");
    choose_holder(rule, "Owners");
    expect(rule_text(rule)).toBe("Owners can create groups. / 1 person / Also administrators");
    // Everyone has it already.
    choose_holder(rule, "Everyone including guests");
    expect(rule_text(rule)).not.toContain("Also administrators");
});

it("offers only roles, without a field, for a setting of a role", () => {
    const {rule, value} = render_rule(10, {
        config: {
            ...config,
            require_system_group: true,
            allowed_system_groups: ["role:administrators", "role:owners"],
            allow_nobody_group: false,
        },
    });
    open_chooser(rule);
    expect(chooser_field(rule)).toBeNull();
    expect(chooser_options(rule)).toEqual(["Administrators", "Owners ✓"]);
    press_in_chooser(rule, "ArrowDown");
    press_in_chooser(rule, "Enter");
    expect(value()).toBe(11);
});

it("takes a pasted list of names", () => {
    const {rule, value} = render_rule(9);
    open_chooser(rule);
    paste_text(chooser_field(rule), "hamletcharacters\nIago\nNobody at all");
    expect(value()).toEqual({direct_members: [11], direct_subgroups: [HAMLET_CHARACTERS]});
    expect(chooser_field(rule).value).toBe("Nobody at all");
    paste_text(chooser_field(rule), "Cordelia, Lear's daughter\n");
    const pasted = value();
    press_in_chooser(rule, "Enter");
    expect(value()).toEqual(pasted);
});

it("takes a pasted id, and leaves other text to the field", () => {
    const {rule, value} = render_rule(9);
    open_chooser(rule);
    paste_text(chooser_field(rule), "11,");
    expect(value()).toEqual({direct_members: [11], direct_subgroups: []});
    // Those who have the permission already, and one name to look for.
    for (const text of ["Iago, Nobody at all", "Cordelia"]) {
        const event = new Event("paste", {bubbles: true, cancelable: true});
        Object.assign(event, {clipboardData: {getData: () => text}});
        chooser_field(rule).dispatchEvent(event);
        flush();
        expect(event.defaultPrevented).toBe(false);
    }
    expect(value()).toEqual({direct_members: [11], direct_subgroups: []});
});

it("names roles from the lowest to the highest, then groups, then people", () => {
    const {rule} = render_rule({
        direct_members: [11],
        direct_subgroups: [10, HAMLET_CHARACTERS, MODERATORS],
    });
    expect(rule_names(rule)).toEqual(["Moderators", "Owners", "hamletcharacters", "Iago"]);
});

it("tells apart people of the same name by their email", () => {
    const state = dev_state(IAGO);
    state.users[101] = make_user({user_id: 101, full_name: "Sam", delivery_email: "a@zulip.com"});
    state.users[102] = make_user({user_id: 102, full_name: "Sam", delivery_email: "b@zulip.com"});
    const {rule} = render_rule(9, {state});
    open_chooser(rule);
    type_in_chooser(rule, "sam");
    expect([...rule.querySelectorAll(".chooser-email")].map((email) => email.textContent)).toEqual([
        "a@zulip.com",
        "b@zulip.com",
    ]);
});

it("opens from each name and from the button that adds, and gives the focus back", async () => {
    const {rule} = render_rule({direct_members: [11], direct_subgroups: [MODERATORS]});
    const [moderators, iago, add] = [
        ...rule.querySelectorAll<HTMLButtonElement>(":scope .permission-rule-text button"),
    ];
    expect(add!.ariaLabel).toBe("Add roles, groups or users");
    add!.click();
    await settle();
    expect([iago!.ariaExpanded, add!.ariaExpanded]).toEqual(["false", "true"]);
    press_in_chooser(rule, "Escape");
    await settle();
    iago!.click();
    await settle();
    expect(iago!.ariaExpanded).toBe("true");
    expect(moderators!.ariaExpanded).toBe("false");
    expect(document.activeElement).toBe(chooser_field(rule));
    // The name goes with the choice, and the focus to the first name.
    type_in_chooser(rule, "iago");
    press_in_chooser(rule, "Enter");
    // Esc clears the field first.
    press_in_chooser(rule, "Escape");
    await settle();
    expect(chooser_field(rule).value).toBe("");
    press_in_chooser(rule, "Escape");
    await settle();
    expect(rule.querySelector(".chooser")).toBeNull();
    expect(document.activeElement).toBe(rule.querySelector(".permission-rule-button"));
});

it("closes with a press on the sentence, or once the user may not change it", () => {
    const [disabled, set_disabled] = createSignal(false);
    const state = dev_state(IAGO);
    rendered = render_with_app(
        () => (
            <PermissionRule
                sentence={{defaultMessage: "{who} can create groups."}}
                label="Who can create groups"
                value={MODERATORS}
                on_change={vi.fn()}
                config={config}
                disabled={disabled()}
            />
        ),
        {state},
    );
    const rule = permission_rule(rendered.container, "Who can create groups");
    open_chooser(rule);
    rule.querySelector<HTMLElement>(".permission-rule-count")!.click();
    flush();
    expect(rule.querySelector(".chooser")).toBeNull();
    open_chooser(rule);
    set_disabled(true);
    flush();
    expect(rule.querySelector(".chooser")).toBeNull();
    expect(rule.querySelector("button")).toBeNull();
    expect(rule_text(rule)).toBe("Moderators can create groups. / 3 people");
});

it("shows Zulip's own label in a language without the sentence", async () => {
    await i18n.set_language("de");
    const {rule} = render_rule(MODERATORS);
    expect(rule_text(rule)).toMatch(/^Who can create groups: Moderator/);
});
