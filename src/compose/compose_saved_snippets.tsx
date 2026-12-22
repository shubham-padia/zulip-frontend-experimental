// The compose box's "Add saved snippet" button, as zulip/zulip's
// saved_snippets_ui.ts (Apache-2.0): a list of the user's saved
// snippets, sorted by title, that inserts the chosen one's content
// at the cursor. Each snippet can be edited or deleted from the list,
// and its last option creates a new snippet, starting from the
// message being written. Ctrl+' (Cmd+' on a Mac) opens the list from
// the message field.

import "./compose_saved_snippets.css";

import type {JSX} from "@solidjs/web";
import {Portal} from "@solidjs/web";
import {
    For,
    Match,
    Show,
    Switch,
    createMemo,
    createSignal,
    createUniqueId,
    onSettled,
} from "solid-js";

import {ApiError} from "../api/client.ts";
import {create_form_value} from "../forms/form_value.ts";
import {hotkey_priority, use_hotkeys} from "../hotkeys/hotkey_dispatcher.ts";
import {$t} from "../i18n.ts";
import {EditIcon, MessageSquareTextIcon, PlusIcon, TrashIcon} from "../icons.tsx";
import {Popover} from "../popovers/popover.tsx";
import {use_app} from "../state/app_context.ts";
import type {SavedSnippet} from "../state/types.ts";

// As the web app's get_options_for_dropdown_widget: by title, ignoring
// case.
export function sorted_saved_snippets(snippets: Record<number, SavedSnippet>): SavedSnippet[] {
    return Object.values(snippets).toSorted((a, b) => {
        const title_a = a.title.toLowerCase();
        const title_b = b.title.toLowerCase();
        if (title_a === title_b) {
            return 0;
        }
        return title_a < title_b ? -1 : 1;
    });
}

function error_text(error: unknown): string {
    // The server's message is already in the user's language.
    return error instanceof ApiError && error.message !== ""
        ? error.message
        : $t({defaultMessage: "Could not reach the Zulip server."});
}

// A modal dialog with a form, as the web app's dialog_widget.
function SnippetDialog(props: {
    title: string;
    submit_label: string;
    submit_variant?: "primary" | "danger";
    submit_disabled?: boolean;
    // Rejects with the error to show; resolves to close.
    on_submit: () => Promise<void>;
    on_close: () => void;
    children: JSX.Element;
}): JSX.Element {
    const title_id = createUniqueId();
    const [submitting, set_submitting] = createSignal(false);
    const [error, set_error] = createSignal<string | undefined>(undefined);
    let dialog: HTMLDialogElement | undefined;

    onSettled(() => {
        dialog?.showModal();
        return () => {
            dialog?.close();
        };
    });

    const submit = async (): Promise<void> => {
        set_submitting(true);
        set_error(undefined);
        try {
            await props.on_submit();
            props.on_close();
        } catch (error_) {
            set_error(error_text(error_));
        } finally {
            set_submitting(false);
        }
    };

    return (
        <dialog
            ref={(element) => {
                dialog = element;
            }}
            class="saved-snippet-dialog"
            aria-labelledby={title_id}
            onCancel={(event) => {
                event.preventDefault();
                props.on_close();
            }}
            onClick={(event) => {
                if (event.target === event.currentTarget) {
                    props.on_close();
                }
            }}
        >
            <form
                class="saved-snippet-dialog-form"
                onSubmit={(event) => {
                    event.preventDefault();
                    if (props.submit_disabled !== true && !submitting()) {
                        void submit();
                    }
                }}
            >
                <h2 id={title_id} class="saved-snippet-dialog-title">
                    {props.title}
                </h2>
                {props.children}
                <Show when={error()}>
                    {(message) => (
                        <p class="saved-snippet-dialog-error" role="alert">
                            {message()}
                        </p>
                    )}
                </Show>
                <div class="saved-snippet-dialog-buttons">
                    <button
                        type="button"
                        class="saved-snippet-dialog-button saved-snippet-dialog-cancel"
                        onClick={() => {
                            props.on_close();
                        }}
                    >
                        {$t({defaultMessage: "Cancel"})}
                    </button>
                    <button
                        type="submit"
                        class={[
                            "saved-snippet-dialog-button",
                            "saved-snippet-dialog-submit",
                            {"saved-snippet-dialog-danger": props.submit_variant === "danger"},
                        ]}
                        disabled={submitting() || props.submit_disabled === true}
                    >
                        {props.submit_label}
                    </button>
                </div>
            </form>
        </dialog>
    );
}

// The title and content fields of creating or editing a snippet. As
// in the web app, Save needs both, trimmed, and for an edit, a change.
function SnippetForm(props: {
    dialog_title: string;
    initial: {title: string; content: string};
    require_change: boolean;
    on_save: (snippet: {title: string; content: string}) => Promise<void>;
    on_close: () => void;
}): JSX.Element {
    const [title, set_title] = create_form_value(() => props.initial.title);
    const [content, set_content] = create_form_value(() => props.initial.content);
    const title_id = createUniqueId();
    const content_id = createUniqueId();
    const trimmed = (): {title: string; content: string} => ({
        title: title().trim(),
        content: content().trim(),
    });
    const can_save = (): boolean => {
        const snippet = trimmed();
        if (snippet.title === "" || snippet.content === "") {
            return false;
        }
        return (
            !props.require_change ||
            snippet.title !== props.initial.title ||
            snippet.content !== props.initial.content
        );
    };

    return (
        <SnippetDialog
            title={props.dialog_title}
            submit_label={$t({defaultMessage: "Save"})}
            submit_disabled={!can_save()}
            on_submit={async () => props.on_save(trimmed())}
            on_close={props.on_close}
        >
            <label class="saved-snippet-dialog-label" for={title_id}>
                {$t({defaultMessage: "Title"})}
            </label>
            <input
                id={title_id}
                type="text"
                class="saved-snippet-dialog-input saved-snippet-title"
                value={title()}
                autocomplete="off"
                spellcheck="false"
                autofocus
                onInput={(event) => {
                    set_title(event.currentTarget.value);
                }}
            />
            <label class="saved-snippet-dialog-label" for={content_id}>
                {$t({defaultMessage: "Content"})}
            </label>
            <textarea
                id={content_id}
                class="saved-snippet-dialog-input saved-snippet-content"
                rows={4}
                value={content()}
                onInput={(event) => {
                    set_content(event.currentTarget.value);
                }}
            />
        </SnippetDialog>
    );
}

type DialogState =
    | {kind: "create"; content: string}
    | {kind: "edit"; snippet: SavedSnippet}
    | {kind: "delete"; snippet: SavedSnippet};

export function ComposeSavedSnippetsButton(props: {
    disabled: boolean;
    is_mac: boolean;
    // The message being written, which a new snippet starts from.
    content: () => string;
    insert_inline: (syntax: string) => void;
    focus: () => void;
}): JSX.Element {
    const {state, actions} = use_app();
    const [anchor, set_anchor] = createSignal<HTMLButtonElement | undefined>(undefined);
    const [opened_by_keyboard, set_opened_by_keyboard] = createSignal(false);
    const [filter, set_filter] = createSignal("");
    const [dialog, set_dialog] = createSignal<DialogState | undefined>(undefined);
    let button: HTMLButtonElement | undefined;

    const snippets = createMemo(() => sorted_saved_snippets(state.saved_snippets));
    const shown = createMemo(() => {
        const query = filter().trim().toLowerCase();
        return snippets().filter((snippet) => snippet.title.toLowerCase().includes(query));
    });

    function open(by_keyboard: boolean): void {
        set_filter("");
        set_opened_by_keyboard(by_keyboard);
        set_anchor(button);
    }

    function close_list(): void {
        set_anchor(undefined);
    }

    function open_dialog(next: DialogState): void {
        close_list();
        set_dialog(next);
    }

    function close_dialog(): void {
        set_dialog(undefined);
        props.focus();
    }

    // As the web app, only from the message field of this compose box.
    use_hotkeys({
        keys: ["Ctrl+'", "Cmd+'"],
        priority: hotkey_priority.compose,
        while_typing: true,
        run() {
            const form = button?.closest("form");
            if (
                props.disabled ||
                button === undefined ||
                form === null ||
                form === undefined ||
                !(document.activeElement instanceof HTMLTextAreaElement) ||
                !form.contains(document.activeElement)
            ) {
                return false;
            }
            open(true);
            return true;
        },
    });

    return (
        <>
            <button
                ref={(element) => {
                    button = element;
                }}
                type="button"
                class="compose-toolbar-button compose-saved-snippets-button"
                aria-label={$t({defaultMessage: "Add saved snippet"})}
                data-tooltip={$t({defaultMessage: "Add saved snippet"})}
                data-tooltip-hotkey="Ctrl '"
                aria-haspopup="dialog"
                aria-expanded={anchor() === undefined ? "false" : "true"}
                aria-keyshortcuts={props.is_mac ? "Meta+'" : "Control+'"}
                disabled={props.disabled}
                onClick={() => {
                    if (anchor() === undefined) {
                        open(false);
                    } else {
                        close_list();
                    }
                }}
            >
                <MessageSquareTextIcon class="compose-toolbar-icon" />
            </button>
            <Show when={anchor()}>
                {(current) => (
                    // Out of the toolbar, whose arrow keys move
                    // between its buttons.
                    <Portal>
                        <Popover
                            anchor={current()}
                            placement="bottom-start"
                            label={$t({defaultMessage: "Saved snippets"})}
                            role="dialog"
                            class="saved-snippets-popover"
                            on_close={close_list}
                        >
                            <SavedSnippetsList
                                snippets={shown()}
                                has_snippets={snippets().length > 0}
                                filter={filter()}
                                focus_filter={!opened_by_keyboard()}
                                on_filter={set_filter}
                                on_insert={(snippet) => {
                                    close_list();
                                    props.insert_inline(snippet.content);
                                }}
                                on_edit={(snippet) => {
                                    open_dialog({kind: "edit", snippet});
                                }}
                                on_delete={(snippet) => {
                                    open_dialog({kind: "delete", snippet});
                                }}
                                on_create={() => {
                                    open_dialog({kind: "create", content: props.content()});
                                }}
                            />
                        </Popover>
                    </Portal>
                )}
            </Show>
            <Portal>
                <Switch>
                    <Match
                        when={(() => {
                            const current = dialog();
                            return current?.kind === "create" ? current : undefined;
                        })()}
                    >
                        {(current) => (
                            <SnippetForm
                                dialog_title={$t({defaultMessage: "Create a new saved snippet"})}
                                initial={{title: "", content: current().content}}
                                require_change={false}
                                on_save={async (snippet) => actions.create_saved_snippet(snippet)}
                                on_close={close_dialog}
                            />
                        )}
                    </Match>
                    <Match
                        when={(() => {
                            const current = dialog();
                            return current?.kind === "edit" ? current.snippet : undefined;
                        })()}
                    >
                        {(snippet) => (
                            <SnippetForm
                                dialog_title={$t({defaultMessage: "Edit saved snippet"})}
                                initial={{title: snippet().title, content: snippet().content}}
                                require_change
                                on_save={async (change) =>
                                    actions.edit_saved_snippet(snippet().id, change)
                                }
                                on_close={close_dialog}
                            />
                        )}
                    </Match>
                    <Match
                        when={(() => {
                            const current = dialog();
                            return current?.kind === "delete" ? current.snippet : undefined;
                        })()}
                    >
                        {(snippet) => (
                            <SnippetDialog
                                title={$t({defaultMessage: "Delete saved snippet?"})}
                                submit_label={$t({defaultMessage: "Confirm"})}
                                submit_variant="danger"
                                on_submit={async () => actions.delete_saved_snippet(snippet().id)}
                                on_close={close_dialog}
                            >
                                <p class="saved-snippet-dialog-text">
                                    {$t({defaultMessage: "This action cannot be undone."})}
                                </p>
                            </SnippetDialog>
                        )}
                    </Match>
                </Switch>
            </Portal>
        </>
    );
}

function SavedSnippetsList(props: {
    snippets: SavedSnippet[];
    has_snippets: boolean;
    filter: string;
    // Opened with the mouse, the filter takes focus; with the
    // keyboard, the first snippet does, as in the web app.
    focus_filter: boolean;
    on_filter: (query: string) => void;
    on_insert: (snippet: SavedSnippet) => void;
    on_edit: (snippet: SavedSnippet) => void;
    on_delete: (snippet: SavedSnippet) => void;
    on_create: () => void;
}): JSX.Element {
    let filter_input: HTMLInputElement | undefined;

    onSettled(() => {
        if (props.focus_filter) {
            // After the popover focuses its first item.
            queueMicrotask(() => {
                filter_input?.focus({preventScroll: true});
            });
        }
    });

    return (
        <div class="saved-snippets">
            <input
                ref={(element) => {
                    filter_input = element;
                }}
                type="text"
                class="saved-snippets-filter"
                placeholder={$t({defaultMessage: "Filter"})}
                aria-label={$t({defaultMessage: "Filter saved snippets"})}
                autocomplete="off"
                value={props.filter}
                onInput={(event) => {
                    props.on_filter(event.currentTarget.value);
                }}
            />
            <div class="saved-snippets-list">
                <For
                    each={props.snippets}
                    fallback={
                        <p class="saved-snippets-empty">
                            {props.has_snippets
                                ? $t({defaultMessage: "No matching results"})
                                : $t({defaultMessage: "No saved snippets"})}
                        </p>
                    }
                >
                    {(snippet) => (
                        <div class="saved-snippet-row" data-saved-snippet-id={snippet.id}>
                            <button
                                type="button"
                                class="popover-menu-item saved-snippet-item"
                                // Inserting focuses the message field,
                                // not the button.
                                data-keep-open=""
                                onClick={() => {
                                    props.on_insert(snippet);
                                }}
                            >
                                <span class="saved-snippet-text">
                                    <span class="saved-snippet-item-title">{snippet.title}</span>
                                    <span class="saved-snippet-item-content">
                                        {snippet.content}
                                    </span>
                                </span>
                            </button>
                            <button
                                type="button"
                                class="saved-snippet-icon-button"
                                aria-label={$t({defaultMessage: "Edit snippet"})}
                                data-tooltip={$t({defaultMessage: "Edit snippet"})}
                                onClick={() => {
                                    props.on_edit(snippet);
                                }}
                            >
                                <EditIcon class="saved-snippet-icon" />
                            </button>
                            <button
                                type="button"
                                class="saved-snippet-icon-button saved-snippet-delete"
                                aria-label={$t({defaultMessage: "Delete snippet"})}
                                data-tooltip={$t({defaultMessage: "Delete snippet"})}
                                onClick={() => {
                                    props.on_delete(snippet);
                                }}
                            >
                                <TrashIcon class="saved-snippet-icon" />
                            </button>
                        </div>
                    )}
                </For>
            </div>
            <div class="popover-menu-separator" role="separator" />
            <button
                type="button"
                class="popover-menu-item saved-snippets-create"
                data-keep-open=""
                onClick={() => {
                    props.on_create();
                }}
            >
                <PlusIcon class="popover-menu-item-icon" />
                <span class="popover-menu-item-label">
                    {$t({defaultMessage: "Create a new saved snippet"})}
                </span>
            </button>
        </div>
    );
}
