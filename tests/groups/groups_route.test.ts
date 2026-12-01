import {describe, expect, it} from "vitest";

import {group_edit_hash, parse_groups_hash} from "../../src/groups/groups_route.ts";

describe("parse_groups_hash", () => {
    it("reads the web app's group URLs", () => {
        expect(parse_groups_hash("#narrow/channel/9-Denmark")).toBeUndefined();
        expect(parse_groups_hash("#groups")).toEqual({kind: "list", tab: "your"});
        expect(parse_groups_hash("#groups/your")).toEqual({kind: "list", tab: "your"});
        expect(parse_groups_hash("#groups/all")).toEqual({kind: "list", tab: "all"});
        expect(parse_groups_hash("#groups/roles")).toEqual({kind: "list", tab: "roles"});
        expect(parse_groups_hash("#groups/new")).toEqual({kind: "new"});
        expect(parse_groups_hash("#groups/oops")).toEqual({kind: "list", tab: "your"});
        expect(parse_groups_hash("#groups/24/hamletcharacters/members")).toEqual({
            kind: "group",
            group_id: 24,
            settings_tab: "members",
        });
        expect(parse_groups_hash("#groups/24/hamletcharacters/oops")).toEqual({
            kind: "group",
            group_id: 24,
            settings_tab: "general",
        });
        expect(parse_groups_hash("#groups/24")).toEqual({
            kind: "group",
            group_id: 24,
            settings_tab: "general",
        });
    });

    it("writes a group's URL", () => {
        expect(group_edit_hash({id: 24, name: "Hamlet's people"}, "permissions")).toBe(
            "#groups/24/Hamlet.27s.20people/permissions",
        );
        expect(group_edit_hash({id: 24, name: "staff"})).toBe("#groups/24/staff/general");
    });
});
