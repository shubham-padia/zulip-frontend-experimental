// The building blocks of settings sections, in the look of the
// "Tidy" settings redesign: subsections with a title, fields with a
// label and description, and the controls in them. They follow
// zulip/zulip's settings templates (Apache-2.0), such as
// web/templates/settings/settings_checkbox.hbs and
// dropdown_options_widget.hbs.
//
// Personal settings save each change at once and show its status
// beside the subsection title. Organization settings collect changes
// and show "Save changes" and "Discard" there instead, as the web
// app does; see create_pending_changes.

import "../controls/field.css";
import "./settings_controls.css";
import "./settings_theme.css";

import type {JSX} from "@solidjs/web";
import {
    For,
    Match,
    Show,
    Switch,
    createContext,
    createEffect,
    createMemo,
    createRoot,
    createSignal,
    createUniqueId,
    getOwner,
    onCleanup,
    onSettled,
    runWithOwner,
    untrack,
    useContext,
} from "solid-js";
import type * as z from "zod/mini";

import {error_text} from "../api/error_text.ts";
import type {ButtonVariant} from "../controls/button.tsx";
import {Button} from "../controls/button.tsx";
import {HelpLink} from "../controls/help_link.tsx";
import {$t} from "../i18n.ts";

// The status of the last change a subsection saved.
export type SaveStatus =
    {kind: "idle"} | {kind: "saving"} | {kind: "saved"} | {kind: "failed"; message: string};

export function error_message(error: unknown): string {
    return error_text(error, $t({defaultMessage: "Could not save the change."}));
}

// How long "Saved" shows, about as in the web app.
const SAVED_SHOWN_MS = 1000;

// Runs a save and reports its status, for SaveStatusIndicator. A
// newer save replaces the status of an older one still running.
export function create_save_status(): {
    status: () => SaveStatus;
    run: (save: () => Promise<unknown>) => Promise<boolean>;
    // For a change that was saved elsewhere, such as in a dialog.
    show_saved: () => void;
} {
    const [status, set_status] = createSignal<SaveStatus>({kind: "idle"});
    let generation = 0;
    let saved_timer: ReturnType<typeof setTimeout> | undefined;
    onCleanup(() => {
        clearTimeout(saved_timer);
    });
    function show_saved(): void {
        clearTimeout(saved_timer);
        set_status({kind: "saved"});
        saved_timer = setTimeout(() => {
            set_status({kind: "idle"});
        }, SAVED_SHOWN_MS);
    }
    return {
        status,
        show_saved,
        async run(save) {
            clearTimeout(saved_timer);
            generation += 1;
            const current = generation;
            set_status({kind: "saving"});
            try {
                await save();
                if (current === generation) {
                    show_saved();
                }
                return true;
            } catch (error) {
                if (current === generation) {
                    set_status({kind: "failed", message: error_message(error)});
                }
                return false;
            }
        },
    };
}

export function SaveStatusIndicator(props: {status: SaveStatus}): JSX.Element {
    return (
        <span class="settings-save-status" role="status">
            <Switch>
                <Match when={props.status.kind === "saving"}>
                    <span class="settings-save-status-saving">
                        {$t({defaultMessage: "Saving…"})}
                    </span>
                </Match>
                <Match when={props.status.kind === "saved"}>
                    <span class="settings-save-status-saved">{$t({defaultMessage: "Saved"})}</span>
                </Match>
                <Match when={props.status.kind === "failed" && props.status}>
                    {(failed) => (
                        <span class="settings-save-status-failed">{failed().message}</span>
                    )}
                </Match>
            </Switch>
        </span>
    );
}

// Changes made in a subsection of organization settings, kept until
// the user saves or discards them, as the web app's
// settings_components.ts does. Values are keyed by API parameter
// name; a field shows pending.value(name, server, schema): the
// pending value, or the server's.
//
// When the server's value of any field the subsection shows changes
// while it has changes, such as from another client's edit, the
// changes are discarded and the subsection shows the server's
// values, as the web app's sync_realm_settings does.
export type PendingChanges = {
    value: <T>(name: string, server: () => T, schema: z.ZodMiniType<T>) => T;
    set: (name: string, value: unknown, server_value: unknown) => void;
    has_changes: () => boolean;
    changes: () => Record<string, unknown>;
    discard: () => void;
};

type PendingState = {
    changes: Record<string, unknown>;
    // The server's value of each field when the first change was
    // made, as JSON.
    server_values: Record<string, string>;
};

//
// Changes with a key stay when the user goes to another section and
// back, until the settings close: the web app hides sections it has
// built rather than removing them.
export function create_pending_changes(key?: string): PendingChanges {
    const kept = useContext(KeptChangesContext);
    return key === undefined || kept === null ? new_pending_changes() : kept(key);
}

// Gives the changes kept for a key.
export type KeptChanges = (key: string) => PendingChanges;

export const KeptChangesContext = createContext<KeptChanges | null>(null);

// The changes live as long as the component that calls this.
export function create_kept_changes(): KeptChanges {
    const owner = createRoot(() => getOwner());
    const all = new Map<string, PendingChanges>();
    return (key) => {
        const existing = all.get(key);
        if (existing !== undefined) {
            return existing;
        }
        const pending = runWithOwner(owner, new_pending_changes);
        all.set(key, pending);
        return pending;
    };
}

function new_pending_changes(): PendingChanges {
    const [pending, set_pending] = createSignal<PendingState>({changes: {}, server_values: {}});
    // The server's value of each field the subsection has shown.
    const servers = new Map<string, () => unknown>();
    const server_json = (name: string): string => JSON.stringify(servers.get(name)?.() ?? null);
    const is_outdated = (state: PendingState): boolean =>
        Object.entries(state.server_values).some(([name, json]) => server_json(name) !== json);
    const outdated = createMemo(() => is_outdated(pending()));
    const changes = (): Record<string, unknown> => (outdated() ? {} : pending().changes);
    createEffect(outdated, (stale) => {
        if (stale) {
            set_pending({changes: {}, server_values: {}});
        }
    });
    return {
        value<T>(name: string, server: () => T, schema: z.ZodMiniType<T>): T {
            servers.set(name, server);
            const all = changes();
            if (!Object.hasOwn(all, name)) {
                return server();
            }
            const parsed = schema.safeParse(all[name]);
            return parsed.success ? parsed.data : server();
        },
        set(name, value, server_value) {
            set_pending((current) =>
                untrack(() => {
                    const now: Record<string, string> = Object.fromEntries(
                        servers.keys().map((key): [string, string] => [key, server_json(key)]),
                    );
                    const fresh = Object.keys(current.changes).length === 0 || is_outdated(current);
                    // A field shown since the first change, such as one
                    // that change revealed, is compared from now on.
                    const next: PendingState = fresh
                        ? {changes: {}, server_values: now}
                        : {
                              changes: {...current.changes},
                              server_values: {...now, ...current.server_values},
                          };
                    if (JSON.stringify(value) === JSON.stringify(server_value)) {
                        Reflect.deleteProperty(next.changes, name);
                    } else {
                        next.changes[name] = value;
                    }
                    return next;
                }),
            );
        },
        has_changes: () => Object.keys(changes()).length > 0,
        changes,
        discard() {
            set_pending({changes: {}, server_values: {}});
        },
    };
}

function is_typing(): boolean {
    return document.activeElement?.matches("textarea, input[type='text']") ?? false;
}

// Save changes / Discard, beside a subsection title.
export function SaveDiscardButtons(props: {
    pending: PendingChanges;
    on_save: (changes: Record<string, unknown>) => Promise<unknown>;
    // Keeps the changes from being saved while they are invalid, such
    // as a custom time limit that is not a number; the reason, if
    // given, shows on the Save button.
    save_disabled?: boolean;
    save_disabled_reason?: string | undefined;
    // Takes over from the Save button for changes that need the user's
    // confirmation first, to call save once they give it.
    confirm_save?: ((save: () => Promise<void>) => void) | undefined;
}): JSX.Element {
    const [status, set_status] = createSignal<SaveStatus>({kind: "idle"});
    const saving = (): boolean => status().kind === "saving";
    const failure = (): string | undefined => {
        const current = status();
        return current.kind === "failed" ? current.message : undefined;
    };
    let saved_timer: ReturnType<typeof setTimeout> | undefined;
    onCleanup(() => {
        clearTimeout(saved_timer);
    });
    // The first change brings the buttons into view, so that the user
    // does not miss them, unless they are typing.
    let anchor: HTMLSpanElement | undefined;
    createEffect(
        () => props.pending.has_changes(),
        (has_changes) => {
            if (has_changes && !is_typing()) {
                anchor?.scrollIntoView?.({block: "nearest"});
            }
        },
        {defer: true},
    );
    const save = async (): Promise<void> => {
        clearTimeout(saved_timer);
        set_status({kind: "saving"});
        const changes = props.pending.changes();
        try {
            await props.on_save(changes);
        } catch (error) {
            set_status({kind: "failed", message: error_message(error)});
            return;
        }
        // Changes made since the save began are still to be saved.
        if (JSON.stringify(props.pending.changes()) === JSON.stringify(changes)) {
            props.pending.discard();
        }
        set_status({kind: "saved"});
        saved_timer = setTimeout(() => {
            set_status({kind: "idle"});
        }, SAVED_SHOWN_MS);
    };
    return (
        <>
            <Show when={props.pending.has_changes() || saving()}>
                <div class="settings-save-discard">
                    <span
                        class="settings-save-button-wrapper"
                        data-tooltip={props.save_disabled_reason}
                    >
                        <SettingsButton
                            variant="brand"
                            size="compact"
                            disabled={saving() || props.save_disabled === true}
                            on_click={() => {
                                if (props.confirm_save === undefined) {
                                    void save();
                                } else {
                                    props.confirm_save(save);
                                }
                            }}
                        >
                            {saving()
                                ? $t({defaultMessage: "Saving…"})
                                : $t({defaultMessage: "Save changes"})}
                        </SettingsButton>
                    </span>
                    <Show when={!saving()}>
                        <SettingsButton
                            variant="neutral"
                            size="compact"
                            on_click={() => {
                                set_status({kind: "idle"});
                                props.pending.discard();
                            }}
                        >
                            {$t({defaultMessage: "Discard"})}
                        </SettingsButton>
                    </Show>
                </div>
            </Show>
            <span
                ref={(element) => {
                    anchor = element;
                }}
                class="settings-save-status"
                role="status"
            >
                <Show when={status().kind === "saved" && !props.pending.has_changes()}>
                    <span class="settings-save-status-saved">{$t({defaultMessage: "Saved"})}</span>
                </Show>
            </span>
            <Show when={failure()}>
                {(message) => (
                    <span class="settings-save-status settings-save-status-failed" role="alert">
                        {message()}
                    </span>
                )}
            </Show>
        </>
    );
}

// A titled group of settings. Subsections after the first are set
// apart by a rule.
export function SettingsSubsection(props: {
    title?: string;
    help_url?: string;
    // Beside the title: a SaveStatusIndicator or SaveDiscardButtons.
    status?: JSX.Element;
    class?: string;
    children: JSX.Element;
}): JSX.Element {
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
            <Show when={props.title !== undefined || props.status !== undefined}>
                <div class="settings-subsection-header">
                    <Show when={props.title}>
                        {(title) => <h2 class="settings-subsection-title">{title()}</h2>}
                    </Show>
                    <Show when={props.help_url}>{(url) => <HelpLink url={url()} />}</Show>
                    {props.status}
                </div>
            </Show>
            {props.children}
        </section>
    );
}

// A labelled field. The control goes in children, with the id given
// as for_id, so that the label names it.
export function SettingsField(props: {
    label: string;
    for_id?: string;
    description?: string;
    help_url?: string;
    label_tooltip?: string | undefined;
    // After the label and help link, such as a reset button.
    label_extra?: JSX.Element;
    class?: string;
    children: JSX.Element;
}): JSX.Element {
    return (
        <div class={["settings-field", props.class]}>
            <div class="settings-field-label-row">
                <label
                    class="settings-field-label"
                    for={props.for_id}
                    data-tooltip={props.label_tooltip}
                >
                    {props.label}
                </label>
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
        <span class="settings-select-wrapper">
            <select
                id={id()}
                class={["settings-select", props.class]}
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
            <SelectChevronIcon class="settings-select-chevron" />
        </span>
    );
}

// The redesign's up/down chevron of a dropdown, drawn inline rather
// than as a background image, so that it takes the theme's color.
export function SelectChevronIcon(props: {class: string}): JSX.Element {
    return (
        <svg
            class={props.class}
            viewBox="0 0 16 16"
            fill="none"
            stroke="currentColor"
            stroke-width="1.5"
            stroke-linecap="round"
            stroke-linejoin="round"
            aria-hidden="true"
        >
            <path d="M5 6.25 8 3.25l3 3M5 9.75l3 3 3-3" />
        </svg>
    );
}

export function SettingsCheckbox(props: {
    label: JSX.Element;
    checked: boolean;
    on_change: (checked: boolean) => void;
    disabled?: boolean;
    // Why the checkbox is disabled, as its tooltip.
    disabled_reason?: string | undefined;
    help_url?: string;
    // After the label and help link, such as a reset button.
    label_extra?: JSX.Element;
    description?: string | undefined;
    class?: string;
}): JSX.Element {
    const id = createUniqueId();
    return (
        <div
            class={["settings-checkbox", props.class]}
            data-tooltip={props.disabled === true ? props.disabled_reason : undefined}
        >
            <input
                id={id}
                type="checkbox"
                class="field-checkbox settings-checkbox-input"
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
    inputmode?: "numeric";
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
            class={["settings-text-input", props.class]}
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
            class={["settings-textarea", props.class]}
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

// Options side by side, one selected, as Zulip's tab picker: such as
// the theme picker.
export function SettingsButtonGroup(props: {
    label: string;
    value: string;
    // Options that show only an icon have a tooltip: their label, and
    // the note below it.
    options: readonly {value: string; label: string; note?: string; icon?: JSX.Element}[];
    on_change: (value: string) => void;
    disabled?: boolean;
}): JSX.Element {
    const name = createUniqueId();
    return (
        <div
            class="settings-button-group"
            role="radiogroup"
            aria-label={props.label}
            style={{"grid-template-columns": `repeat(${props.options.length}, minmax(0, 1fr))`}}
        >
            <For each={props.options}>
                {(option) => (
                    <label
                        class={[
                            "settings-button-group-option",
                            {"settings-button-group-option-selected": option.value === props.value},
                        ]}
                        data-tooltip={option.icon === undefined ? undefined : option.label}
                        data-tooltip-note={option.note}
                    >
                        <input
                            type="radio"
                            class="settings-button-group-input"
                            name={name}
                            value={option.value}
                            checked={option.value === props.value}
                            disabled={props.disabled}
                            aria-label={option.label}
                            onChange={() => {
                                props.on_change(option.value);
                            }}
                        />
                        {option.icon ?? option.label}
                    </label>
                )}
            </For>
        </div>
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
    quiet: "tinted",
    neutral: "secondary",
    danger: "danger-outline",
} as const satisfies Record<string, ButtonVariant>;

export function SettingsButton(props: {
    variant: keyof typeof button_variants;
    size?: "normal" | "compact";
    type?: "button" | "submit";
    disabled?: boolean;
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
            aria-label={props.label}
            aria-labelledby={
                props.subject_id === undefined ? undefined : `${id} ${props.subject_id}`
            }
            data-tooltip={props.tooltip}
            data-tooltip-hotkey={props.tooltip_hotkey}
            onClick={() => {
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
        <input
            ref={(element) => {
                props.input_ref?.(element);
            }}
            type="search"
            class={["settings-filter-input", props.class]}
            value={props.value}
            placeholder={placeholder()}
            aria-label={props.label ?? placeholder()}
            autocomplete="off"
            onInput={(event) => {
                props.on_input(event.currentTarget.value);
            }}
            onKeyDown={(event) => {
                if (props.on_enter !== undefined && event.key === "Enter" && !event.isComposing) {
                    event.preventDefault();
                    props.on_enter();
                }
            }}
        />
    );
}

// Shown in a table or list with no rows.
export function SettingsEmptyState(props: {children: JSX.Element}): JSX.Element {
    return <p class="settings-empty-state">{props.children}</p>;
}
