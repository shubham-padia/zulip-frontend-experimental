// The compose box's "Add saved snippet" tool, as zulip/zulip's
// saved_snippets_ui.ts (Apache-2.0): a list of the user's saved
// snippets, sorted by title, that inserts the chosen one's content
// at the cursor. Each snippet can be edited or deleted from the list,
// and its last option creates a new snippet, starting from the
// message being written. Ctrl+' (Cmd+' on a Mac) opens the list from
// the message field.

import "../controls/current_option.css";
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
    flush,
    onSettled,
} from "solid-js";

import {FilterField} from "../controls/filter_field.tsx";
import {IconButton} from "../controls/icon_button.tsx";
import {TextArea, text_area_formats} from "../controls/text_area.tsx";
import {create_form_value} from "../forms/form_value.ts";
import {$t} from "../i18n.ts";
import {EditLineIcon, MessageSquareTextIcon, PlusIcon, TrashIcon} from "../icons.tsx";
import {FormDialog} from "../layout/dialog.tsx";
import {move_menu_focus} from "../popovers/menu_keys.ts";
import {Popover} from "../popovers/popover.tsx";
import {use_app} from "../state/app_context.ts";
import type {SavedSnippet} from "../state/types.ts";
import {strcmp} from "../util.ts";

import type {ComposeTool} from "./compose_tool.ts";

// As the web app's get_options_for_dropdown_widget: by title, ignoring
// case.
export function sorted_saved_snippets(snippets: Record<number, SavedSnippet>): SavedSnippet[] {
    return Object.values(snippets).toSorted((a, b) =>
        strcmp(a.title.toLowerCase(), b.title.toLowerCase()),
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
        <FormDialog
            class="saved-snippet-dialog"
            title={props.dialog_title}
            submit_label={$t({defaultMessage: "Save"})}
            submit_disabled={!can_save()}
            on_submit={async () => props.on_save(trimmed())}
            on_close={props.on_close}
        >
            <label class="field-label" for={title_id}>
                {$t({defaultMessage: "Title"})}
            </label>
            <input
                id={title_id}
                type="text"
                class="field-input saved-snippet-title"
                value={title()}
                autocomplete="off"
                spellcheck="false"
                onInput={(event) => {
                    set_title(event.currentTarget.value);
                }}
            />
            <label class="field-label" for={content_id}>
                {$t({defaultMessage: "Content"})}
            </label>
            <TextArea
                formats={text_area_formats}
                id={content_id}
                class="saved-snippet-content"
                rows={4}
                value={content()}
                on_input={set_content}
            />
        </FormDialog>
    );
}

type DialogState =
    | {kind: "create"; content: string}
    | {kind: "edit"; snippet: SavedSnippet}
    | {kind: "delete"; snippet: SavedSnippet};

export function create_saved_snippets_tool(options: {
    // The message being written, which a new snippet starts from.
    content: () => string;
    insert_inline: (syntax: string) => void;
    focus: () => void;
}): ComposeTool {
    const {state, actions} = use_app();
    const [anchor, set_anchor] = createSignal<HTMLElement | undefined>(undefined);
    const [opened_by_keyboard, set_opened_by_keyboard] = createSignal(false);
    const [filter, set_filter] = createSignal("");
    const [dialog, set_dialog] = createSignal<DialogState | undefined>(undefined);

    const snippets = createMemo(() => sorted_saved_snippets(state.saved_snippets));
    const shown = createMemo(() => {
        const query = filter().trim().toLowerCase();
        return snippets().filter((snippet) => snippet.title.toLowerCase().includes(query));
    });

    function close_list(): void {
        set_anchor(undefined);
    }

    function open_dialog(next: DialogState): void {
        close_list();
        set_dialog(next);
    }

    function close_dialog(): void {
        set_dialog(undefined);
        // Nothing behind an open dialog can take the focus.
        flush();
        options.focus();
    }

    const view = (): JSX.Element => (
        <>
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
                            // Its keys open it from the message.
                            return_focus={opened_by_keyboard() ? options.focus : undefined}
                        >
                            <SavedSnippetsList
                                snippets={shown()}
                                has_snippets={snippets().length > 0}
                                filter={filter()}
                                focus_filter={!opened_by_keyboard()}
                                on_filter={set_filter}
                                on_insert={(snippet) => {
                                    close_list();
                                    options.insert_inline(snippet.content);
                                }}
                                on_edit={(snippet) => {
                                    open_dialog({kind: "edit", snippet});
                                }}
                                on_delete={(snippet) => {
                                    open_dialog({kind: "delete", snippet});
                                }}
                                on_create={() => {
                                    open_dialog({kind: "create", content: options.content()});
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
                            <FormDialog
                                class="saved-snippet-dialog"
                                title={$t({defaultMessage: "Delete saved snippet?"})}
                                submit_label={$t({defaultMessage: "Confirm"})}
                                submit_variant="danger"
                                on_submit={async () => actions.delete_saved_snippet(snippet().id)}
                                on_close={close_dialog}
                            >
                                <p>{$t({defaultMessage: "This action cannot be undone."})}</p>
                            </FormDialog>
                        )}
                    </Match>
                </Switch>
            </Portal>
        </>
    );

    return {
        class: "compose-saved-snippets-item",
        label: {defaultMessage: "Add saved snippet"},
        word: {defaultMessage: "Snippet"},
        icon: MessageSquareTextIcon,
        shortcut: {keys: ["Ctrl+'", "Cmd+'"], hint: "Ctrl '"},
        use(new_anchor, {by_keyboard}) {
            set_filter("");
            set_opened_by_keyboard(by_keyboard);
            set_anchor(new_anchor);
        },
        close: close_list,
        view,
    };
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
    // The filter, or the snippet with this id.
    const [focused, set_focused] = createSignal<"filter" | number | undefined>(undefined);

    onSettled(() => {
        if (props.focus_filter) {
            // After the popover focuses its first item.
            queueMicrotask(() => {
                filter_input?.focus({preventScroll: true});
            });
        }
    });

    // As in Zulip's dropdowns, the arrow keys go through the filter, the
    // snippets and the option to create one, and around.
    function on_arrow_key(event: KeyboardEvent & {currentTarget: HTMLElement}): void {
        const stops = [
            ...event.currentTarget.querySelectorAll<HTMLElement>(
                ".saved-snippets-filter-input, .saved-snippet-item, .saved-snippets-create",
            ),
        ];
        if (
            ["ArrowDown", "ArrowUp"].includes(event.key) &&
            !event.isComposing &&
            stops.some((stop) => stop === event.target)
        ) {
            move_menu_focus(stops, event.key);
            event.preventDefault();
            // The popover's own keys leave out the filter.
            event.stopPropagation();
        }
    }

    return (
        <div
            class="saved-snippets"
            onKeyDown={on_arrow_key}
            onFocusIn={(event) => {
                if (event.target === filter_input) {
                    set_focused("filter");
                }
            }}
            onFocusOut={() => {
                set_focused(undefined);
            }}
        >
            <FilterField
                class="saved-snippets-filter"
                input_class="saved-snippets-filter-input"
                value={props.filter}
                placeholder={$t({defaultMessage: "Filter"})}
                label={$t({defaultMessage: "Filter"})}
                input_ref={(element) => {
                    filter_input = element;
                }}
                on_input={props.on_filter}
                on_enter={() => {
                    const [first] = props.snippets;
                    if (first === undefined) {
                        props.on_create();
                    } else {
                        props.on_insert(first);
                    }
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
                    {(snippet, index) => (
                        <div
                            class={[
                                "saved-snippet-row",
                                {
                                    // The one that Enter inserts.
                                    "current-option":
                                        focused() === "filter"
                                            ? index() === 0
                                            : focused() === snippet.id,
                                },
                            ]}
                            data-saved-snippet-id={snippet.id}
                        >
                            <button
                                type="button"
                                class="popover-menu-item saved-snippet-item"
                                // Inserting focuses the message field,
                                // not the button.
                                data-keep-open=""
                                onFocus={() => {
                                    set_focused(snippet.id);
                                }}
                                onClick={() => {
                                    props.on_insert(snippet);
                                }}
                            >
                                <span
                                    dir="auto"
                                    class="saved-snippet-item-title"
                                    data-tooltip={snippet.title}
                                    data-tooltip-truncated=""
                                >
                                    {snippet.title}
                                </span>
                                <span dir="auto" class="saved-snippet-item-content">
                                    {snippet.content}
                                </span>
                            </button>
                            <span class="saved-snippet-buttons">
                                <IconButton
                                    class="saved-snippet-edit"
                                    label={$t({defaultMessage: "Edit snippet"})}
                                    icon={EditLineIcon}
                                    onClick={() => {
                                        props.on_edit(snippet);
                                    }}
                                />
                                <IconButton
                                    class="saved-snippet-delete"
                                    label={$t({defaultMessage: "Delete snippet"})}
                                    icon={TrashIcon}
                                    tone="danger"
                                    onClick={() => {
                                        props.on_delete(snippet);
                                    }}
                                />
                            </span>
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
