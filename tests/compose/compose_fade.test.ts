import {describe, expect, it} from "vitest";

import {unfaded_recipient} from "../../src/compose/compose_fade.ts";
import type {ComposeRecipient} from "../../src/compose/compose_recipient.ts";
import type {ComposeSnapshot} from "../../src/compose/compose_state.ts";
import {make_app_state} from "../fixtures/app_state.ts";
import {make_channel} from "../fixtures/example_channel.ts";

const state = make_app_state();

function compose(recipient: ComposeRecipient): ComposeSnapshot {
    return {open: true, recipient, content: "", is_unedited_restored_draft: false};
}

describe("unfaded_recipient", () => {
    it("is the box's conversation while it is open", () => {
        const lunch = compose({kind: "channel", channel_id: 9, topic: " lunch "});
        expect(unfaded_recipient(lunch, false, state)).toEqual({
            kind: "channel",
            channel_id: 9,
            topic: "lunch",
        });
        expect(unfaded_recipient({...lunch, open: false}, false, state)).toBeUndefined();
        const hamlet = compose({kind: "dm", user_ids: [8, 11]});
        expect(unfaded_recipient(hamlet, false, state)).toEqual({kind: "dm", user_ids: [8]});
    });

    it("waits for a recipient", () => {
        expect(
            unfaded_recipient(compose({kind: "dm", user_ids: []}), false, state),
        ).toBeUndefined();
        for (const channel_id of [undefined, 999]) {
            const recipient = compose({kind: "channel", channel_id, topic: "lunch"});
            expect(unfaded_recipient(recipient, false, state)).toBeUndefined();
        }
    });

    it("takes an empty topic only where there is one, once chosen", () => {
        const empty = compose({kind: "channel", channel_id: 9, topic: ""});
        const with_policy = (
            topics_policy: "allow_empty_topic" | "disable_empty_topic",
        ): typeof state => ({
            ...state,
            channels: {9: make_channel({stream_id: 9, name: "Denmark", topics_policy})},
        });
        const allowed = with_policy("allow_empty_topic");
        expect(unfaded_recipient(empty, false, allowed)).toMatchObject({topic: ""});
        expect(unfaded_recipient(empty, true, allowed)).toBeUndefined();
        expect(unfaded_recipient(empty, false, with_policy("disable_empty_topic"))).toBeUndefined();
    });
});
