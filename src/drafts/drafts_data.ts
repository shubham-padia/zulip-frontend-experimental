// The drafts list's data, as zulip/zulip's web/src/drafts.ts and
// drafts_overlay_ui.ts (Apache-2.0) build it: the drafts of the
// current conversation first, then the others, each newest first.

import type {Draft} from "../compose/compose_drafts.ts";
import type {ComposeSnapshot} from "../compose/compose_state.ts";
import {narrow_place} from "../narrow_place.ts";
import type {Narrow} from "../narrow_url.ts";
import {is_valid_user_id} from "../people.ts";
import type {AppState} from "../state/types.ts";
import {lower_same} from "../util.ts";

// The drafts view's hash, as Zulip's.
export const drafts_hash = "#drafts";

// What Zulip's current_recipient_data names: the compose box's
// recipient while it is open, else the narrow's. A channel without
// a topic matches all of the channel's drafts.
export type DraftsConversation =
    | {kind: "channel"; channel_id: number; topic: string | undefined}
    | {kind: "dm"; user_ids: number[]};

export function drafts_conversation(
    compose: Pick<ComposeSnapshot, "open" | "recipient">,
    narrow: Narrow | undefined,
): DraftsConversation | undefined {
    if (compose.open) {
        const {recipient} = compose;
        if (recipient.kind === "dm") {
            return recipient.user_ids.length > 0
                ? {kind: "dm", user_ids: [...recipient.user_ids]}
                : undefined;
        }
        return recipient.channel_id === undefined
            ? undefined
            : {kind: "channel", channel_id: recipient.channel_id, topic: recipient.topic};
    }
    const {channel_id, topic, user_ids} = narrow_place(narrow);
    if (channel_id !== undefined) {
        return {kind: "channel", channel_id, topic};
    }
    return user_ids === undefined ? undefined : {kind: "dm", user_ids: [...user_ids]};
}

// As Zulip's filter_drafts_by_compose_box_and_recipient: topics
// compare without case, and recipients in any order.
export function is_draft_in_conversation(draft: Draft, conversation: DraftsConversation): boolean {
    if (conversation.kind === "channel") {
        return (
            draft.kind === "channel" &&
            draft.channel_id === conversation.channel_id &&
            (conversation.topic === undefined || lower_same(draft.topic, conversation.topic))
        );
    }
    if (draft.kind !== "dm") {
        return false;
    }
    const user_ids = new Set(conversation.user_ids);
    return (
        new Set(draft.user_ids).size === user_ids.size &&
        draft.user_ids.every((user_id) => user_ids.has(user_id))
    );
}

export type DraftEntry = {draft_id: string; draft: Draft};

export type DraftGroups = {
    conversation: DraftEntry[];
    other: DraftEntry[];
};

export function group_drafts(
    drafts: Record<string, Draft>,
    conversation: DraftsConversation | undefined,
): DraftGroups {
    const entries = Object.entries(drafts)
        .map(([draft_id, draft]) => ({draft_id, draft}))
        .toSorted((a, b) => b.draft.updated_at - a.draft.updated_at);
    const groups: DraftGroups = {conversation: [], other: []};
    for (const entry of entries) {
        if (conversation !== undefined && is_draft_in_conversation(entry.draft, conversation)) {
            groups.conversation.push(entry);
        } else {
            groups.other.push(entry);
        }
    }
    return groups;
}

// The number of drafts to the compose box's recipient, as Zulip's
// update_compose_draft_count shows beside the box's Drafts button:
// none until the recipient is complete. A message that is being sent
// is not counted, so that the number does not change for a moment.
export function compose_draft_count(
    drafts: Record<string, Draft>,
    compose: Pick<ComposeSnapshot, "open" | "recipient">,
    can_use_empty_topic: (channel_id: number) => boolean,
): number {
    const conversation = drafts_conversation(compose, undefined);
    if (
        conversation === undefined ||
        (conversation.kind === "channel" &&
            conversation.topic === "" &&
            !can_use_empty_topic(conversation.channel_id))
    ) {
        return 0;
    }
    return Object.values(drafts).filter(
        (draft) => !draft.is_sending_saving && is_draft_in_conversation(draft, conversation),
    ).length;
}

// Where restoring a draft goes, as Zulip's restore_draft: the
// draft's topic or conversation, or nowhere new when it has none.
export function restore_narrow(
    draft: Draft,
    can_use_empty_topic: (channel_id: number) => boolean,
): Narrow | undefined {
    if (draft.kind === "channel") {
        if (
            draft.channel_id !== undefined &&
            (draft.topic !== "" || can_use_empty_topic(draft.channel_id))
        ) {
            return {kind: "topic", channel_id: draft.channel_id, topic: draft.topic};
        }
        return undefined;
    }
    return draft.user_ids.length > 0 ? {kind: "dm", user_ids: [...draft.user_ids]} : undefined;
}

// As Zulip's restore_message: direct message recipients that do not
// exist are left out.
export function restorable_user_ids(
    user_ids: number[],
    state: Pick<AppState, "users" | "user_groups">,
): number[] {
    return user_ids.filter((user_id) => is_valid_user_id(user_id, state));
}
