import {expect, it} from "vitest";

import {empty_narrow_banner} from "../../src/message_feed/empty_narrow.ts";
import {make_app_state, make_channel_info, make_user} from "../fixtures/app_state.ts";

const state = make_app_state({
    users: {
        ...make_app_state().users,
        13: make_user({user_id: 13, full_name: "Former employee", is_active: false}),
    },
});

it("describes empty channel narrows and the combined feed", () => {
    expect(empty_narrow_banner({kind: "combined_feed"}, state)).toEqual({
        title: "There are no messages in your combined feed.",
    });
    expect(empty_narrow_banner({kind: "channel", channel_id: 9}, state).title).toBe(
        "There are no messages here.",
    );
    expect(empty_narrow_banner({kind: "topic", channel_id: 9, topic: "x"}, state).title).toBe(
        "There are no messages here.",
    );
    expect(
        empty_narrow_banner(
            {kind: "channel", channel_id: 20},
            {...state, unsubscribed_channels: {20: make_channel_info({stream_id: 20})}},
        ).title,
    ).toBe("There are no messages here.");
    expect(empty_narrow_banner({kind: "channel", channel_id: 99}, state).title).toBe(
        "This channel doesn't exist, or you are not allowed to view it.",
    );
});

it("describes the empty mentions, starred and reactions views", () => {
    expect(empty_narrow_banner({kind: "mentions"}, state)).toEqual({
        title: "This view will show messages where you are mentioned.",
        help: "mentioned",
    });
    expect(empty_narrow_banner({kind: "starred"}, state)).toEqual({
        title: "You have no starred messages.",
        help: "starred",
    });
    expect(empty_narrow_banner({kind: "my_reactions"}, state).title).toBe(
        "None of your messages have emoji reactions yet.",
    );
});

it("describes empty direct message narrows", () => {
    const title = (user_ids: number[]): string =>
        empty_narrow_banner({kind: "dm", user_ids}, state).title;
    expect(empty_narrow_banner({kind: "dm", user_ids: [11]}, state)).toEqual({
        title: "You haven't sent yourself any notes yet!",
        description: "Use this space for personal notes, or to test out Zulip features.",
    });
    expect(title([8])).toBe("You have no direct messages with King Hamlet yet.");
    expect(title([13])).toBe("You have no direct messages with Former employee.");
    expect(title([99])).toBe("This user does not exist!");
    expect(title([8, 99])).toBe("One or more of these users do not exist!");
    expect(title([8, 12])).toBe("You have no direct messages with these users yet.");
    expect(title([8, 13])).toBe("You have no direct messages with these users.");
});

it("describes empty searches", () => {
    expect(
        empty_narrow_banner(
            {kind: "filter", terms: [{operator: "search", operand: "x", negated: false}]},
            state,
        ),
    ).toEqual({title: "No search results."});
    expect(
        empty_narrow_banner(
            {kind: "filter", terms: [{operator: "is", operand: "starred", negated: false}]},
            state,
        ).title,
    ).toBe("You have no starred messages.");
});
