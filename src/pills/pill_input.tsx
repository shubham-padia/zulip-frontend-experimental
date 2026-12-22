// A pill for each chosen item, and an input that suggests more, as
// the web app's input_pill.ts with a pill_typeahead.ts typeahead.
// Enter or Tab picks the highlighted suggestion; pill_list.tsx has the
// keys of the pills. Suggestions show while the input has the focus; for an empty input, only where get_suggestions gives
// some, as the web app's channel pills do, and then Tab moves on
// rather than picks.
//
// With create_pills_from_text, as the web app's email pills, Enter, a
// comma and pasting make pills of the text itself. What cannot become a
// pill stays in the input, marked invalid until it is edited.

import "./pill_input.css";

import type {JSX} from "@solidjs/web";
import {For, Show, createMemo, createSignal, createUniqueId} from "solid-js";

import {$t} from "../i18n.ts";
import {ExpandDiagonalIcon} from "../icons.tsx";
import type {CardTarget} from "../popovers/popover_state.ts";
import {
    TypeaheadList,
    create_typeahead_navigation,
    typeahead_option_id,
} from "../typeahead/typeahead_list.tsx";

import {PillButton, PillItem, PillList, focus_last_pill} from "./pill_list.tsx";
import {text_after_paste} from "./pill_text.ts";

export type Pill = {
    // Unique among the pills, such as "user:8".
    key: string;
    name: string;
    // What copying the pill copies, if not its name.
    text?: string;
    // The pill's image or icon, before its name.
    image?: () => JSX.Element;
    // What follows its name, such as the UserPillMarks.
    marks?: () => JSX.Element;
    class?: string;
    // Data attributes, such as data-user-id.
    data?: Record<string, string>;
    // What a click on the pill shows.
    card?: CardTarget;
    // Whether the pill has a button to put what it holds in its
    // place, as a group's members.
    expandable?: boolean;
};

export function PillInput<T>(props: {
    pills: readonly Pill[];
    on_remove: (index: number) => void;
    on_expand?: (index: number) => void;
    // The suggestions for what is typed.
    get_suggestions: (query: string) => readonly T[];
    on_choose: (item: T) => void;
    render_suggestion: (item: T) => JSX.Element;
    suggestions_label: string;
    // Where the suggestions open: under the input unless asked.
    placement?: "above" | "below" | undefined;
    placeholder: string;
    // The pills' list's name, and the input's, if not its placeholder.
    label: string;
    input_label?: string;
    disabled?: boolean | undefined;
    id?: string | undefined;
    // Makes pills of text, and gives back the text that could not
    // become one.
    create_pills_from_text?: (text: string) => string;
    // Whether to mark pasted text that is no pill. Without it, the
    // user can go on with the suggestions for it.
    flag_invalid_paste?: boolean;
    // The input's text, for a form that reads or clears it.
    text?: string;
    on_text_change?: (text: string) => void;
}): JSX.Element {
    const list_id = createUniqueId();
    const [own_text, set_own_text] = createSignal("");
    const query = (): string => props.text ?? own_text();
    function set_query(text: string): void {
        set_own_text(text);
        props.on_text_change?.(text);
    }
    const [invalid, set_invalid] = createSignal(false);
    const [shaking, set_shaking] = createSignal(false);
    const [open, set_open] = createSignal(false);
    let input: HTMLInputElement | undefined;
    let pill_list: HTMLElement | undefined;

    const suggestions = createMemo(() => (open() ? props.get_suggestions(query()) : []));
    const navigation = create_typeahead_navigation(suggestions);
    const shown = (): boolean => suggestions().length > 0;

    function choose(item: T): void {
        props.on_choose(item);
        set_query("");
        input!.value = "";
        input!.focus();
    }

    function create_from_text(text: string, flag_invalid: boolean): void {
        if (props.create_pills_from_text === undefined || text.trim() === "") {
            return;
        }
        const rest = props.create_pills_from_text(text).trim();
        set_query(rest);
        input!.value = rest;
        const is_flagged = flag_invalid && rest !== "";
        set_invalid(is_flagged);
        set_shaking(is_flagged);
    }

    // Whether a comma typed after the text made a pill of all of it. A
    // comma may also be part of an email's name, so text that is not
    // complete yet is left as it is, without a mark.
    function create_on_comma(): boolean {
        const text = input!.value;
        if (
            props.create_pills_from_text === undefined ||
            text.trim() === "" ||
            input!.selectionStart !== text.length ||
            props.create_pills_from_text(text).trim() !== ""
        ) {
            return false;
        }
        set_query("");
        input!.value = "";
        return true;
    }

    function on_paste(event: ClipboardEvent): void {
        const text = text_after_paste(event);
        if (props.create_pills_from_text === undefined || text === undefined) {
            return;
        }
        event.preventDefault();
        create_from_text(text, props.flag_invalid_paste === true);
        set_open(true);
    }

    function on_keydown(event: KeyboardEvent): void {
        if (event.key === "Tab" && query().trim() === "") {
            set_open(false);
            return;
        }
        if (shown()) {
            const action = navigation.handle_key(event);
            if (action !== undefined) {
                event.preventDefault();
                if (action === "select") {
                    choose(suggestions()[navigation.active_index()]!);
                } else if (action === "close") {
                    // Esc closes the suggestions, not the dialog.
                    event.stopPropagation();
                    set_query("");
                    set_open(false);
                    input!.value = "";
                }
                return;
            }
        }
        if (event.key === "Enter") {
            // Enter does not submit the form around the input.
            event.preventDefault();
            if (!event.isComposing) {
                create_from_text(input!.value, true);
            }
            return;
        }
        if (event.key === "," && create_on_comma()) {
            event.preventDefault();
            return;
        }
        focus_last_pill(event, pill_list);
    }

    return (
        <div
            class={[
                "member-pill-field",
                {
                    "member-pill-field-disabled": props.disabled === true,
                    "member-pill-field-invalid": invalid(),
                    "member-pill-field-shake": shaking(),
                },
            ]}
            onAnimationEnd={() => {
                set_shaking(false);
            }}
            onClick={(event) => {
                if (event.target === event.currentTarget) {
                    input?.focus();
                }
            }}
        >
            <PillList
                ref={(element) => {
                    pill_list = element;
                }}
                label={props.label}
                input={() => input}
                on_remove={(index) => {
                    props.on_remove(index);
                }}
            >
                <For each={props.pills} keyed={(pill) => pill.key}>
                    {(pill, index) => (
                        <PillItem
                            name={pill().name}
                            text={pill().text}
                            image={pill().image?.()}
                            class={pill().class}
                            data={pill().data}
                            card={pill().card}
                            disabled={props.disabled}
                            on_remove={() => {
                                props.on_remove(index());
                                input?.focus();
                            }}
                        >
                            {pill().marks?.()}
                            <Show when={props.disabled !== true && pill().expandable === true}>
                                <PillButton
                                    label={$t(
                                        {defaultMessage: "Replace {name} with its members"},
                                        {name: pill().name},
                                    )}
                                    icon={ExpandDiagonalIcon}
                                    class="pill-expand"
                                    on_click={() => {
                                        props.on_expand?.(index());
                                        input!.focus();
                                    }}
                                />
                            </Show>
                        </PillItem>
                    )}
                </For>
            </PillList>
            <TypeaheadList
                id={list_id}
                label={props.suggestions_label}
                items={suggestions()}
                navigation={navigation}
                on_select={choose}
                placement={props.placement ?? "below"}
                render_item={props.render_suggestion}
            />
            <Show when={props.disabled !== true || props.pills.length === 0}>
                <input
                    ref={(element) => {
                        input = element;
                    }}
                    id={props.id}
                    class="member-pill-input"
                    type="text"
                    autocomplete="off"
                    spellcheck="false"
                    placeholder={props.pills.length === 0 ? props.placeholder : ""}
                    aria-label={props.input_label ?? props.placeholder}
                    aria-invalid={invalid() ? "true" : undefined}
                    disabled={props.disabled === true}
                    value={query()}
                    role="combobox"
                    aria-autocomplete="list"
                    aria-expanded={shown() ? "true" : "false"}
                    aria-controls={list_id}
                    aria-activedescendant={
                        shown()
                            ? typeahead_option_id(list_id, navigation.active_index())
                            : undefined
                    }
                    onInput={(event) => {
                        set_invalid(false);
                        set_query(event.currentTarget.value);
                        set_open(true);
                    }}
                    onPaste={on_paste}
                    onFocus={() => {
                        set_open(true);
                    }}
                    onKeyDown={on_keydown}
                    onBlur={() => {
                        set_open(false);
                        // Text that is left names no one. A form that
                        // has the text reads it.
                        if (props.text === undefined) {
                            set_invalid(query().trim() !== "");
                        }
                    }}
                />
            </Show>
        </div>
    );
}
