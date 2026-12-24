// What the Channels and User groups parts of the user profile share, as
// zulip/zulip's user_profile_subscribe_widget.hbs (Apache-2.0).

import "../controls/field.css";

import type {JSX} from "@solidjs/web";
import {For, Show, createEffect, createMemo, createSignal, createUniqueId, flush} from "solid-js";

import {Button} from "../controls/button.tsx";
import {FilterField} from "../controls/filter_field.tsx";
import {$t} from "../i18n.ts";
import {CloseIcon, PlusIcon} from "../icons.tsx";

// How long a success message shows, as the web app's banners.
const SUCCESS_MS = 1200;

type Notice = {kind: "success" | "error"; text: string};

// The part's message after a change: a success that goes away, or an
// error that stays until the next change.
export function create_notice(): {
    notice: () => Notice | undefined;
    show: (notice: Notice | undefined) => void;
} {
    const [notice, set_notice] = createSignal<Notice>();
    let timer: ReturnType<typeof setTimeout> | undefined;
    return {
        notice,
        show(next) {
            clearTimeout(timer);
            set_notice(next);
            if (next?.kind === "success") {
                timer = setTimeout(() => {
                    set_notice(undefined);
                }, SUCCESS_MS);
            }
        },
    };
}

export function NoticeView(props: {notice: Notice | undefined}): JSX.Element {
    let element: HTMLElement | undefined;
    // As the web app, an error comes into view: the button that led to
    // it may be far below.
    createEffect(
        () => props.notice,
        (notice) => {
            if (notice?.kind === "error") {
                element?.scrollIntoView({block: "nearest"});
            }
        },
    );
    return (
        <Show when={props.notice}>
            {(notice) => (
                <p
                    ref={(notice_element) => {
                        element = notice_element;
                    }}
                    class={["user-profile-notice", `user-profile-notice-${notice().kind}`]}
                    role={notice().kind === "error" ? "alert" : "status"}
                >
                    {notice().text}
                </p>
            )}
        </Show>
    );
}

// A list this long has a filter, and starts with its first rows, so
// that what comes after it stays within reach.
const FILTERED_FROM = 16;
const FIRST_ROWS = 12;

// The rows of a list that show: those that match the filter, or else
// the first ones, until the user asks for all.
export function create_shown_rows<T>(
    rows: () => T[],
    name_of: (row: T) => string,
): {
    filter: () => string;
    set_filter: (filter: string) => void;
    has_filter: () => boolean;
    shown: () => T[];
    hidden_count: () => number;
    show_all: () => void;
} {
    const [filter, set_filter] = createSignal("");
    const [all_shown, set_all_shown] = createSignal(false);
    const has_filter = (): boolean => rows().length >= FILTERED_FROM;
    const shown = createMemo((): T[] => {
        if (!has_filter()) {
            return rows();
        }
        if (filter().trim() !== "") {
            return rows().filter((row) => matches(name_of(row), filter()));
        }
        return all_shown() ? rows() : rows().slice(0, FIRST_ROWS);
    });
    return {
        filter,
        set_filter,
        has_filter,
        shown,
        hidden_count: () =>
            has_filter() && filter().trim() === "" ? rows().length - shown().length : 0,
        show_all() {
            set_all_shown(true);
        },
    };
}

// The title of a list with how many it has, and the filter of a long
// one.
export function ListHeader(props: {
    title: string;
    count: number | undefined;
    filter: string | undefined;
    on_filter: (filter: string) => void;
}): JSX.Element {
    return (
        <div class="user-profile-list-header">
            <h3 class="user-profile-section-heading">
                {props.title}
                <Show when={props.count !== undefined}>
                    <span class="user-profile-count">{props.count}</span>
                </Show>
            </h3>
            <Show when={props.filter !== undefined}>
                <FilterField
                    class="user-profile-filter"
                    value={props.filter ?? ""}
                    placeholder={$t({defaultMessage: "Filter"})}
                    label={$t({defaultMessage: "Filter"})}
                    on_input={props.on_filter}
                />
            </Show>
        </div>
    );
}

export function ShowAllButton(props: {count: number; on_click: () => void}): JSX.Element {
    return (
        <Button
            variant="quiet"
            size="small"
            class="user-profile-show-all"
            onClick={() => {
                props.on_click();
            }}
        >
            {$t({defaultMessage: "Show {count} more"}, {count: props.count})}
        </Button>
    );
}

function matches(name: string, filter: string): boolean {
    return name.toLocaleLowerCase().includes(filter.trim().toLocaleLowerCase());
}

// A picker and a button, to add the user to one of the options. They
// show once the user asks for them.
export function AddControl(props: {
    heading: string;
    placeholder: string;
    button_label: string;
    options: {id: number; name: string}[];
    // Resolves to whether the user was added.
    on_add: (id: number) => Promise<boolean>;
}): JSX.Element {
    // A choice that is no longer offered, such as a channel the user
    // was subscribed to meanwhile, is dropped.
    const [chosen, set_chosen] = createSignal<number | undefined>((previous?: number) =>
        props.options.some((option) => option.id === previous) ? previous : undefined,
    );
    const [pending, set_pending] = createSignal(false);
    const [open, set_open] = createSignal(false);
    const picker_id = createUniqueId();
    let select: HTMLSelectElement | undefined;
    return (
        <div class="user-profile-add">
            <Button
                variant="quiet"
                size="small"
                class="user-profile-add-button"
                aria-expanded={open() ? "true" : "false"}
                aria-controls={picker_id}
                onClick={() => {
                    set_open(!open());
                    flush();
                    if (open()) {
                        select?.focus();
                    }
                }}
            >
                <PlusIcon class="user-profile-button-icon" />
                {props.heading}
            </Button>
            <div id={picker_id} class="user-profile-add-row" hidden={!open()}>
                <select
                    ref={(element) => {
                        select = element;
                    }}
                    class="field-input user-profile-add-select"
                    aria-label={props.placeholder}
                    value={chosen() === undefined ? "" : String(chosen())}
                    onChange={(event) => {
                        const value = event.currentTarget.value;
                        set_chosen(value === "" ? undefined : Number(value));
                    }}
                >
                    <option value="">{props.placeholder}</option>
                    <For each={props.options}>
                        {(option) => <option value={String(option.id)}>{option.name}</option>}
                    </For>
                </select>
                <Button
                    variant="primary"
                    disabled={chosen() === undefined || pending()}
                    aria-busy={pending() ? "true" : undefined}
                    onClick={() => {
                        const id = chosen();
                        if (id === undefined) {
                            return;
                        }
                        set_pending(true);
                        void (async () => {
                            try {
                                if (await props.on_add(id)) {
                                    set_chosen(undefined);
                                }
                            } finally {
                                set_pending(false);
                            }
                        })();
                    }}
                >
                    {props.button_label}
                </Button>
            </div>
        </div>
    );
}

export function RemoveButton(props: {
    label: string;
    title?: string | undefined;
    disabled?: boolean;
    pending: boolean;
    on_click: () => void;
}): JSX.Element {
    return (
        <span class="user-profile-row-remove-wrapper" data-tooltip={props.title}>
            <button
                type="button"
                class="user-profile-row-remove"
                aria-label={props.label}
                data-tooltip={props.title === undefined ? props.label : undefined}
                disabled={props.disabled === true || props.pending}
                aria-busy={props.pending ? "true" : undefined}
                onClick={() => {
                    props.on_click();
                }}
            >
                <CloseIcon class="user-profile-row-remove-icon" />
            </button>
        </span>
    );
}
