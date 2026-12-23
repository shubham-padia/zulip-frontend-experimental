// What the Channels and User groups tabs of the user profile share, as
// zulip/zulip's user_profile_subscribe_widget.hbs (Apache-2.0).

import "../controls/field.css";

import type {JSX} from "@solidjs/web";
import {For, Show, createSignal} from "solid-js";

import {Button} from "../controls/button.tsx";
import {FilterField} from "../controls/filter_field.tsx";
import {$t} from "../i18n.ts";
import {CloseIcon} from "../icons.tsx";

// How long a success message shows, as the web app's banners.
const SUCCESS_MS = 1200;

type Notice = {kind: "success" | "error"; text: string};

// The tab's message after a change: a success that goes away, or an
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
    return (
        <Show when={props.notice}>
            {(notice) => (
                <p
                    class={["user-profile-notice", `user-profile-notice-${notice().kind}`]}
                    role={notice().kind === "error" ? "alert" : "status"}
                >
                    {notice().text}
                </p>
            )}
        </Show>
    );
}

// The title of a list, with the filter of its rows.
export function ListHeader(props: {
    title: string;
    filter: string;
    on_filter: (filter: string) => void;
}): JSX.Element {
    return (
        <div class="user-profile-list-header">
            <h3 class="user-profile-list-heading">{props.title}</h3>
            <FilterField
                class="user-profile-filter"
                value={props.filter}
                placeholder={$t({defaultMessage: "Filter"})}
                label={$t({defaultMessage: "Filter"})}
                on_input={props.on_filter}
            />
        </div>
    );
}

export function matches(name: string, filter: string): boolean {
    return name.toLocaleLowerCase().includes(filter.trim().toLocaleLowerCase());
}

// A picker and a button, to add the user to one of the options.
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
    return (
        <section class="user-profile-add">
            <h3 class="user-profile-add-heading">{props.heading}</h3>
            <div class="user-profile-add-row">
                <select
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
        </section>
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
