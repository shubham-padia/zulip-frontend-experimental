import {expect, it} from "vitest";

import type {Draft} from "../../src/compose/compose_drafts.ts";
import type {ComposeSnapshot} from "../../src/compose/compose_state.ts";
import {
    compose_draft_count,
    drafts_conversation,
    group_drafts,
    restorable_user_ids,
    restore_narrow,
} from "../../src/drafts/drafts_data.ts";
import type {Narrow} from "../../src/narrow_url.ts";
import {make_app_state} from "../fixtures/app_state.ts";

function draft(fields: Partial<Draft> & Pick<Draft, "kind">, updated_at = 1000): Draft {
    const base = {content: "Hi", updated_at, is_sending_saving: false};
    return fields.kind === "dm"
        ? {...base, user_ids: [], ...fields}
        : {...base, channel_id: undefined, topic: "", ...fields};
}

type ComposeState = Pick<ComposeSnapshot, "open" | "recipient">;

const closed: ComposeState = {
    open: false,
    recipient: {kind: "channel", channel_id: undefined, topic: ""},
};

it("takes the conversation from an open compose box, else the narrow", () => {
    const narrow: Narrow = {kind: "topic", channel_id: 9, topic: "lunch"};
    expect(drafts_conversation(closed, narrow)).toEqual({
        kind: "channel",
        channel_id: 9,
        topic: "lunch",
    });
    expect(drafts_conversation(closed, {kind: "channel", channel_id: 9})).toEqual({
        kind: "channel",
        channel_id: 9,
        topic: undefined,
    });
    expect(drafts_conversation(closed, {kind: "dm", user_ids: [8]})).toEqual({
        kind: "dm",
        user_ids: [8],
    });
    // A search in a conversation counts as a view of it.
    expect(
        drafts_conversation(closed, {
            kind: "filter",
            terms: [
                {operator: "dm", operand: [8], negated: false},
                {operator: "search", operand: "soup", negated: false},
            ],
        }),
    ).toEqual({kind: "dm", user_ids: [8]});
    expect(drafts_conversation(closed, {kind: "combined_feed"})).toBeUndefined();
    expect(drafts_conversation(closed, undefined)).toBeUndefined();

    const open_dm: ComposeState = {open: true, recipient: {kind: "dm", user_ids: [12]}};
    expect(drafts_conversation(open_dm, narrow)).toEqual({kind: "dm", user_ids: [12]});
    expect(
        drafts_conversation({open: true, recipient: {kind: "dm", user_ids: []}}, narrow),
    ).toBeUndefined();
    expect(
        drafts_conversation(
            {open: true, recipient: {kind: "channel", channel_id: 10, topic: ""}},
            narrow,
        ),
    ).toEqual({kind: "channel", channel_id: 10, topic: ""});
    expect(drafts_conversation({...closed, open: true}, narrow)).toBeUndefined();
});

it("puts the conversation's drafts first, each group newest first", () => {
    const drafts = {
        old_lunch: draft({kind: "channel", channel_id: 9, topic: "Lunch"}, 1000),
        new_lunch: draft({kind: "channel", channel_id: 9, topic: "lunch"}, 3000),
        dinner: draft({kind: "channel", channel_id: 9, topic: "dinner"}, 2000),
        hamlet: draft({kind: "dm", user_ids: [8, 12]}, 4000),
        unaddressed: draft({kind: "channel"}, 5000),
    };
    const ids = (entries: {draft_id: string}[]): string[] => entries.map((entry) => entry.draft_id);

    const topic = group_drafts(drafts, {kind: "channel", channel_id: 9, topic: "LUNCH"});
    expect(ids(topic.conversation)).toEqual(["new_lunch", "old_lunch"]);
    expect(ids(topic.other)).toEqual(["unaddressed", "hamlet", "dinner"]);

    const channel = group_drafts(drafts, {kind: "channel", channel_id: 9, topic: undefined});
    expect(ids(channel.conversation)).toEqual(["new_lunch", "dinner", "old_lunch"]);

    const dm = group_drafts(drafts, {kind: "dm", user_ids: [12, 8]});
    expect(ids(dm.conversation)).toEqual(["hamlet"]);
    expect(ids(group_drafts(drafts, {kind: "dm", user_ids: [8]}).conversation)).toEqual([]);

    expect(group_drafts(drafts, undefined).conversation).toEqual([]);
});

it("counts the drafts to the compose box's recipient", () => {
    const allows_empty_topic = (channel_id: number): boolean => channel_id === 10;
    const drafts = {
        a: draft({kind: "dm", user_ids: [8]}),
        b: draft({kind: "dm", user_ids: [8]}),
        c: draft({kind: "channel", channel_id: 9, topic: "lunch"}),
        d: draft({kind: "channel", channel_id: 9, topic: ""}),
        e: draft({kind: "channel", channel_id: 10, topic: ""}),
    };
    expect(
        compose_draft_count(
            drafts,
            {open: true, recipient: {kind: "dm", user_ids: [8]}},
            allows_empty_topic,
        ),
    ).toBe(2);
    expect(
        compose_draft_count(
            drafts,
            {
                open: true,
                recipient: {kind: "channel", channel_id: 9, topic: "Lunch"},
            },
            allows_empty_topic,
        ),
    ).toBe(1);
    // A topic is needed, unless the channel allows the empty topic.
    expect(
        compose_draft_count(
            drafts,
            {open: true, recipient: {kind: "channel", channel_id: 9, topic: ""}},
            allows_empty_topic,
        ),
    ).toBe(0);
    expect(
        compose_draft_count(
            drafts,
            {open: true, recipient: {kind: "channel", channel_id: 10, topic: ""}},
            allows_empty_topic,
        ),
    ).toBe(1);
    expect(compose_draft_count(drafts, closed, allows_empty_topic)).toBe(0);
    // A message is not counted while it is being sent.
    const sending = draft({kind: "dm", user_ids: [8], is_sending_saving: true});
    expect(
        compose_draft_count(
            {...drafts, sending},
            {open: true, recipient: {kind: "dm", user_ids: [8]}},
            allows_empty_topic,
        ),
    ).toBe(2);
});

it("restores to the draft's conversation where it has one", () => {
    const can_use_empty_topic = (channel_id: number): boolean => channel_id === 10;
    expect(
        restore_narrow(
            draft({kind: "channel", channel_id: 9, topic: "lunch"}),
            can_use_empty_topic,
        ),
    ).toEqual({kind: "topic", channel_id: 9, topic: "lunch"});
    expect(
        restore_narrow(draft({kind: "channel", channel_id: 10, topic: ""}), can_use_empty_topic),
    ).toEqual({kind: "topic", channel_id: 10, topic: ""});
    expect(
        restore_narrow(draft({kind: "channel", channel_id: 9, topic: ""}), can_use_empty_topic),
    ).toBeUndefined();
    expect(restore_narrow(draft({kind: "channel"}), can_use_empty_topic)).toBeUndefined();
    expect(restore_narrow(draft({kind: "dm", user_ids: [8]}), can_use_empty_topic)).toEqual({
        kind: "dm",
        user_ids: [8],
    });
    expect(restore_narrow(draft({kind: "dm"}), can_use_empty_topic)).toBeUndefined();
    expect(restorable_user_ids([8, 999], make_app_state())).toEqual([8]);
});
