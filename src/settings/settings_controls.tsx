// The building blocks of settings sections: subsections with a title,
// fields with a label and description, and the controls in them. They
// follow
// zulip/zulip's settings templates (Apache-2.0), such as
// web/templates/settings/settings_checkbox.hbs and
// dropdown_options_widget.hbs.
//
// Personal settings save each change at once and show its status
// beside the subsection title (save_status.tsx). Organization settings
// collect changes and show "Save changes" and "Discard" there instead,
// as the web app does (pending_changes.tsx).

import "../controls/field.css";
import "./settings_controls.css";

import type {JSX} from "@solidjs/web";
import {For, Show, createMemo, createUniqueId, onSettled, useContext} from "solid-js";

import type {ButtonVariant} from "../controls/button.tsx";
import {Button} from "../controls/button.tsx";
import {FilterField} from "../controls/filter_field.tsx";
import {HelpLink} from "../controls/help_link.tsx";
import {$t} from "../i18n.ts";

import {SectionPageContext} from "./section_page.ts";

// A titled group of settings: a card with a row for each of them.
export function SettingsSubsection(props: {
    title?: string;
    help_url?: string | undefined;
    // Beside the title: a SaveStatusIndicator or SaveDiscardButtons.
    status?: JSX.Element;
    // Below the title.
    description?: JSX.Element;
    // Without the card, for tables, which are cards of their own.
    plain?: boolean;
    class?: string;
    children: JSX.Element;
}): JSX.Element {
    const page = useContext(SectionPageContext);
    // The page's own title is not repeated.
    const title = (): string | undefined => (props.title === page?.title ? undefined : props.title);
    return (
        <section
            class={["settings-subsection", props.class]}
            onKeyDown={(event) => {
                // Enter in a field saves the subsection's changes. A
                // dialog opened from the subsection has its own.
                if (
                    event.key !== "Enter" ||
                    event.isComposing ||
                    event.defaultPrevented ||
                    !(event.target instanceof HTMLInputElement) ||
                    event.target.closest("dialog") !== event.currentTarget.closest("dialog")
                ) {
                    return;
                }
                const save_button = event.currentTarget.querySelector<HTMLButtonElement>(
                    ":scope .settings-save-button-wrapper button",
                );
                if (save_button !== null) {
                    event.preventDefault();
                    save_button.click();
                }
            }}
        >
            <Show when={title() !== undefined || props.status !== undefined}>
                <div class="settings-subsection-header">
                    <Show when={title()}>
                        {(text) => <h2 class="settings-subsection-title">{text()}</h2>}
                    </Show>
                    <Show when={title() !== undefined && props.help_url}>
                        {(url) => <HelpLink url={url()} />}
                    </Show>
                    {props.status}
                </div>
            </Show>
            <Show when={props.description}>
                <p class="settings-subsection-description">{props.description}</p>
            </Show>
            <div class={{"settings-card": props.plain !== true}}>{props.children}</div>
        </section>
    );
}

// A labelled field. The control goes in children, with the id given
// as for_id, so that the label names it.
export function SettingsField(props: {
    label: JSX.Element;
    // Without it, the label is plain text, for a group of controls that
    // has a name of its own.
    for_id?: string;
    description?: string | undefined;
    help_url?: string | undefined;
    // For the whole field, such as why it is disabled.
    tooltip?: string | undefined;
    label_tooltip?: string | undefined;
    // After the label and help link, such as a reset button.
    label_extra?: JSX.Element;
    class?: string;
    children: JSX.Element;
}): JSX.Element {
    return (
        <div class={["settings-field", props.class]} data-tooltip={props.tooltip}>
            <div class="settings-field-label-row">
                <Show
                    when={props.for_id}
                    fallback={<span class="settings-field-label">{props.label}</span>}
                >
                    {(for_id) => (
                        <label
                            class="settings-field-label"
                            for={for_id()}
                            data-tooltip={props.label_tooltip}
                        >
                            {props.label}
                        </label>
                    )}
                </Show>
                <Show when={props.help_url}>{(url) => <HelpLink url={url()} />}</Show>
                {props.label_extra}
            </div>
            <Show when={props.description}>
                {(description) => <p class="settings-field-description">{description()}</p>}
            </Show>
            {props.children}
        </div>
    );
}

// What is wrong with the field above it.
export function SettingsFieldError(props: {children: JSX.Element}): JSX.Element {
    return (
        <p class="settings-field-error" role="alert">
            {props.children}
        </p>
    );
}

export type SelectOption = {value: string; label: string};

export function SettingsSelect(props: {
    id?: string;
    value: string;
    options: readonly SelectOption[];
    on_change: (value: string) => void;
    disabled?: boolean;
    label?: string;
    // The id of what the choice is for, which screen readers say after
    // the label.
    subject_id?: string;
    class?: string;
    tooltip?: string;
}): JSX.Element {
    const own_id = createUniqueId();
    const id = (): string => props.id ?? own_id;
    return (
        <select
            id={id()}
            class={["field-input settings-select", props.class]}
            disabled={props.disabled}
            aria-label={props.label}
            data-tooltip={props.tooltip}
            aria-labelledby={
                props.subject_id === undefined ? undefined : `${id()} ${props.subject_id}`
            }
            onChange={(event) => {
                props.on_change(event.currentTarget.value);
            }}
        >
            <For each={props.options}>
                {(option) => (
                    <option value={option.value} selected={option.value === props.value}>
                        {option.label}
                    </option>
                )}
            </For>
        </select>
    );
}

export function SettingsCheckbox(props: {
    label: JSX.Element;
    checked: boolean;
    on_change: (checked: boolean) => void;
    disabled?: boolean;
    // Why the checkbox is disabled, as its tooltip.
    disabled_reason?: string | undefined;
    help_url?: string | undefined;
    // After the label and help link, such as a reset button.
    label_extra?: JSX.Element;
    description?: string | undefined;
    // Draws a switch, for a setting that does not wait for "Save
    // changes".
    saves_at_once?: boolean;
    class?: string;
}): JSX.Element {
    const id = createUniqueId();
    return (
        <div
            class={[
                "settings-checkbox",
                {"settings-switch": props.saves_at_once === true},
                props.class,
            ]}
            data-tooltip={props.disabled === true ? props.disabled_reason : undefined}
        >
            <input
                id={id}
                type="checkbox"
                role={props.saves_at_once === true ? "switch" : undefined}
                class={[
                    props.saves_at_once === true ? "field-switch" : "field-checkbox",
                    "settings-checkbox-input",
                ]}
                checked={props.checked}
                disabled={props.disabled}
                onChange={(event) => {
                    props.on_change(event.currentTarget.checked);
                }}
            />
            <div class="settings-checkbox-text">
                <label class="settings-checkbox-label" for={id}>
                    {props.label}
                </label>
                <Show when={props.help_url}>{(url) => <HelpLink url={url()} />}</Show>
                {props.label_extra}
                <Show when={props.description}>
                    {(description) => <p class="settings-checkbox-description">{description()}</p>}
                </Show>
            </div>
        </div>
    );
}

export function SettingsTextInput(props: {
    id?: string;
    value: string;
    // Not needed for a readonly input.
    on_input?: (value: string) => void;
    on_change?: (value: string) => void;
    on_keydown?: (event: KeyboardEvent) => void;
    type?: "text" | "email" | "url" | "number" | "password";
    placeholder?: string;
    maxlength?: number;
    disabled?: boolean;
    readonly?: boolean;
    label?: string;
    class?: string;
    autocomplete?: string;
    inputmode?: "numeric" | "text";
    autofocus?: boolean;
    required?: boolean;
}): JSX.Element {
    return (
        <input
            ref={(element) => {
                if (props.autofocus === true) {
                    queueMicrotask(() => {
                        element.focus();
                    });
                }
            }}
            id={props.id}
            type={props.type ?? "text"}
            class={["field-input settings-text-input", props.class]}
            value={props.value}
            placeholder={props.placeholder}
            maxlength={props.maxlength}
            disabled={props.disabled}
            readonly={props.readonly}
            autocomplete={props.autocomplete}
            inputmode={props.inputmode}
            required={props.required}
            aria-label={props.label}
            onInput={(event) => {
                props.on_input?.(event.currentTarget.value);
            }}
            onChange={(event) => {
                props.on_change?.(event.currentTarget.value);
            }}
            onKeyDown={(event) => {
                props.on_keydown?.(event);
            }}
        />
    );
}

export function SettingsTextarea(props: {
    ref?: (element: HTMLTextAreaElement) => void;
    id?: string;
    value: string;
    on_input: (value: string) => void;
    on_change?: (value: string) => void;
    maxlength?: number;
    disabled?: boolean;
    rows?: number;
    // Shows this many rows, from rows on, if the text needs them when
    // the field first shows or after it changed.
    max_rows?: number;
    class?: JSX.ClassValue;
}): JSX.Element {
    const min_rows = (): number => props.rows ?? 3;
    let field: HTMLTextAreaElement | undefined;
    const fit_text = (): void => {
        if (field === undefined || props.max_rows === undefined) {
            return;
        }
        field.rows = min_rows();
        const {lineHeight, paddingTop, paddingBottom} = getComputedStyle(field);
        const text_height =
            field.scrollHeight - Number.parseFloat(paddingTop) - Number.parseFloat(paddingBottom);
        const needed_rows = Math.ceil(text_height / Number.parseFloat(lineHeight));
        if (needed_rows > min_rows()) {
            field.rows = Math.min(needed_rows, props.max_rows);
        }
    };
    onSettled(fit_text);
    return (
        <textarea
            ref={(element) => {
                field = element;
                props.ref?.(element);
            }}
            id={props.id}
            class={["field-input settings-textarea", props.class]}
            value={props.value}
            maxlength={props.maxlength}
            disabled={props.disabled}
            rows={min_rows()}
            onInput={(event) => {
                props.on_input(event.currentTarget.value);
            }}
            onChange={(event) => {
                fit_text();
                props.on_change?.(event.currentTarget.value);
            }}
        />
    );
}

// Options in a bordered list, one selected, such as the emoji theme
// picker. extra is drawn at a row's right.
export function SettingsRadioList(props: {
    label: string;
    value: string;
    options: readonly {value: string; label: string; extra?: JSX.Element}[];
    on_change: (value: string) => void;
    disabled?: boolean;
}): JSX.Element {
    const name = createUniqueId();
    return (
        <div class="settings-radio-list" role="radiogroup" aria-label={props.label}>
            <For each={props.options}>
                {(option) => (
                    <label
                        class={[
                            "settings-radio-list-row",
                            {"settings-radio-list-row-selected": option.value === props.value},
                        ]}
                    >
                        <input
                            type="radio"
                            class="settings-radio-input"
                            name={name}
                            value={option.value}
                            checked={option.value === props.value}
                            disabled={props.disabled}
                            onChange={() => {
                                props.on_change(option.value);
                            }}
                        />
                        <span class="settings-radio-list-label">{option.label}</span>
                        <Show when={option.extra}>
                            <span class="settings-radio-list-extra">{option.extra}</span>
                        </Show>
                    </label>
                )}
            </For>
        </div>
    );
}

// Zulip's names for its action buttons, and the shared button for
// each.
const button_variants = {
    brand: "primary",
    quiet: "secondary",
    neutral: "secondary",
    danger: "danger-outline",
} as const satisfies Record<string, ButtonVariant>;

export function SettingsButton(props: {
    variant: keyof typeof button_variants;
    size?: "normal" | "compact";
    type?: "button" | "submit";
    disabled?: boolean;
    // While what it does is on its way: it takes no clicks, but keeps
    // the focus, which a disabled button loses.
    busy?: boolean;
    on_click?: () => void;
    icon?: JSX.Element;
    label?: string;
    // The id of what the button is for, which screen readers say after
    // the button's text.
    subject_id?: string;
    tooltip?: string | undefined;
    tooltip_hotkey?: string | undefined;
    class?: string;
    children?: JSX.Element;
}): JSX.Element {
    const id = createUniqueId();
    return (
        <Button
            id={id}
            variant={button_variants[props.variant]}
            size={props.size === "compact" ? "small" : "normal"}
            type={props.type ?? "button"}
            class={props.class}
            disabled={props.disabled}
            aria-disabled={props.busy === true ? "true" : undefined}
            aria-label={props.label}
            aria-labelledby={
                props.subject_id === undefined ? undefined : `${id} ${props.subject_id}`
            }
            data-tooltip={props.tooltip}
            data-tooltip-hotkey={props.tooltip_hotkey}
            onClick={(event) => {
                if (props.busy === true) {
                    event.preventDefault();
                    return;
                }
                props.on_click?.();
            }}
        >
            {props.icon}
            {props.children}
        </Button>
    );
}

// A message above a section's content, such as a permission note.
export function SettingsBanner(props: {
    variant: "info" | "neutral" | "warning" | "danger" | "success";
    // At the right, or below on a narrow screen.
    buttons?: JSX.Element | undefined;
    children: JSX.Element;
}): JSX.Element {
    return (
        <div
            class={[
                "settings-banner",
                `settings-banner-${props.variant}`,
                {"settings-banner-with-buttons": props.buttons !== undefined},
            ]}
            role="note"
        >
            <Show when={props.buttons} fallback={props.children}>
                {(buttons) => (
                    <>
                        <span class="settings-banner-label">{props.children}</span>
                        <span class="settings-banner-buttons">{buttons()}</span>
                    </>
                )}
            </Show>
        </div>
    );
}

// A text filter for a list or table.
export function SettingsFilterInput(props: {
    value: string;
    on_input: (value: string) => void;
    on_enter?: () => void;
    placeholder?: string;
    // For screen readers, if the placeholder does not say enough.
    label?: string;
    class?: string;
    input_ref?: (element: HTMLInputElement) => void;
}): JSX.Element {
    const placeholder = createMemo(() => props.placeholder ?? $t({defaultMessage: "Filter"}));
    return (
        <FilterField
            class={["settings-filter", props.class]}
            input_class="settings-filter-input"
            input_ref={props.input_ref}
            value={props.value}
            placeholder={placeholder()}
            label={props.label ?? placeholder()}
            on_input={props.on_input}
            on_enter={props.on_enter}
        />
    );
}

// Shown in a table or list with no rows.
export function SettingsEmptyState(props: {children: JSX.Element}): JSX.Element {
    return <p class="settings-empty-state">{props.children}</p>;
}
