// Controls the poll and todo list widgets share: a title the
// widget's author can edit, as in Zulip's poll_widget.ts and
// todo_widget.ts (Apache-2.0).

import type {JSX} from "@solidjs/web";
import type {Accessor} from "solid-js";
import {Show, createEffect, createSignal, flush, untrack} from "solid-js";

import {$t} from "../i18n.ts";
import {PlusIcon} from "../icons.tsx";
import {check_icon, close_icon, pencil_icon} from "../rendered_markdown/dom_icons.ts";
import {use_app} from "../state/app_context.ts";

import {create_widget_text} from "./widget_text.ts";

export function EditableWidgetTitle(props: {
    message_id: number;
    title: string;
    can_edit: boolean;
    // Whether the title starts in its editor: for the author of a
    // widget that has none yet.
    start_editing: boolean;
    placeholder: string;
    edit_label: string;
    // Whether it was saved.
    on_save: (title: string) => Promise<boolean>;
}): JSX.Element {
    // Untracked: the editor opens once, not again when the title
    // changes.
    const {state} = use_app();
    const [draft, set_draft] = create_widget_text(
        state,
        untrack(() => props.message_id),
        "title",
    );
    const [editing, set_editing] = createSignal(
        untrack(() => props.start_editing || draft() !== ""),
    );
    let input: HTMLInputElement | undefined;
    let edit_button: HTMLButtonElement | undefined;
    // As in Zulip, a new title shows at once.
    const [sent_title, set_sent_title] = createSignal<string | undefined>(undefined);
    const title = (): string => sent_title() ?? props.title;
    createEffect(
        () => props.title,
        () => {
            set_sent_title(undefined);
        },
    );

    function start(): void {
        set_draft(title());
        set_editing(true);
        flush();
        input?.focus();
    }

    function stop(): void {
        set_draft("");
        set_editing(false);
        flush();
        edit_button?.focus();
    }

    async function save(): Promise<void> {
        const new_title = draft().trim();
        stop();
        if (new_title === "" || new_title === title()) {
            return;
        }
        set_sent_title(new_title);
        if (!(await props.on_save(new_title))) {
            // To try again.
            set_sent_title(undefined);
            const has_focus = document.activeElement === edit_button;
            set_draft(new_title);
            set_editing(true);
            flush();
            // Unless the user went on elsewhere meanwhile.
            if (has_focus) {
                input?.focus();
            }
        }
    }

    return (
        <div class="widget-header">
            <Show
                when={editing() && props.can_edit}
                fallback={
                    <>
                        <h4 class="widget-title" dir="auto">
                            {title()}
                        </h4>
                        <Show when={props.can_edit}>
                            <button
                                ref={(element) => {
                                    edit_button = element;
                                }}
                                type="button"
                                class="widget-icon-button widget-edit-title"
                                aria-label={props.edit_label}
                                data-tooltip={props.edit_label}
                                onClick={start}
                            >
                                {pencil_icon()}
                            </button>
                        </Show>
                    </>
                }
            >
                <input
                    ref={(element) => {
                        input = element;
                    }}
                    type="text"
                    class="widget-input widget-title-input"
                    placeholder={props.placeholder}
                    aria-label={props.placeholder}
                    value={draft()}
                    onInput={(event) => {
                        set_draft(event.currentTarget.value);
                    }}
                    onKeyDown={(event) => {
                        // Keys typed here are not the app's shortcuts.
                        event.stopPropagation();
                        if (event.key === "Enter" && !event.isComposing) {
                            event.preventDefault();
                            void save();
                        } else if (event.key === "Escape") {
                            stop();
                        }
                    }}
                />
                <button
                    type="button"
                    class="widget-icon-button widget-title-cancel"
                    aria-label={$t({defaultMessage: "Cancel edit"})}
                    data-tooltip={$t({defaultMessage: "Cancel edit"})}
                    onClick={stop}
                >
                    {close_icon()}
                </button>
                <Show when={draft().trim() !== ""}>
                    <button
                        type="button"
                        class="widget-icon-button widget-title-save"
                        aria-label={$t({defaultMessage: "Save"})}
                        data-tooltip={$t({defaultMessage: "Save"})}
                        onClick={() => {
                            void save();
                        }}
                    >
                        {check_icon()}
                    </button>
                </Show>
            </Show>
        </div>
    );
}

// Whether the fields that add something to a widget are open. They
// open where the user had typed in them before.
export function create_widget_adding(options: {has_text: () => boolean; clear: () => void}): {
    is_open: Accessor<boolean>;
    start: () => void;
    stop: () => void;
    field_ref: (element: HTMLInputElement) => void;
    button_ref: (element: HTMLButtonElement) => void;
} {
    const [is_open, set_is_open] = createSignal(untrack(options.has_text));
    let field: HTMLInputElement | undefined;
    let button: HTMLButtonElement | undefined;
    return {
        is_open,
        start() {
            set_is_open(true);
            flush();
            field?.focus();
        },
        stop() {
            options.clear();
            set_is_open(false);
            flush();
            button?.focus();
        },
        field_ref(element) {
            field = element;
        },
        button_ref(element) {
            button = element;
        },
    };
}

// The button below a widget that opens those fields.
export function StartAddingButton(props: {
    label: string;
    adding: ReturnType<typeof create_widget_adding>;
}): JSX.Element {
    return (
        <Show when={!props.adding.is_open()}>
            <button
                ref={(element) => {
                    props.adding.button_ref(element);
                }}
                type="button"
                class="widget-start-adding"
                onClick={() => {
                    props.adding.start();
                }}
            >
                <PlusIcon class="app-icon" />
                {props.label}
            </button>
        </Show>
    );
}
