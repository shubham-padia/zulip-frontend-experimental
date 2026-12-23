// A todo list, as in zulip/zulip's web/src/todo_widget.ts
// (Apache-2.0): everyone may add tasks and check them off, and the
// list's author may change its title.

import "../controls/field.css";

import type {JSX} from "@solidjs/web";
import {For, Show, createMemo, createSignal, untrack} from "solid-js";

import {Button} from "../controls/button.tsx";
import {$t} from "../i18n.ts";
import {use_app} from "../state/app_context.ts";
import type {Message} from "../state/types.ts";

import {EditableWidgetTitle} from "./widget_controls.tsx";
import type {TodoList, WidgetOutboundData} from "./widget_data.ts";
import {create_next_idx} from "./widget_data.ts";
import {create_widget_text} from "./widget_text.ts";

export function TodoWidget(props: {
    todo_list: TodoList;
    message: Message;
    // Whether it was sent.
    send: (data: WidgetOutboundData) => Promise<boolean>;
}): JSX.Element {
    const {state} = use_app();
    const next_idx = create_next_idx();
    const message_id = untrack(() => props.message.id);
    const [new_task, set_new_task] = create_widget_text(state, message_id, "task");
    const [new_desc, set_new_desc] = create_widget_text(state, message_id, "description");
    const [show_exists_error, set_show_exists_error] = createSignal(false);
    let task_input: HTMLInputElement | undefined;
    const is_my_list = (): boolean => props.message.sender_id === state.current_user_id;
    const task_exists = createMemo(() =>
        props.todo_list.tasks.some(({task}) => task === new_task().trim()),
    );
    const add_task_title = (): string => {
        if (new_task().trim() === "") {
            return $t({defaultMessage: "Name the task before adding."});
        }
        return task_exists() ? $t({defaultMessage: "Cannot add duplicate task."}) : "";
    };

    async function add_task(): Promise<void> {
        const task = new_task().trim();
        const desc = new_desc().trim();
        const is_duplicate = task_exists();
        set_show_exists_error(is_duplicate);
        if (task === "") {
            return;
        }
        set_new_task("");
        set_new_desc("");
        task_input?.focus();
        if (is_duplicate) {
            return;
        }
        const is_sent = await props.send({
            type: "new_task",
            key: next_idx(props.todo_list, state.current_user_id),
            task,
            desc,
            completed: false,
        });
        // To try again, unless the user went on.
        if (!is_sent && new_task() === "" && new_desc() === "") {
            set_new_task(task);
            set_new_desc(desc);
        }
    }

    function on_input_key(event: KeyboardEvent): void {
        event.stopPropagation();
        if (event.key === "Enter" && !event.isComposing) {
            event.preventDefault();
            void add_task();
        }
    }

    return (
        <div class="message-widget todo-widget">
            <EditableWidgetTitle
                message_id={props.message.id}
                title={props.todo_list.title || $t({defaultMessage: "Task list"})}
                can_edit={is_my_list()}
                start_editing={false}
                placeholder={$t({defaultMessage: "Add todo task list title"})}
                edit_label={$t({defaultMessage: "Edit task list title"})}
                on_save={async (title) => props.send({type: "new_task_list_title", title})}
            />
            <ul class="todo-tasks">
                <For each={props.todo_list.tasks} keyed={(task) => task.key}>
                    {(task) => (
                        <li class="todo-task">
                            <label
                                class={[
                                    "todo-task-label",
                                    {"todo-task-completed": task().completed},
                                ]}
                            >
                                <input
                                    type="checkbox"
                                    class="field-checkbox todo-task-checkbox"
                                    checked={task().completed}
                                    onClick={(event) => {
                                        // The box shows the task's state from
                                        // the server, which the click asks to
                                        // change.
                                        event.preventDefault();
                                        void props.send({type: "strike", key: task().key});
                                    }}
                                />
                                <span class="todo-task-text">
                                    <strong class="todo-task-name">{task().task}</strong>
                                    <Show when={task().desc}>
                                        {(desc) => <span class="todo-task-desc">: {desc()}</span>}
                                    </Show>
                                </span>
                            </label>
                        </li>
                    )}
                </For>
            </ul>
            <div class="widget-add-bar">
                <input
                    ref={(element) => {
                        task_input = element;
                    }}
                    type="text"
                    class="widget-input todo-new-task"
                    placeholder={$t({defaultMessage: "New task"})}
                    aria-label={$t({defaultMessage: "New task"})}
                    value={new_task()}
                    onInput={(event) => {
                        set_new_task(event.currentTarget.value);
                    }}
                    onKeyDown={on_input_key}
                />
                <input
                    type="text"
                    class="widget-input todo-new-desc"
                    placeholder={$t({defaultMessage: "Description"})}
                    aria-label={$t({defaultMessage: "Description"})}
                    value={new_desc()}
                    onInput={(event) => {
                        set_new_desc(event.currentTarget.value);
                    }}
                    onKeyDown={on_input_key}
                />
                <Button
                    variant="primary"
                    size="small"
                    class="todo-add-task"
                    disabled={add_task_title() !== ""}
                    data-tooltip={add_task_title()}
                    onClick={() => {
                        void add_task();
                    }}
                >
                    {$t({defaultMessage: "Add task"})}
                </Button>
            </div>
            <Show when={show_exists_error()}>
                <p class="widget-error" role="alert">
                    {$t({defaultMessage: "Task already exists"})}
                </p>
            </Show>
        </div>
    );
}
