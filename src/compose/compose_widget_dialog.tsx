// The dialogs that start a poll or a collaborative to-do list from
// the compose box, as zulip/zulip's add_poll_modal.hbs and
// add_todo_list_modal.hbs (Apache-2.0), in the Frosted dialog look:
// a question or title, and a list of options or tasks that grows a
// new empty row as the user types in the last one.

import "./compose_controls.css";

import type {JSX} from "@solidjs/web";
import {For, Show, createSignal, createStore, createUniqueId, onSettled, untrack} from "solid-js";

import {hotkey_priority, use_hotkeys} from "../hotkeys/hotkey_dispatcher.ts";
import {$t} from "../i18n.ts";
import {CloseIcon, TrashIcon} from "../icons.tsx";

import {poll_message_content, todo_message_content} from "./compose_widgets.ts";

export type ComposeWidgetKind = "poll" | "todo";

type Row = {id: number; name: string; description: string};

// As Zulip's templates, the list starts with three empty rows.
const INITIAL_ROWS = 3;

export function ComposeWidgetDialog(props: {
    kind: ComposeWidgetKind;
    on_submit: (content: string) => void;
    on_close: () => void;
}): JSX.Element {
    const title_id = createUniqueId();
    const heading_id = createUniqueId();
    const list_label_id = createUniqueId();
    const is_poll = (): boolean => props.kind === "poll";
    let next_row_id = 0;
    const new_row = (): Row => {
        next_row_id += 1;
        return {id: next_row_id, name: "", description: ""};
    };
    const [heading, set_heading] = createSignal(
        untrack(() => (props.kind === "poll" ? "" : $t({defaultMessage: "Task list"}))),
    );
    // A store, so that typing in a row keeps the row's fields.
    const [rows, set_rows] = createStore<Row[]>(
        Array.from({length: INITIAL_ROWS}, () => new_row()),
    );
    const [error, set_error] = createSignal<string | undefined>(undefined);
    let dialog: HTMLDialogElement | undefined;
    let heading_input: HTMLInputElement | undefined;

    use_hotkeys({
        keys: ["Escape"],
        priority: hotkey_priority.overlay,
        while_typing: true,
        overlay: () => dialog,
        run() {
            props.on_close();
            return true;
        },
    });

    onSettled(() => {
        const element = dialog!;
        try {
            element.showModal();
        } catch {
            // Without showModal, as in the unit tests' DOM, it opens
            // in place.
            element.open = true;
        }
        // As Zulip, the poll's question gets focus, and the to-do
        // list's default title is selected to type over.
        if (props.kind === "poll") {
            heading_input?.focus();
        } else {
            heading_input?.select();
        }
    });

    function update_row(id: number, change: Partial<Row>): void {
        set_rows((draft) => {
            const row = draft.find((other) => other.id === id);
            if (row === undefined) {
                return;
            }
            Object.assign(row, change);
            // Typing a name in the last row adds an empty row after it.
            if (draft.at(-1) === row && change.name !== undefined) {
                draft.push(new_row());
            }
        });
        set_error(undefined);
    }

    function submit(): void {
        if (is_poll()) {
            if (heading().trim() === "") {
                set_error($t({defaultMessage: "Please enter a question."}));
                return;
            }
            props.on_submit(
                poll_message_content(
                    heading(),
                    rows.map((row) => row.name),
                ),
            );
            return;
        }
        if (rows.some((row) => row.name.trim() === "" && row.description.trim() !== "")) {
            set_error($t({defaultMessage: "Please enter task title."}));
            return;
        }
        props.on_submit(todo_message_content(heading(), rows));
    }

    return (
        <dialog
            ref={(element) => {
                dialog = element;
            }}
            class="compose-widget-dialog"
            aria-labelledby={title_id}
            onCancel={(event) => {
                event.preventDefault();
                props.on_close();
            }}
            onClick={(event) => {
                // A click on the backdrop, outside the dialog's box.
                if (event.target === event.currentTarget) {
                    props.on_close();
                }
            }}
        >
            <form
                class="compose-widget-form"
                onSubmit={(event) => {
                    event.preventDefault();
                    submit();
                }}
            >
                <div class="compose-widget-header">
                    <h2 id={title_id} class="compose-widget-title">
                        {is_poll()
                            ? $t({defaultMessage: "Create a poll"})
                            : $t({defaultMessage: "Create a collaborative to-do list"})}
                    </h2>
                    <button
                        type="button"
                        class="compose-widget-close"
                        aria-label={$t({defaultMessage: "Close"})}
                        data-tooltip={$t({defaultMessage: "Close"})}
                        onClick={() => {
                            props.on_close();
                        }}
                    >
                        <CloseIcon class="compose-widget-close-icon" />
                    </button>
                </div>
                <label class="compose-widget-label" for={heading_id}>
                    {is_poll()
                        ? $t({defaultMessage: "Question"})
                        : $t({defaultMessage: "To-do list title"})}
                </label>
                <input
                    ref={(element) => {
                        heading_input = element;
                    }}
                    id={heading_id}
                    type="text"
                    autocomplete="off"
                    class="compose-control-input compose-widget-heading-input"
                    placeholder={is_poll() ? $t({defaultMessage: "Your question"}) : undefined}
                    value={heading()}
                    onInput={(event) => {
                        set_heading(event.currentTarget.value);
                        set_error(undefined);
                    }}
                />
                <span id={list_label_id} class="compose-widget-label">
                    {is_poll() ? $t({defaultMessage: "Options"}) : $t({defaultMessage: "Tasks"})}
                </span>
                <p class="compose-widget-hint">
                    {is_poll()
                        ? $t({
                              defaultMessage:
                                  "Anyone can add more options after the poll is posted.",
                          })
                        : $t({
                              defaultMessage:
                                  "Anyone can add more tasks after the to-do list is posted.",
                          })}
                </p>
                <ul class="compose-widget-rows" aria-labelledby={list_label_id}>
                    <For each={rows}>
                        {(row) => (
                            <li class="compose-widget-row">
                                <input
                                    type="text"
                                    class="compose-control-input compose-widget-row-input"
                                    aria-label={
                                        is_poll()
                                            ? $t({defaultMessage: "Option"})
                                            : $t({defaultMessage: "Task"})
                                    }
                                    placeholder={
                                        is_poll()
                                            ? $t({defaultMessage: "New option"})
                                            : $t({defaultMessage: "New task"})
                                    }
                                    value={row.name}
                                    onInput={(event) => {
                                        update_row(row.id, {name: event.currentTarget.value});
                                    }}
                                />
                                <Show when={!is_poll()}>
                                    <input
                                        type="text"
                                        class="compose-control-input compose-widget-row-description"
                                        aria-label={$t({defaultMessage: "Task description"})}
                                        placeholder={$t({
                                            defaultMessage: "Task description (optional)",
                                        })}
                                        disabled={row.name === ""}
                                        value={row.description}
                                        onInput={(event) => {
                                            update_row(row.id, {
                                                description: event.currentTarget.value,
                                            });
                                        }}
                                    />
                                </Show>
                                <button
                                    type="button"
                                    class="compose-widget-row-delete"
                                    aria-label={$t({defaultMessage: "Delete"})}
                                    data-tooltip={$t({defaultMessage: "Delete"})}
                                    onClick={() => {
                                        set_rows((draft) => {
                                            const index = draft.findIndex(
                                                (other) => other.id === row.id,
                                            );
                                            draft.splice(index, 1);
                                        });
                                    }}
                                >
                                    <TrashIcon class="compose-widget-row-delete-icon" />
                                </button>
                            </li>
                        )}
                    </For>
                </ul>
                <Show when={error()}>
                    {(message) => (
                        <p class="compose-widget-error" role="alert">
                            {message()}
                        </p>
                    )}
                </Show>
                <div class="compose-widget-buttons">
                    <button
                        type="button"
                        class="compose-control-button compose-control-button-plain"
                        onClick={() => {
                            props.on_close();
                        }}
                    >
                        {$t({defaultMessage: "Cancel"})}
                    </button>
                    <button
                        type="submit"
                        class="compose-control-button compose-control-button-primary compose-widget-submit"
                        disabled={is_poll() && heading().trim() === ""}
                    >
                        {is_poll()
                            ? $t({defaultMessage: "Add poll"})
                            : $t({defaultMessage: "Create to-do list"})}
                    </button>
                </div>
            </form>
        </dialog>
    );
}
