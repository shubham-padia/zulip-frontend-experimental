// What the + menu of the compose box and of the edit form offers. The
// names and their notes are those of the buttons in zulip/zulip's
// compose_control_buttons.hbs (Apache-2.0).

import {$t} from "../i18n.ts";
import {AttachmentIcon, PollIcon, TodoListIcon} from "../icons.tsx";
import {use_app} from "../state/app_context.ts";

import {create_call_tools} from "./compose_call_tools.tsx";
import {create_gif_tool} from "./compose_gif_picker.tsx";
import type {ComposeRecipient} from "./compose_recipient.ts";
import {create_saved_snippets_tool} from "./compose_saved_snippets.tsx";
import {create_time_tool} from "./compose_time_picker.tsx";
import type {ComposeTool} from "./compose_tool.ts";
import type {ComposeWidgetKind} from "./compose_widget_dialog.tsx";
import type {TextareaTools} from "./textarea_tools.ts";

function create_widget_tools(options: {
    content: () => string;
    on_widget: (kind: ComposeWidgetKind) => void;
}): ComposeTool[] {
    // A widget must be the whole message.
    const is_disabled = (): boolean => options.content() !== "";
    return [
        {
            class: "compose-add-poll-item",
            label: {defaultMessage: "Add poll"},
            word: {defaultMessage: "Poll"},
            note: () => $t({defaultMessage: "A poll must be an entire message."}),
            icon: PollIcon,
            is_disabled,
            use() {
                options.on_widget("poll");
            },
        },
        {
            class: "compose-add-todo-item",
            label: {defaultMessage: "Add to-do list"},
            word: {defaultMessage: "To-do"},
            note: () => $t({defaultMessage: "A to-do list must be an entire message."}),
            icon: TodoListIcon,
            is_disabled,
            use() {
                options.on_widget("todo");
            },
        },
    ];
}

export type ComposeToolsOptions = {
    // The message being written.
    content: () => string;
    recipient: () => ComposeRecipient;
    choose_files: () => void;
    tools: TextareaTools;
    focus: () => void;
    on_error: (message: string) => void;
    // The edit form has no polls and to-do lists, as in Zulip.
    on_widget?: (kind: ComposeWidgetKind) => void;
};

export function create_compose_tools(options: ComposeToolsOptions): ComposeTool[] {
    const {state} = use_app();
    const {content, recipient, focus, on_error, on_widget} = options;
    const {insert_inline, insert_block} = options.tools;
    return [
        {
            class: "compose-files-item",
            label: {defaultMessage: "Upload files"},
            word: {defaultMessage: "Files"},
            icon: AttachmentIcon,
            is_offered: () => state.realm.max_file_upload_size_mib > 0,
            use: options.choose_files,
        },
        create_gif_tool({insert_block, focus}),
        create_time_tool({
            twenty_four_hour_time: () => state.user_settings.twenty_four_hour_time,
            insert_inline,
        }),
        ...(on_widget === undefined ? [] : create_widget_tools({content, on_widget})),
        create_saved_snippets_tool({content, insert_inline, focus}),
        ...create_call_tools({recipient, insert_block, on_error}),
    ];
}
