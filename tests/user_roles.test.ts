import {expect, it} from "vitest";

import {role_name, role_values} from "../src/user_roles.ts";

it("names the roles, in the order of role menus", () => {
    expect(role_values.map((role) => role_name(role))).toEqual([
        "Guest",
        "Member",
        "Moderator",
        "Administrator",
        "Owner",
    ]);
});
