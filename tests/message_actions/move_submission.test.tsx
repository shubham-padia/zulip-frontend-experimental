import {flush} from "solid-js";
import {afterEach, expect, it, vi} from "vitest";

import {ApiError} from "../../src/api/client.ts";
import {create_move_submission} from "../../src/message_actions/move_submission.ts";
import type {AppActions, MessageMove} from "../../src/state/types.ts";
import type {RenderedApp} from "../fixtures/render_with_app.tsx";
import {render_with_app} from "../fixtures/render_with_app.tsx";

const move: MessageMove = {
    topic: "brunch",
    stream_id: 9,
    propagate_mode: "change_all",
    send_notification_to_old_thread: false,
    send_notification_to_new_thread: true,
};

let app: RenderedApp;

afterEach(() => {
    app.dispose();
});

function setup(
    message_id: number | undefined,
    actions: Partial<AppActions> = {},
): {submission: ReturnType<typeof create_move_submission>; on_moved: ReturnType<typeof vi.fn>} {
    const on_moved = vi.fn();
    let submission: ReturnType<typeof create_move_submission> | undefined;
    app = render_with_app(
        () => {
            submission = create_move_submission({
                from: {stream_id: 9, topic: "lunch"},
                message_id,
                on_moved,
            });
            return null;
        },
        {actions},
    );
    return {submission: submission!, on_moved};
}

function too_old(): ApiError {
    return new ApiError({
        msg: "You only have permission to move the 2/5 most recent messages in this topic.",
        code: "MOVE_MESSAGES_TIME_LIMIT_EXCEEDED",
        http_status: 400,
        body: {
            first_message_id_allowed_to_move: 33,
            total_messages_in_topic: 5,
            total_messages_allowed_to_move: 2,
        },
    });
}

it("moves the message, or the topic's newest one", async () => {
    const {submission, on_moved} = setup(30);
    await submission.submit_move(move);
    expect(app.actions.calls).toEqual([["move_messages", 30, move]]);
    expect(on_moved).toHaveBeenCalledExactlyOnceWith(move);
    app.dispose();

    const get_topic_message_id = vi.fn(async () => {
        await Promise.resolve();
        return 34;
    });
    const topic = setup(undefined, {get_topic_message_id});
    await topic.submission.submit_move(move);
    expect(get_topic_message_id).toHaveBeenCalledWith(9, "lunch");
    expect(app.actions.calls).toEqual([["move_messages", 34, move]]);
});

it("tells why it could not move", async () => {
    const {submission, on_moved} = setup(30, {
        async move_messages() {
            await Promise.resolve();
            throw new Error("offline");
        },
    });
    await submission.submit_move(move);
    flush();
    expect(submission.error()).toBe("Could not move the messages.");
    expect(submission.saving()).toBe(false);
    expect(on_moved).not.toHaveBeenCalled();
});

it("tells when the topic cannot be read, or is empty", async () => {
    let reply = async (): Promise<number | undefined> => {
        await Promise.resolve();
        throw new Error("offline");
    };
    const {submission} = setup(undefined, {get_topic_message_id: async () => reply()});
    await submission.submit_move(move);
    flush();
    expect(submission.error()).toBe("Error moving topic");
    expect(submission.saving()).toBe(false);
    reply = async () => {
        await Promise.resolve();
        return undefined;
    };
    await submission.submit_move(move);
    flush();
    expect(submission.error()).toBe("There are no messages to move.");
    expect(app.actions.calls).toEqual([]);
});

it("offers to move the messages that are not too old", async () => {
    const moves: unknown[] = [];
    let refusal: Error | undefined = too_old();
    const {submission, on_moved} = setup(30, {
        async move_messages(message_id, sent) {
            await Promise.resolve();
            moves.push([message_id, sent.propagate_mode]);
            if (refusal !== undefined) {
                throw refusal;
            }
        },
    });
    // Nothing to confirm yet.
    await submission.confirm_partial();
    expect(moves).toEqual([]);

    await submission.submit_move(move);
    flush();
    expect(submission.error()).toBeUndefined();
    expect(submission.partial()?.limit.total_messages_allowed_to_move).toBe(2);
    // The limit moved on while the user read the question.
    await submission.confirm_partial();
    flush();
    expect(submission.error()).toMatch(/^You only have permission to move the 2\/5/);

    refusal = undefined;
    await submission.confirm_partial();
    expect(moves).toEqual([
        [30, "change_all"],
        [33, "change_later"],
        [33, "change_later"],
    ]);
    expect(on_moved).toHaveBeenCalledExactlyOnceWith({...move, propagate_mode: "change_later"});
});
