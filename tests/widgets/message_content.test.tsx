import type {JSX} from "@solidjs/web";
import {Show, createSignal, flush} from "solid-js";
import {afterEach, expect, it} from "vitest";

import type {Submessage} from "../../src/api/server_message.ts";
import {hotkey_feedback} from "../../src/hotkeys/hotkey_feedback.ts";
import {close_login_prompt, login_prompt} from "../../src/login/login_prompt.ts";
import {use_app} from "../../src/state/app_context.ts";
import {MessageContent} from "../../src/widgets/message_content.tsx";
import {make_app_state} from "../fixtures/app_state.ts";
import {make_channel_message, make_direct_message} from "../fixtures/example_message.ts";
import {type RenderedApp, render_with_app} from "../fixtures/render_with_app.tsx";

afterEach(() => {
    document.body.replaceChildren();
});

function FirstMessage(): JSX.Element {
    const {state} = use_app();
    return <MessageContent message={state.messages[5]!} />;
}

let next_submessage_id = 1;
function submessage(sender_id: number, data: unknown): Submessage {
    next_submessage_id += 1;
    return {
        id: next_submessage_id,
        message_id: 5,
        sender_id,
        msg_type: "widget",
        content: JSON.stringify(data),
    };
}

// Message 5, sent by sender_id, with a widget made from data.
function render_widget(sender_id: number, data: unknown): RenderedApp {
    return render_with_app(() => <FirstMessage />, {
        state: make_app_state({
            messages: {
                5: make_channel_message({
                    id: 5,
                    sender_id,
                    content: "<p>/poll Lunch?</p>",
                    submessages: [submessage(sender_id, data)],
                }),
            },
        }),
    });
}

// Applies a submessage event, as the data layer would.
function receive(app: RenderedApp, sender_id: number, data: unknown): void {
    app.update((state) => {
        state.messages[5]!.submessages.push(submessage(sender_id, data));
    });
}

function sent_events(app: RenderedApp): unknown[] {
    return app.actions.calls
        .filter(([name]) => name === "send_submessage")
        .map(([, message_id, content]) => {
            expect(message_id).toBe(5);
            const data: unknown = JSON.parse(String(content));
            return data;
        });
}

function type_into(input: HTMLInputElement, value: string): void {
    input.value = value;
    input.dispatchEvent(new InputEvent("input", {bubbles: true}));
    flush();
}

function press(input: Element, key: string, options: {isComposing?: boolean} = {}): void {
    input.dispatchEvent(
        new KeyboardEvent("keydown", {key, bubbles: true, cancelable: true, ...options}),
    );
    flush();
}

const poll = {widget_type: "poll", extra_data: {question: "Lunch?", options: ["Pizza", "Tacos"]}};

it("shows a message without a widget as its content", () => {
    const app = render_with_app(() => <FirstMessage />, {
        state: make_app_state({messages: {5: make_channel_message({id: 5, content: "<p>Hi</p>"})}}),
    });
    expect(app.container.querySelector(".rendered-markdown")!.textContent).toBe("Hi");
    app.dispose();
});

it("shows a poll in place of its text, and votes", () => {
    const app = render_widget(8, poll);
    expect(app.container.querySelector(".rendered-markdown")).toBeNull();
    expect(app.container.querySelector(".widget-title")!.textContent).toBe("Lunch?");
    // Only the author may edit the question.
    expect(app.container.querySelector(".widget-edit-title")).toBeNull();
    const votes = (): HTMLButtonElement[] => [
        ...app.container.querySelectorAll<HTMLButtonElement>(".poll-vote"),
    ];
    const counts = (): (string | null)[] =>
        [...app.container.querySelectorAll(".poll-count")].map((count) => count.textContent);
    const shares = (): string[] =>
        [...app.container.querySelectorAll<HTMLElement>(".poll-share")].map(
            (share) => share.style.width,
        );
    expect(counts()).toEqual(["0", "0"]);
    expect(app.container.querySelector(".poll-voters")).toBeNull();
    expect(app.container.querySelector(".poll-footer")!.textContent).toContain("No votes yet");
    expect(shares()).toEqual(["0%", "0%"]);

    votes()[0]!.click();
    expect(sent_events(app)).toEqual([{type: "vote", key: "canned,0", vote: 1}]);
    // The vote shows when the server sends it back.
    expect(votes()[0]!.getAttribute("aria-pressed")).toBe("false");
    expect(votes()[0]!.querySelector(".poll-check")).toBeNull();
    receive(app, 11, {type: "vote", key: "canned,0", vote: 1});
    receive(app, 8, {type: "vote", key: "canned,0", vote: 1});
    receive(app, 8, {type: "vote", key: "canned,1", vote: 1});
    receive(app, 12, {type: "vote", key: "canned,1", vote: 1});
    expect(counts()).toEqual(["2", "2"]);
    // Three people voted, one of them for both options.
    expect(shares()).toEqual(["66.6667%", "66.6667%"]);
    expect(app.container.querySelector(".poll-footer")!.textContent).toContain("3 people voted");
    expect(votes()[0]!.getAttribute("aria-pressed")).toBe("true");
    expect(votes()[0]!.querySelector(".poll-check")).not.toBeNull();
    expect(votes()[0]!.getAttribute("aria-label")).toBe("2 votes for Pizza");
    expect(votes()[0]!.dataset["tooltip"]).toBe("Iago, King Hamlet");
    expect(votes()[0]!.getAttribute("aria-description")).toBe("Iago, King Hamlet");
    expect(votes()[0]!.querySelector(".poll-voters")!.textContent).toBe("Iago, King Hamlet");

    votes()[0]!.click();
    expect(sent_events(app).at(-1)).toEqual({type: "vote", key: "canned,0", vote: -1});
    app.dispose();
});

it("keeps a poll's options and counts apart in its text, such as when copied", () => {
    const app = render_widget(8, poll);
    expect(app.container.querySelector(".poll-option")!.textContent).toBe("Pizza 0");
    app.dispose();
});

it("adds poll options, but not duplicates", () => {
    const app = render_widget(8, poll);
    receive(app, 11, {type: "new_option", idx: 3, option: "Soup"});
    expect(app.container.querySelector(".poll-new-option")).toBeNull();
    app.container.querySelector<HTMLButtonElement>(".widget-start-adding")!.click();
    flush();
    const input = app.container.querySelector<HTMLInputElement>(".poll-new-option")!;
    expect(document.activeElement).toBe(input);
    const add = app.container.querySelector<HTMLButtonElement>(".poll-add-option")!;

    type_into(input, " Tacos ");
    expect(add.disabled).toBe(true);
    expect(add.dataset["tooltip"]).toBe("Option already present.");
    press(input, "Enter");

    type_into(input, "Salad");
    expect(add.disabled).toBe(false);
    // Enter that picks a word of an input method is not for the poll.
    input.dispatchEvent(
        new KeyboardEvent("keydown", {key: "Enter", bubbles: true, isComposing: true}),
    );
    expect(sent_events(app)).toEqual([]);
    press(input, "Enter");
    expect(sent_events(app)).toEqual([{type: "new_option", idx: 4, option: "Salad"}]);
    expect(input.value).toBe("");

    // Before the server has answered, the next one gets its own index.
    type_into(input, "Stew");
    press(input, "Enter");
    expect(sent_events(app)).toContainEqual({type: "new_option", idx: 5, option: "Stew"});

    // Escape closes the field, without the option in it, but not
    // while it is for an input method.
    type_into(input, "Curry");
    press(input, "Escape", {isComposing: true});
    expect(input.value).toBe("Curry");
    press(input, "Escape");
    expect(app.container.querySelector(".poll-new-option")).toBeNull();
    expect(document.activeElement).toBe(app.container.querySelector(".widget-start-adding"));
    expect(sent_events(app)).toHaveLength(2);
    app.dispose();
});

it("lets the poll's author set and change the question", () => {
    const app = render_widget(11, {widget_type: "poll", extra_data: {question: "", options: []}});
    // An author's poll without a question starts in its editor.
    const input = app.container.querySelector<HTMLInputElement>(".widget-title-input")!;
    expect(app.container.querySelector(".widget-title-save")).toBeNull();
    type_into(input, "Dinner?");
    press(input, "Enter");
    expect(sent_events(app)).toEqual([{type: "question", question: "Dinner?"}]);
    const title = (): string | null => app.container.querySelector(".widget-title")!.textContent;
    expect(title()).toBe("Dinner?");
    receive(app, 11, {type: "question", question: "Dinner?"});
    expect(title()).toBe("Dinner?");
    // Such as from the author's other device.
    receive(app, 11, {type: "question", question: "Supper?"});
    expect(title()).toBe("Supper?");
    receive(app, 11, {type: "question", question: "Dinner?"});

    app.container.querySelector<HTMLButtonElement>(".widget-edit-title")!.click();
    const editor = app.container.querySelector<HTMLInputElement>(".widget-title-input")!;
    expect(editor.value).toBe("Dinner?");
    expect(document.activeElement).toBe(editor);
    // An unchanged question sends nothing.
    app.container.querySelector<HTMLButtonElement>(".widget-title-save")!.click();
    flush();
    expect(sent_events(app)).toHaveLength(1);

    app.container.querySelector<HTMLButtonElement>(".widget-edit-title")!.click();
    type_into(app.container.querySelector<HTMLInputElement>(".widget-title-input")!, "Brunch?");
    app.container.querySelector<HTMLButtonElement>(".widget-title-cancel")!.click();
    flush();
    app.container.querySelector<HTMLButtonElement>(".widget-edit-title")!.click();
    press(app.container.querySelector(".widget-title-input")!, "Escape");
    expect(app.container.querySelector(".widget-title")!.textContent).toBe("Dinner?");
    expect(sent_events(app)).toHaveLength(1);
    app.dispose();
});

it("asks others to wait for a poll's question", () => {
    const app = render_widget(8, {widget_type: "poll", extra_data: {question: "", options: []}});
    expect(app.container.querySelector(".widget-notice")!.textContent).toBe(
        "We are about to have a poll.  Please wait for the question.",
    );
    receive(app, 8, {type: "question", question: "Lunch?"});
    expect(app.container.querySelector(".widget-notice")).toBeNull();
    app.dispose();
});

const todo = {
    widget_type: "todo",
    extra_data: {task_list_title: "", tasks: [{task: "Dishes", desc: "after lunch"}]},
};

it("shows a todo list, and checks tasks off", () => {
    const app = render_widget(11, todo);
    expect(app.container.querySelector(".widget-title")!.textContent).toBe("Task list");
    const checkbox = (): HTMLInputElement =>
        app.container.querySelector<HTMLInputElement>(".todo-task-checkbox")!;
    expect(app.container.querySelector(".todo-task-text")!.textContent).toBe("Dishes: after lunch");

    const open_count = (): string => app.container.querySelector(".todo-open-count")!.textContent;
    expect(open_count()).toBe("1 open");

    checkbox().click();
    expect(sent_events(app)).toEqual([{type: "strike", key: "0,canned"}]);
    // The box follows the server.
    expect(checkbox().checked).toBe(false);
    receive(app, 12, {type: "strike", key: "0,canned"});
    expect(checkbox().checked).toBe(true);
    expect(open_count()).toBe("All done");
    expect(
        app.container.querySelector(".todo-task-label")!.classList.contains("todo-task-completed"),
    ).toBe(true);
    app.dispose();
});

it("adds tasks, but not unnamed or duplicate ones", () => {
    const app = render_widget(8, todo);
    expect(app.container.querySelector(".todo-new-task")).toBeNull();
    app.container.querySelector<HTMLButtonElement>(".widget-start-adding")!.click();
    flush();
    const task = app.container.querySelector<HTMLInputElement>(".todo-new-task")!;
    const desc = app.container.querySelector<HTMLInputElement>(".todo-new-desc")!;
    const add = app.container.querySelector<HTMLButtonElement>(".todo-add-task")!;
    expect(add.disabled).toBe(true);
    expect(add.dataset["tooltip"]).toBe("Name the task before adding.");
    press(task, "Enter");

    type_into(task, "Dishes");
    expect(add.dataset["tooltip"]).toBe("Cannot add duplicate task.");
    press(task, "Enter");
    expect(app.container.querySelector(".widget-error")!.textContent).toBe("Task already exists");
    expect(task.value).toBe("");
    expect(sent_events(app)).toEqual([]);
    type_into(task, "Laundry");
    type_into(desc, " whites ");
    expect(add.disabled).toBe(false);
    press(desc, "Enter");
    expect(sent_events(app)).toEqual([
        {type: "new_task", key: 1, task: "Laundry", desc: "whites", completed: false},
    ]);
    expect([task.value, desc.value]).toEqual(["", ""]);
    expect(app.container.querySelector(".widget-error")).toBeNull();
    expect(document.activeElement).toBe(task);

    type_into(task, "Dishes");
    press(desc, "Escape");
    expect(app.container.querySelector(".todo-new-task")).toBeNull();
    const start = app.container.querySelector<HTMLButtonElement>(".widget-start-adding")!;
    expect(document.activeElement).toBe(start);
    start.click();
    flush();
    expect(app.container.querySelector<HTMLInputElement>(".todo-new-task")!.value).toBe("");
    app.dispose();
});

it("lets only the list's author rename it", () => {
    const app = render_widget(11, todo);
    app.container.querySelector<HTMLButtonElement>(".widget-edit-title")!.click();
    const input = app.container.querySelector<HTMLInputElement>(".widget-title-input")!;
    type_into(input, "Chores");
    press(input, "Enter");
    expect(sent_events(app)).toEqual([{type: "new_task_list_title", title: "Chores"}]);
    app.dispose();

    const other = render_widget(8, todo);
    expect(other.container.querySelector(".widget-edit-title")).toBeNull();
    other.dispose();
});

function render_offline(sender_id: number, data: unknown): RenderedApp {
    return render_with_app(() => <FirstMessage />, {
        state: make_app_state({
            messages: {
                5: make_channel_message({
                    id: 5,
                    sender_id,
                    submessages: [submessage(sender_id, data)],
                }),
            },
        }),
        actions: {
            async send_submessage() {
                await Promise.resolve();
                throw new Error("offline");
            },
        },
    });
}

async function settle(): Promise<void> {
    await new Promise((resolve) => setTimeout(resolve, 0));
    flush();
}

it("says when a vote could not be sent", async () => {
    const app = render_offline(8, poll);
    app.container.querySelector<HTMLButtonElement>(".poll-vote")!.click();
    await settle();
    expect(app.container.querySelector(".poll-count")!.textContent).toBe("0");
    expect(hotkey_feedback(app.state).current()?.text).toBe("Could not reach the Zulip server.");
    app.dispose();
});

it("keeps what the user typed when it could not be sent", async () => {
    const poll_app = render_offline(11, poll);
    const find = (selector: string): HTMLInputElement => document.querySelector(selector)!;
    find(".widget-start-adding").click();
    flush();
    type_into(find(".poll-new-option"), "Soup of the day");
    press(find(".poll-new-option"), "Enter");
    expect(find(".poll-new-option").value).toBe("");
    await settle();
    expect(find(".poll-new-option").value).toBe("Soup of the day");
    find(".widget-edit-title").click();
    flush();
    type_into(find(".widget-title-input"), "Dinner?");
    press(find(".widget-title-input"), "Enter");
    expect(find(".widget-title-input")).toBeNull();
    expect(find(".widget-title").textContent).toBe("Dinner?");
    await settle();
    expect(find(".widget-title-input").value).toBe("Dinner?");
    press(find(".widget-title-input"), "Escape");
    expect(find(".widget-title").textContent).toBe("Lunch?");
    poll_app.dispose();
    document.body.replaceChildren();

    const todo_app = render_offline(11, todo);
    find(".widget-start-adding").click();
    flush();
    type_into(find(".todo-new-task"), "Cook");
    type_into(find(".todo-new-desc"), "for ten");
    find(".todo-add-task").click();
    await settle();
    expect(find(".todo-new-task").value).toBe("Cook");
    expect(find(".todo-new-desc").value).toBe("for ten");
    todo_app.dispose();
});

it("answers a bot's choices in its conversation", () => {
    const choices = {
        widget_type: "zform",
        extra_data: {
            type: "choices",
            heading: "Pick one",
            choices: [
                {
                    type: "multiple_choice",
                    short_name: "A",
                    long_name: "Paris",
                    reply: "answer Q1 A",
                },
                {type: "multiple_choice", short_name: "B", long_name: "Rome", reply: "answer Q1 B"},
            ],
        },
    };
    const app = render_widget(8, choices);
    expect(app.container.querySelector(".widget-title")?.textContent).toBe("Pick one");
    expect(
        [...app.container.querySelectorAll(".widget-choice")].map((choice) => choice.textContent),
    ).toEqual(["AParis", "BRome"]);
    app.container.querySelectorAll<HTMLElement>(":scope .widget-choice button")[1]!.click();
    const message = app.state.messages[5]!;
    expect(message.type).toBe("stream");
    expect(app.actions.calls.filter(([name]) => name === "send_message")).toEqual([
        [
            "send_message",
            expect.objectContaining({kind: "channel"}),
            `@**${message.sender_full_name}** answer Q1 B`,
        ],
    ]);

    // Choices the client cannot read leave the message as it is.
    const broken = render_widget(8, {widget_type: "zform", extra_data: null});
    expect(broken.container.querySelector(".message-widget")).toBeNull();
    expect(broken.container.textContent).toContain("/poll Lunch?");
});

it("answers a bot's choices in a direct message without a mention", () => {
    const app = render_with_app(() => <FirstMessage />, {
        state: make_app_state({
            messages: {
                5: make_direct_message({
                    id: 5,
                    sender_id: 8,
                    recipient_ids: [8, 11],
                    submessages: [
                        submessage(8, {
                            widget_type: "zform",
                            extra_data: {
                                type: "choices",
                                heading: "",
                                choices: [{type: "x", short_name: "A", long_name: "", reply: "a"}],
                            },
                        }),
                    ],
                }),
            },
        }),
    });
    app.container.querySelector<HTMLElement>(":scope .widget-choice button")!.click();
    const [, to, content] = app.actions.calls.find(([name]) => name === "send_message")!;
    expect(content).toBe("a");
    expect(to).toMatchObject({kind: "dm"});
});

it("asks a spectator to log in before voting or answering", () => {
    const setups = [
        {widget: poll, button: ".poll-vote"},
        {
            widget: {
                widget_type: "zform",
                extra_data: {
                    type: "choices",
                    heading: "",
                    choices: [{type: "x", short_name: "A", long_name: "", reply: "a"}],
                },
            },
            button: ".widget-choice button",
        },
    ];
    for (const {widget, button} of setups) {
        const app = render_widget(8, widget);
        app.update((state) => {
            state.is_spectator = true;
        });
        app.container.querySelector<HTMLElement>(`:scope ${button}`)!.click();
        flush();
        expect(login_prompt()).toBeDefined();
        expect(app.actions.calls).toEqual([]);
        close_login_prompt();
        flush();
        app.dispose();
    }
});

it("keeps what the user typed while the message is out of sight", () => {
    for (const [data, open, fields] of [
        [poll, ".widget-start-adding", [".poll-new-option"]],
        [poll, ".widget-edit-title", [".widget-title-input"]],
        [todo, ".widget-start-adding", [".todo-new-task", ".todo-new-desc"]],
    ] as const) {
        const [is_shown, set_shown] = createSignal(true);
        const app = render_with_app(
            () => (
                <Show when={is_shown()}>
                    <FirstMessage />
                </Show>
            ),
            {
                state: make_app_state({
                    messages: {
                        5: make_channel_message({
                            id: 5,
                            sender_id: 11,
                            submessages: [submessage(11, data)],
                        }),
                    },
                }),
            },
        );
        const find = (selector: string): HTMLInputElement | null =>
            app.container.querySelector(selector);
        find(open)!.click();
        flush();
        for (const field of fields) {
            type_into(find(field)!, `Typed ${field}`);
        }
        set_shown(false);
        flush();
        expect(find(fields[0])).toBeNull();
        set_shown(true);
        flush();
        for (const field of fields) {
            expect(find(field)!.value).toBe(`Typed ${field}`);
        }
        app.dispose();
    }
});
