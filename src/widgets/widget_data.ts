// The state of a message's widget, a poll or a todo list, computed
// from its submessages. Adapted from zulip/zulip's
// web/src/submessage.ts, poll_data.ts, todo_data.ts and
// zform_data.ts (Apache-2.0).
//
// The first submessage, from the message's sender, says which widget
// the message is and its starting data. Every later submessage is an
// event from a user, such as a vote, which every client applies in
// the same order. The client sends its own events with POST
// /submessage and shows their effect when they come back.

import * as z from "zod/mini";

import type {Submessage} from "../api/server_message.ts";
import {parse_json} from "../util.ts";

// No user may add more options or tasks to one widget than this.
const MAX_IDX = 1000;

const widget_schema = z.discriminatedUnion("widget_type", [
    z.object({
        widget_type: z.literal("poll"),
        extra_data: z.nullish(
            z.object({
                question: z.optional(z.string()),
                options: z.optional(z.array(z.string())),
            }),
        ),
    }),
    z.object({
        widget_type: z.literal("todo"),
        extra_data: z.nullish(
            z.object({
                task_list_title: z.optional(z.string()),
                tasks: z.optional(z.array(z.object({task: z.string(), desc: z.string()}))),
            }),
        ),
    }),
    // A form a bot sends; "choices" is its only type.
    z.object({
        widget_type: z.literal("zform"),
        extra_data: z.object({
            type: z.literal("choices"),
            heading: z.string(),
            choices: z.array(
                z.object({
                    // Such as "A".
                    short_name: z.string(),
                    long_name: z.string(),
                    // The message that picks the choice.
                    reply: z.string(),
                }),
            ),
        }),
    }),
]);
type WidgetSetup = z.infer<typeof widget_schema>;

type WidgetEvent = {sender_id: number; data: unknown};

export type PollOption = {
    // "{sender_id},{idx}", or "canned,{idx}" for the options the
    // poll started with.
    key: string;
    option: string;
    // In the order they voted.
    voter_ids: number[];
};

export type Poll = {
    widget_type: "poll";
    question: string;
    options: PollOption[];
};

export type TodoTask = {
    // "{idx},{sender_id}", or "{idx},canned" for the tasks the list
    // started with; the order differs from a poll's.
    key: string;
    task: string;
    desc: string;
    completed: boolean;
};

export type TodoList = {
    widget_type: "todo";
    // Empty for the default title, "Task list".
    title: string;
    tasks: TodoTask[];
};

export type Choices = {
    widget_type: "zform";
    heading: string;
    choices: {short_name: string; long_name: string; reply: string}[];
};

export type Widget = Poll | TodoList | Choices;

const new_option_schema = z.object({
    type: z.literal("new_option"),
    idx: z.number(),
    option: z.string(),
});
const question_schema = z.object({type: z.literal("question"), question: z.string()});
const vote_schema = z.object({type: z.literal("vote"), key: z.string(), vote: z.number()});

function compute_poll(
    setup: Extract<WidgetSetup, {widget_type: "poll"}>,
    sender_id: number,
    events: WidgetEvent[],
): Poll {
    let question = setup.extra_data?.question ?? "";
    const options = new Map<string, {option: string; voters: Set<number>}>();
    const add_option = (key: string, option: string): void => {
        // The /poll syntax allows duplicate options, which are shown
        // once.
        if (options.values().every((existing) => existing.option !== option)) {
            options.set(key, {option, voters: new Set()});
        }
    };
    const canned_options = setup.extra_data?.options ?? [];
    for (const [idx, option] of canned_options.entries()) {
        add_option(`canned,${idx}`, option);
    }
    for (const event of events) {
        const new_option = new_option_schema.safeParse(event.data);
        if (new_option.success) {
            const {idx, option} = new_option.data;
            if (Number.isSafeInteger(idx) && idx >= 0 && idx <= MAX_IDX) {
                add_option(`${event.sender_id},${idx}`, option);
            }
            continue;
        }
        const new_question = question_schema.safeParse(event.data);
        if (new_question.success) {
            // Only the poll's author may change the question.
            if (event.sender_id === sender_id) {
                question = new_question.data.question;
            }
            continue;
        }
        const vote = vote_schema.safeParse(event.data);
        if (vote.success) {
            const voters = options.get(vote.data.key)?.voters;
            if (vote.data.vote === 1) {
                voters?.add(event.sender_id);
            } else if (vote.data.vote === -1) {
                voters?.delete(event.sender_id);
            }
        }
    }
    return {
        widget_type: "poll",
        question,
        options: [...options].map(([key, {option, voters}]) => ({
            key,
            option,
            voter_ids: [...voters],
        })),
    };
}

const new_task_schema = z.object({
    type: z.literal("new_task"),
    key: z.int().check(z.nonnegative(), z.lte(MAX_IDX)),
    task: z.string(),
    desc: z.string(),
    completed: z.boolean(),
});
const title_schema = z.object({type: z.literal("new_task_list_title"), title: z.string()});
const strike_schema = z.object({type: z.literal("strike"), key: z.string()});

function compute_todo_list(
    setup: Extract<WidgetSetup, {widget_type: "todo"}>,
    sender_id: number,
    events: WidgetEvent[],
): TodoList {
    let title = setup.extra_data?.task_list_title ?? "";
    const tasks = new Map<string, TodoTask>();
    const add_task = (task: TodoTask): void => {
        if (tasks.values().every((existing) => existing.task !== task.task)) {
            tasks.set(task.key, task);
        }
    };
    const canned_tasks = setup.extra_data?.tasks ?? [];
    for (const [idx, {task, desc}] of canned_tasks.entries()) {
        add_task({key: `${idx},canned`, task, desc, completed: false});
    }
    for (const event of events) {
        const new_task = new_task_schema.safeParse(event.data);
        if (new_task.success) {
            const {key, task, desc, completed} = new_task.data;
            add_task({key: `${key},${event.sender_id}`, task, desc, completed});
            continue;
        }
        const new_title = title_schema.safeParse(event.data);
        if (new_title.success) {
            // Only the list's author may change its title.
            if (event.sender_id === sender_id) {
                title = new_title.data.title;
            }
            continue;
        }
        const strike = strike_schema.safeParse(event.data);
        if (strike.success) {
            const task = tasks.get(strike.data.key);
            if (task !== undefined) {
                task.completed = !task.completed;
            }
        }
    }
    return {widget_type: "todo", title, tasks: tasks.values().toArray()};
}

// The message's widget, or undefined if it has none, or one this
// client does not know.
export function compute_widget(message: {
    sender_id: number;
    submessages: Submessage[];
}): Widget | undefined {
    const [first, ...rest] = message.submessages;
    // Another user's first submessage cannot turn a message into a
    // widget.
    if (first === undefined || first.sender_id !== message.sender_id) {
        return undefined;
    }
    const setup = widget_schema.safeParse(parse_json(first.content));
    if (!setup.success) {
        return undefined;
    }
    if (setup.data.widget_type === "zform") {
        const {heading, choices} = setup.data.extra_data;
        return {widget_type: "zform", heading, choices};
    }
    const events = rest
        .filter((submessage) => submessage.msg_type === "widget")
        .map((submessage) => ({
            sender_id: submessage.sender_id,
            data: parse_json(submessage.content),
        }));
    return setup.data.widget_type === "poll"
        ? compute_poll(setup.data, message.sender_id, events)
        : compute_todo_list(setup.data, message.sender_id, events);
}

// Whether a poll's question changed, or options were added, since it
// was sent, as Zulip's submessage.is_widget_edited. Votes do not
// count, nor do changes to other widgets.
export function is_poll_edited(message: {submessages: Submessage[]}): boolean {
    const [first, ...rest] = message.submessages;
    if (first === undefined || rest.length === 0) {
        return false;
    }
    const setup = widget_schema.safeParse(parse_json(first.content));
    return (
        setup.data?.widget_type === "poll" &&
        rest.some((submessage) => {
            const data = parse_json(submessage.content);
            return (
                question_schema.safeParse(data).success || new_option_schema.safeParse(data).success
            );
        })
    );
}

// The highest index that the user has given a poll option or task, or 0.
function highest_own_idx(widget: Poll | TodoList, user_id: number): number {
    const own_idxs =
        widget.widget_type === "poll"
            ? widget.options
                  .map(({key}) => key.split(","))
                  .filter(([sender]) => sender === String(user_id))
                  .map(([, idx]) => Number(idx))
            : widget.tasks
                  .map(({key}) => key.split(","))
                  .filter(([, sender]) => sender === String(user_id))
                  .map(([idx]) => Number(idx));
    return Math.max(0, ...own_idxs);
}

// Gives each new poll option or task of the user an index of its own.
// The ones just sent, which the widget does not show yet, count too,
// since one with the same index would replace the other.
export function create_next_idx(): (widget: Poll | TodoList, user_id: number) => number {
    let last_idx = 0;
    return (widget, user_id) => {
        last_idx = Math.max(last_idx, highest_own_idx(widget, user_id)) + 1;
        return last_idx;
    };
}

export type WidgetOutboundData =
    | {type: "new_option"; idx: number; option: string}
    | {type: "question"; question: string}
    | {type: "vote"; key: string; vote: 1 | -1}
    | {type: "new_task"; key: number; task: string; desc: string; completed: false}
    | {type: "new_task_list_title"; title: string}
    | {type: "strike"; key: string};
