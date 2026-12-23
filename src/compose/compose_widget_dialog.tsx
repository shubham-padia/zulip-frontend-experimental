// The dialogs that start a poll or a collaborative to-do list from
// the compose box, as zulip/zulip's add_poll_modal.hbs and
// add_todo_list_modal.hbs (Apache-2.0), in the Frosted dialog look:
// a question or title, and a list of options or tasks that grows a
// new empty row as the user types in the last one. The rows can be put
// in another order, as in widget_modal.ts, except for the last one.

import "./compose_controls.css";

import type {JSX} from "@solidjs/web";
import {For, Show, createMemo, createSignal, createStore, createUniqueId, untrack} from "solid-js";

import {UserError} from "../api/error_text.ts";
import {IconButton} from "../controls/icon_button.tsx";
import {create_row_reorder} from "../controls/row_reorder.tsx";
import {$t} from "../i18n.ts";
import {TrashIcon} from "../icons.tsx";
import {FormDialog} from "../layout/dialog.tsx";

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
    }

    const lacks_question = (): boolean => is_poll() && heading().trim() === "";
    const last_id = (): number | undefined => rows.at(-1)?.id;
    const reorder = create_row_reorder({
        ids: () => rows.slice(0, -1).map((row) => row.id),
        on_reorder(ids) {
            // The last row is not in the order, and stays last.
            const position = (row: Row): number =>
                ids.includes(row.id) ? ids.indexOf(row.id) : ids.length;
            set_rows((draft) => {
                draft.sort((a, b) => position(a) - position(b));
            });
            return true;
        },
    });
    // As they show while one of them is dragged.
    const ordered_rows = createMemo(() => {
        const order = reorder.order();
        return [...order.flatMap((id) => rows.filter((row) => row.id === id)), ...rows.slice(-1)];
    });

    function submit(): void {
        if (is_poll()) {
            if (lacks_question()) {
                throw new UserError($t({defaultMessage: "Please enter a question."}));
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
            throw new UserError($t({defaultMessage: "Please enter task title."}));
        }
        props.on_submit(todo_message_content(heading(), rows));
    }

    // As Zulip, the poll's question gets the focus, and the to-do
    // list's default title is selected to type over.
    function focus_heading(dialog: HTMLDialogElement): void {
        const input = dialog.querySelector<HTMLInputElement>(
            ":scope .compose-widget-heading-input",
        );
        if (is_poll()) {
            input?.focus();
        } else {
            input?.select();
        }
    }

    return (
        <FormDialog
            class="compose-widget-dialog"
            title={
                is_poll()
                    ? $t({defaultMessage: "Create a poll"})
                    : $t({defaultMessage: "Create a collaborative to-do list"})
            }
            help_url={is_poll() ? "/help/create-a-poll" : "/help/collaborative-to-do-lists"}
            submit_label={
                is_poll()
                    ? $t({defaultMessage: "Add poll"})
                    : $t({defaultMessage: "Create to-do list"})
            }
            submit_disabled={lacks_question()}
            submit_disabled_reason={$t({defaultMessage: "Please enter a question."})}
            on_submit={submit}
            on_open={focus_heading}
            on_close={props.on_close}
        >
            <label class="field-label" for={heading_id}>
                {is_poll()
                    ? $t({defaultMessage: "Question"})
                    : $t({defaultMessage: "To-do list title"})}
            </label>
            <input
                id={heading_id}
                type="text"
                autocomplete="off"
                class="field-input compose-widget-heading-input"
                placeholder={is_poll() ? $t({defaultMessage: "Your question"}) : undefined}
                value={heading()}
                onInput={(event) => {
                    set_heading(event.currentTarget.value);
                }}
            />
            <span id={list_label_id} class="field-label">
                {is_poll() ? $t({defaultMessage: "Options"}) : $t({defaultMessage: "Tasks"})}
            </span>
            <p class="compose-widget-hint">
                {is_poll()
                    ? $t({
                          defaultMessage: "Anyone can add more options after the poll is posted.",
                      })
                    : $t({
                          defaultMessage:
                              "Anyone can add more tasks after the to-do list is posted.",
                      })}
            </p>
            <ul class="compose-widget-rows" aria-labelledby={list_label_id}>
                <For each={ordered_rows()}>
                    {(row) => (
                        <li
                            class={[
                                "compose-widget-row",
                                {"compose-widget-row-dragged": reorder.dragged() === row.id},
                            ]}
                            {...reorder.row_props(row.id)}
                        >
                            <input
                                type="text"
                                class="field-input compose-widget-row-input"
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
                                    class="field-input compose-widget-row-description"
                                    aria-label={$t({defaultMessage: "Task description"})}
                                    placeholder={$t({
                                        defaultMessage: "Task description (optional)",
                                    })}
                                    disabled={row.name === ""}
                                    data-tooltip={
                                        row.name === ""
                                            ? $t({
                                                  defaultMessage:
                                                      "Enter a task before adding a description.",
                                              })
                                            : undefined
                                    }
                                    value={row.description}
                                    onInput={(event) => {
                                        update_row(row.id, {
                                            description: event.currentTarget.value,
                                        });
                                    }}
                                />
                            </Show>
                            <IconButton
                                class="compose-widget-row-delete"
                                label={$t({defaultMessage: "Delete"})}
                                icon={TrashIcon}
                                tone="danger"
                                onClick={() => {
                                    set_rows((draft) => {
                                        const index = draft.findIndex(
                                            (other) => other.id === row.id,
                                        );
                                        draft.splice(index, 1);
                                    });
                                }}
                            />
                            {/* Shown first, but last with Tab, so that Tab goes
                                from one field to the next. */}
                            <Show
                                when={row.id !== last_id()}
                                fallback={<span class="compose-widget-row-no-handle" />}
                            >
                                <reorder.Handle
                                    id={row.id}
                                    label={
                                        is_poll()
                                            ? $t({defaultMessage: "Move option"})
                                            : $t({defaultMessage: "Move task"})
                                    }
                                />
                            </Show>
                        </li>
                    )}
                </For>
            </ul>
        </FormDialog>
    );
}
