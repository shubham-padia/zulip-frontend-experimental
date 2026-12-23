// Controls the poll and todo list widgets share: a title the
// widget's author can edit, as in Zulip's poll_widget.ts and
// todo_widget.ts (Apache-2.0).

import type {JSX} from "@solidjs/web";
import {Show, createEffect, createSignal, flush, untrack} from "solid-js";

import {$t} from "../i18n.ts";
import {check_icon, close_icon, pencil_icon} from "../rendered_markdown/dom_icons.ts";

export function EditableWidgetTitle(props: {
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
    const [editing, set_editing] = createSignal(untrack(() => props.start_editing));
    const [draft, set_draft] = createSignal("");
    let input: HTMLInputElement | undefined;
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

    async function save(): Promise<void> {
        const new_title = draft().trim();
        set_editing(false);
        if (new_title === "" || new_title === title()) {
            return;
        }
        set_sent_title(new_title);
        if (!(await props.on_save(new_title))) {
            // To try again.
            set_sent_title(undefined);
            set_editing(true);
        }
    }

    return (
        <div class="widget-header">
            <Show
                when={editing() && props.can_edit}
                fallback={
                    <>
                        <h4 class="widget-title">{title()}</h4>
                        <Show when={props.can_edit}>
                            <button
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
                            set_editing(false);
                        }
                    }}
                />
                <button
                    type="button"
                    class="widget-icon-button widget-title-cancel"
                    aria-label={$t({defaultMessage: "Cancel edit"})}
                    data-tooltip={$t({defaultMessage: "Cancel edit"})}
                    onClick={() => {
                        set_editing(false);
                    }}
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
