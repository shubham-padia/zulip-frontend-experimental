// The message content of a new poll or to-do list, as the dialogs of
// zulip/zulip's widget_modal.ts frame it (Apache-2.0). The server
// makes such a message a widget when it is the whole message.

// "/poll Question" and then one option per line; blank options are
// left out.
export function poll_message_content(question: string, options: string[]): string {
    const filled = options.map((option) => option.trim()).filter((option) => option !== "");
    return `/poll ${question.trim()}\n${filled.join("\n")}`;
}

export type TodoTask = {name: string; description: string};

// "/todo Title" and then one task per line, as "name: description"
// where there is a description. A task without a name is left out.
export function todo_message_content(title: string, tasks: TodoTask[]): string {
    const lines = tasks
        .map((task) => ({name: task.name.trim(), description: task.description.trim()}))
        .filter((task) => task.name !== "")
        .map((task) => (task.description === "" ? task.name : `${task.name}: ${task.description}`));
    const trimmed_title = title.trim();
    // As Zulip, a to-do list without a title gets the default one.
    return `/todo ${trimmed_title === "" ? "Task list" : trimmed_title}\n${lines.join("\n")}`;
}
