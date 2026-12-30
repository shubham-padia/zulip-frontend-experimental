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
    // In their own channels, channels' administrators may move messages
    // too, as the server's can_move_messages_out_of_channel.
    expect(other_holders("can_move_messages_between_channels_group")?.only).toBe(
        "Only administrators and those a channel allows",
    );
    expect(other_holders("can_resolve_topics_group")?.also).toBe("Also those a channel allows");
    expect(other_holders("can_add_subscribers_group")?.also).toBe("Also administrators");
});
