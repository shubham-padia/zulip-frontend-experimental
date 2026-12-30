import {expect, it} from "vitest";

import {other_holders} from "../../src/settings/realm_group_setting_labels.ts";

it("tells who else has a permission of the organization", () => {
    expect(other_holders("can_create_groups")).toBeUndefined();
    expect(other_holders("can_delete_own_message_group")?.only).toBe(
        "Only those who can delete any message",
    );
    expect(other_holders("can_create_write_only_bots_group")?.also).toBe(
        "Also those who can create any bot",
    );
    expect(other_holders("can_add_subscribers_group")?.also).toBe("Also administrators");
});
