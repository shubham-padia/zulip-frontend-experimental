import {describe, expect, it} from "vitest";

import type {Submessage} from "../../src/api/server_message.ts";
import {compute_widget, create_next_idx} from "../../src/widgets/widget_data.ts";

// A message from user 8 with these submessages, as JSON, from the
// given senders.
function widget_of(
    ...submessages: [number, unknown, string?][]
): ReturnType<typeof compute_widget> {
    return compute_widget({
        sender_id: 8,
        submessages: submessages.map(
            ([sender_id, data, msg_type = "widget"], index): Submessage => ({
                id: index + 1,
                message_id: 5,
                sender_id,
                msg_type,
                content: typeof data === "string" ? data : JSON.stringify(data),
            }),
        ),
    });
}

const poll = {
    widget_type: "poll",
    extra_data: {question: "Lunch?", options: ["Pizza", "Tacos", "Pizza"]},
};

describe("compute_widget for polls", () => {
    it("starts with the poll's question and options, without duplicates", () => {
        expect(widget_of([8, poll])).toEqual({
            widget_type: "poll",
            question: "Lunch?",
            options: [
                {key: "canned,0", option: "Pizza", voter_ids: []},
                {key: "canned,1", option: "Tacos", voter_ids: []},
            ],
        });
        expect(widget_of([8, {widget_type: "poll", extra_data: null}])).toEqual({
            widget_type: "poll",
            question: "",
            options: [],
        });
    });

    it("applies votes, new options and question changes in order", () => {
        const widget = widget_of(
            [8, poll],
            [11, {type: "vote", key: "canned,0", vote: 1}],
            [12, {type: "vote", key: "canned,0", vote: 1}],
            [11, {type: "vote", key: "canned,0", vote: -1}],
            [11, {type: "vote", key: "canned,1", vote: 1}],
            [11, {type: "new_option", idx: 1, option: "Soup"}],
            [12, {type: "vote", key: "11,1", vote: 1}],
            [8, {type: "question", question: "Dinner?"}],
        );
        expect(widget).toEqual({
            widget_type: "poll",
            question: "Dinner?",
            options: [
                {key: "canned,0", option: "Pizza", voter_ids: [12]},
                {key: "canned,1", option: "Tacos", voter_ids: [11]},
                {key: "11,1", option: "Soup", voter_ids: [12]},
            ],
        });
    });

    it("ignores events that break the rules", () => {
        const widget = widget_of(
            [8, poll],
            // Only the author may change the question.
            [11, {type: "question", question: "Hijacked"}],
            [11, {type: "new_option", idx: 1001, option: "Too far"}],
            [11, {type: "new_option", idx: -1, option: "Negative"}],
            [11, {type: "new_option", idx: 2, option: "Tacos"}],
            [11, {type: "vote", key: "canned,9", vote: 1}],
            [11, {type: "vote", key: "canned,0", vote: 2}],
            [11, {type: "vote", key: "canned,0", vote: 1}, "other"],
            [11, "not json"],
            [11, {type: "unknown"}],
        );
        expect(widget).toEqual({
            widget_type: "poll",
            question: "Lunch?",
            options: [
                {key: "canned,0", option: "Pizza", voter_ids: []},
                {key: "canned,1", option: "Tacos", voter_ids: []},
            ],
        });
    });
});

const todo = {
    widget_type: "todo",
    extra_data: {task_list_title: "Chores", tasks: [{task: "Dishes", desc: "after lunch"}]},
};

describe("compute_widget for todo lists", () => {
    it("starts with the list's title and tasks", () => {
        expect(widget_of([8, todo])).toEqual({
            widget_type: "todo",
            title: "Chores",
            tasks: [{key: "0,canned", task: "Dishes", desc: "after lunch", completed: false}],
        });
        expect(widget_of([8, {widget_type: "todo", extra_data: null}])).toEqual({
            widget_type: "todo",
            title: "",
            tasks: [],
        });
    });

    it("applies new tasks, strikes and title changes", () => {
        const widget = widget_of(
            [8, todo],
            [11, {type: "new_task", key: 2, task: "Laundry", desc: "", completed: false}],
            [12, {type: "strike", key: "0,canned"}],
            [11, {type: "strike", key: "2,11"}],
            [11, {type: "strike", key: "2,11"}],
            [8, {type: "new_task_list_title", title: "Weekend"}],
        );
        expect(widget).toEqual({
            widget_type: "todo",
            title: "Weekend",
            tasks: [
                {key: "0,canned", task: "Dishes", desc: "after lunch", completed: true},
                {key: "2,11", task: "Laundry", desc: "", completed: false},
            ],
        });
    });

    it("ignores events that break the rules", () => {
        const widget = widget_of(
            [8, todo],
            [11, {type: "new_task_list_title", title: "Hijacked"}],
            [11, {type: "new_task", key: 3, task: "Dishes", desc: "", completed: false}],
            [11, {type: "new_task", key: 1001, task: "Far", desc: "", completed: false}],
            [11, {type: "new_task", key: 1.5, task: "Half", desc: "", completed: false}],
            [11, {type: "strike", key: "9,9"}],
        );
        expect(widget).toEqual({
            widget_type: "todo",
            title: "Chores",
            tasks: [{key: "0,canned", task: "Dishes", desc: "after lunch", completed: false}],
        });
    });
});

describe("compute_widget for other messages", () => {
    it("finds no widget without a valid first submessage from the sender", () => {
        expect(widget_of()).toBeUndefined();
        expect(widget_of([11, poll])).toBeUndefined();
        expect(widget_of([8, "{"])).toBeUndefined();
        expect(widget_of([8, {widget_type: "zform", extra_data: null}])).toBeUndefined();
    });
});

describe("create_next_idx", () => {
    it("follows the user's own highest index", () => {
        const poll_widget = widget_of(
            [8, poll],
            [11, {type: "new_option", idx: 4, option: "Soup"}],
            [12, {type: "new_option", idx: 9, option: "Salad"}],
        );
        expect.assert(poll_widget?.widget_type === "poll");
        expect(create_next_idx()(poll_widget, 11)).toBe(5);
        expect(create_next_idx()(poll_widget, 13)).toBe(1);
        const todo_widget = widget_of(
            [8, todo],
            [11, {type: "new_task", key: 6, task: "Laundry", desc: "", completed: false}],
        );
        expect.assert(todo_widget?.widget_type === "todo");
        expect(create_next_idx()(todo_widget, 11)).toBe(7);
        expect(create_next_idx()(todo_widget, 8)).toBe(1);
    });

    it("counts the options that the widget does not show yet", () => {
        const next_idx = create_next_idx();
        const before = widget_of([8, poll]);
        const later = widget_of([8, poll], [11, {type: "new_option", idx: 6, option: "Soup"}]);
        expect.assert(before?.widget_type === "poll" && later?.widget_type === "poll");
        expect(next_idx(before, 11)).toBe(1);
        expect(next_idx(before, 11)).toBe(2);
        expect(next_idx(later, 11)).toBe(7);
    });
});
