// The fields of the compose box's recipient row: a channel menu, a
// topic input and a direct message recipient input. They are simple
// on purpose, each behind small props, so that richer pickers with
// typeaheads can take their place.

import type {JSX} from "@solidjs/web";
import {
    For,
    Show,
    createEffect,
    createMemo,
    createSignal,
    createUniqueId,
    onSettled,
} from "solid-js";

import {$t, intl} from "../i18n.ts";
import {ChannelIcon, ChevronDownIcon, CloseIcon} from "../icons.tsx";
import {sort_channel_sections} from "../left_sidebar/channel_sort.ts";
import {use_app} from "../state/app_context.ts";
import type {Channel, User} from "../state/types.ts";

import "./compose_recipient_fields.css";

const collator = new Intl.Collator();

// Moves the active option of a list with the arrow keys, Home and
// End. Returns whether it handled the key.
function move_active(
    event: KeyboardEvent,
    count: number,
    active: number,
    set_active: (index: number) => void,
): boolean {
    if (count === 0) {
        return false;
    }
    switch (event.key) {
        case "ArrowDown":
            set_active((active + 1) % count);
            return true;
        case "ArrowUp":
            set_active((active - 1 + count) % count);
            return true;
        case "Home":
            set_active(0);
            return true;
        case "End":
            set_active(count - 1);
            return true;
    }
    return false;
}

// Closes a popup on a press outside of its container.
function on_press_outside(container: () => HTMLElement | undefined, close: () => void): void {
    onSettled(() => {
        const on_pointer_down = (event: PointerEvent): void => {
            const element = container();
            if (
                element !== undefined &&
                event.target instanceof Node &&
                !element.contains(event.target)
            ) {
                close();
            }
        };
        document.addEventListener("pointerdown", on_pointer_down);
        return () => {
            document.removeEventListener("pointerdown", on_pointer_down);
        };
    });
}

// A button naming the channel, which opens a menu of the subscribed
// channels, in the left sidebar's order, with a filter.
export function ChannelSelect(props: {
    channel_id: number | undefined;
    on_select: (channel_id: number) => void;
    // The id of the field's error, if it has one.
    error_id: string | undefined;
    shaking: boolean;
    on_shake_end: () => void;
    ref?: (element: HTMLButtonElement) => void;
}): JSX.Element {
    const {state} = use_app();
    const listbox_id = createUniqueId();
    const option_id = (channel_id: number): string => `${listbox_id}-${channel_id}`;
    const [open, set_open] = createSignal(false);
    const [filter, set_filter] = createSignal("");
    const [active, set_active] = createSignal(0);
    let container: HTMLDivElement | undefined;
    let button: HTMLButtonElement | undefined;
    let filter_input: HTMLInputElement | undefined;
    createEffect(
        () => open(),
        (is_open) => {
            if (is_open) {
                filter_input?.focus();
            }
        },
    );

    const channel = (): Channel | undefined =>
        props.channel_id === undefined ? undefined : state.channels[props.channel_id];
    const options = createMemo(() => {
        const {pinned, normal} = sort_channel_sections(Object.values(state.channels));
        const query = filter().trim().toLowerCase();
        return [...pinned, ...normal].filter((option) => option.name.toLowerCase().includes(query));
    });

    function close(return_focus: boolean): void {
        set_open(false);
        if (return_focus) {
            button?.focus();
        }
    }
    on_press_outside(
        () => container,
        () => {
            close(false);
        },
    );

    function select(channel_id: number): void {
        close(true);
        props.on_select(channel_id);
    }

    return (
        <div
            ref={(element) => {
                container = element;
            }}
            class="compose-channel-select"
        >
            <button
                ref={(element) => {
                    button = element;
                    props.ref?.(element);
                }}
                type="button"
                class={[
                    "compose-channel-button",
                    {
                        "compose-missing-field": props.error_id !== undefined,
                        "compose-shake": props.shaking,
                    },
                ]}
                aria-invalid={props.error_id === undefined ? undefined : "true"}
                aria-describedby={props.error_id}
                onAnimationEnd={props.on_shake_end}
                style={{"--compose-channel-color": channel()?.color}}
                aria-haspopup="listbox"
                aria-expanded={open() ? "true" : "false"}
                aria-label={(() => {
                    const current = channel();
                    return current === undefined
                        ? $t({defaultMessage: "Select a channel"})
                        : $t(
                              {defaultMessage: "Channel: {channel_name}"},
                              {channel_name: current.name},
                          );
                })()}
                onClick={() => {
                    set_filter("");
                    const index = options().findIndex(
                        (option) => option.stream_id === props.channel_id,
                    );
                    set_active(Math.max(index, 0));
                    set_open((was_open) => !was_open);
                }}
            >
                <Show when={channel()}>
                    {(current) => <ChannelIcon class="compose-channel-icon" channel={current()} />}
                </Show>
                <span class="compose-channel-name">
                    {channel()?.name ?? $t({defaultMessage: "Select a channel"})}
                </span>
                <ChevronDownIcon class="compose-channel-chevron" />
            </button>
            <Show when={open()}>
                <div class="compose-recipient-menu">
                    <input
                        ref={(element) => {
                            filter_input = element;
                        }}
                        class="compose-recipient-menu-filter"
                        type="text"
                        role="combobox"
                        aria-label={$t({defaultMessage: "Filter channels"})}
                        aria-controls={listbox_id}
                        aria-expanded="true"
                        aria-activedescendant={(() => {
                            const option = options()[active()];
                            return option === undefined ? undefined : option_id(option.stream_id);
                        })()}
                        placeholder={$t({defaultMessage: "Filter channels"})}
                        autocomplete="off"
                        value={filter()}
                        onInput={(event) => {
                            set_filter(event.currentTarget.value);
                            set_active(0);
                        }}
                        onKeyDown={(event) => {
                            if (event.key === "Escape") {
                                event.preventDefault();
                                event.stopPropagation();
                                close(true);
                                return;
                            }
                            if (event.key === "Enter" && !event.isComposing) {
                                event.preventDefault();
                                const option = options()[active()];
                                if (option !== undefined) {
                                    select(option.stream_id);
                                }
                                return;
                            }
                            if (event.key === "Tab") {
                                close(false);
                                return;
                            }
                            if (move_active(event, options().length, active(), set_active)) {
                                event.preventDefault();
                            }
                        }}
                    />
                    <ul id={listbox_id} class="compose-recipient-menu-list" role="listbox">
                        <For
                            each={options()}
                            fallback={
                                <li class="compose-recipient-menu-empty">
                                    {$t({defaultMessage: "No matching channels"})}
                                </li>
                            }
                        >
                            {(option, index) => (
                                <li
                                    id={option_id(option.stream_id)}
                                    class={[
                                        "compose-recipient-menu-option",
                                        {
                                            "compose-recipient-menu-option-active":
                                                index() === active(),
                                        },
                                    ]}
                                    role="option"
                                    aria-selected={
                                        option.stream_id === props.channel_id ? "true" : "false"
                                    }
                                    style={{"--compose-channel-color": option.color}}
                                    onPointerDown={(event) => {
                                        // Keep focus in the filter.
                                        event.preventDefault();
                                    }}
                                    onClick={() => {
                                        select(option.stream_id);
                                    }}
                                >
                                    <ChannelIcon class="compose-channel-icon" channel={option} />
                                    <span class="compose-channel-name">{option.name}</span>
                                </li>
                            )}
                        </For>
                    </ul>
                </div>
            </Show>
        </div>
    );
}

// The topic field. The compose box validates it.
export function TopicInput(props: {
    value: string;
    on_input: (topic: string) => void;
    // Enter in the topic moves on to the message.
    on_enter: () => void;
    disabled: boolean;
    placeholder: string;
    // The empty topic's name is italic wherever it shows, as in Zulip.
    placeholder_is_empty_topic: boolean;
    max_length: number;
    // The id of the field's error, if it has one.
    error_id: string | undefined;
    shaking: boolean;
    on_shake_end: () => void;
    ref?: (element: HTMLInputElement) => void;
}): JSX.Element {
    return (
        <input
            ref={(element) => {
                props.ref?.(element);
            }}
            class={[
                "compose-topic-input",
                {
                    "compose-missing-field": props.error_id !== undefined,
                    "compose-shake": props.shaking,
                    "compose-topic-input-empty-topic": props.placeholder_is_empty_topic,
                },
            ]}
            type="text"
            value={props.value}
            disabled={props.disabled}
            placeholder={props.placeholder}
            aria-label={$t({defaultMessage: "Topic"})}
            aria-invalid={props.error_id === undefined ? undefined : "true"}
            aria-describedby={props.error_id}
            maxlength={props.max_length}
            autocomplete="off"
            onInput={(event) => {
                props.on_input(event.currentTarget.value);
            }}
            onKeyDown={(event) => {
                if (event.key === "Enter" && !event.isComposing) {
                    event.preventDefault();
                    props.on_enter();
                }
            }}
            onAnimationEnd={props.on_shake_end}
        />
    );
}

const max_user_matches = 8;

// As a simple version of Zulip's person matching: names or emails
// containing the query, sorted by name.
export function matching_users(
    users: Record<number, User>,
    query: string,
    excluded_user_ids: readonly number[],
): User[] {
    const lower_query = query.trim().toLowerCase();
    if (lower_query === "") {
        return [];
    }
    return Object.values(users)
        .filter(
            (user) =>
                user.is_active &&
                !excluded_user_ids.includes(user.user_id) &&
                (user.full_name.toLowerCase().includes(lower_query) ||
                    user.email.toLowerCase().includes(lower_query)),
        )
        .toSorted((a, b) => collator.compare(a.full_name, b.full_name))
        .slice(0, max_user_matches);
}

// The recipients of a direct message as removable pills, with an
// input that adds users matching a name or email.
export function DmRecipientInput(props: {
    user_ids: number[];
    on_change: (user_ids: number[]) => void;
    // Enter in an empty input moves on to the message.
    on_enter: () => void;
    error_id: string | undefined;
    shaking: boolean;
    on_shake_end: () => void;
    ref?: (element: HTMLInputElement) => void;
}): JSX.Element {
    const {state} = use_app();
    const listbox_id = createUniqueId();
    const [query, set_query] = createSignal("");
    const [active, set_active] = createSignal(0);
    let container: HTMLDivElement | undefined;
    let input: HTMLInputElement | undefined;

    const matches = createMemo(() => matching_users(state.users, query(), props.user_ids));
    const option_id = (user_id: number): string => `${listbox_id}-${user_id}`;
    on_press_outside(
        () => container,
        () => {
            set_query("");
        },
    );

    function add(user_id: number): void {
        set_query("");
        set_active(0);
        props.on_change([...props.user_ids, user_id]);
        input?.focus();
    }

    function remove(user_id: number): void {
        props.on_change(props.user_ids.filter((id) => id !== user_id));
        input?.focus();
    }

    const user_name = (user_id: number): string =>
        state.users[user_id]?.full_name ?? $t({defaultMessage: "Unknown user"});

    return (
        <div
            ref={(element) => {
                container = element;
            }}
            class={[
                "compose-dm-recipients",
                {
                    "compose-missing-field": props.error_id !== undefined,
                    "compose-shake": props.shaking,
                },
            ]}
            onAnimationEnd={props.on_shake_end}
        >
            <span class="compose-dm-label" aria-hidden="true">
                {$t({defaultMessage: "To:"})}
            </span>
            <For each={props.user_ids}>
                {(user_id) => (
                    <span class="compose-user-pill">
                        <span class="compose-user-pill-name">{user_name(user_id)}</span>
                        <button
                            type="button"
                            class="compose-user-pill-remove"
                            aria-label={$t(
                                {defaultMessage: "Remove {full_name}"},
                                {full_name: user_name(user_id)},
                            )}
                            onClick={() => {
                                remove(user_id);
                            }}
                        >
                            <CloseIcon class="compose-user-pill-remove-icon" />
                        </button>
                    </span>
                )}
            </For>
            <input
                ref={(element) => {
                    input = element;
                    props.ref?.(element);
                }}
                class="compose-dm-input"
                type="text"
                role="combobox"
                aria-label={
                    props.user_ids.length === 0
                        ? $t({defaultMessage: "Add recipients"})
                        : $t(
                              {defaultMessage: "Add recipients to {recipient_names}"},
                              {
                                  recipient_names: intl.formatList(
                                      props.user_ids.map((user_id) => user_name(user_id)),
                                  ),
                              },
                          )
                }
                aria-autocomplete="list"
                aria-controls={listbox_id}
                aria-expanded={matches().length > 0 ? "true" : "false"}
                aria-invalid={props.error_id === undefined ? undefined : "true"}
                aria-describedby={props.error_id}
                aria-activedescendant={(() => {
                    const match = matches()[active()];
                    return match === undefined ? undefined : option_id(match.user_id);
                })()}
                placeholder={
                    props.user_ids.length === 0
                        ? $t({defaultMessage: "Type a name or email"})
                        : $t({defaultMessage: "Add another user…"})
                }
                autocomplete="off"
                value={query()}
                onInput={(event) => {
                    set_query(event.currentTarget.value);
                    set_active(0);
                }}
                onKeyDown={(event) => {
                    if (event.isComposing) {
                        return;
                    }
                    if (event.key === "Escape" && query() !== "") {
                        event.preventDefault();
                        event.stopPropagation();
                        set_query("");
                        return;
                    }
                    if (event.key === "Enter" || (event.key === "Tab" && matches().length > 0)) {
                        const match = matches()[active()];
                        if (match !== undefined) {
                            event.preventDefault();
                            add(match.user_id);
                        } else if (event.key === "Enter" && query() === "") {
                            event.preventDefault();
                            props.on_enter();
                        }
                        return;
                    }
                    if (event.key === "Backspace" && query() === "" && props.user_ids.length > 0) {
                        event.preventDefault();
                        props.on_change(props.user_ids.slice(0, -1));
                        return;
                    }
                    if (
                        (event.key === "ArrowDown" || event.key === "ArrowUp") &&
                        move_active(event, matches().length, active(), set_active)
                    ) {
                        event.preventDefault();
                    }
                }}
            />
            <Show when={matches().length > 0}>
                <ul
                    id={listbox_id}
                    class="compose-recipient-menu compose-recipient-menu-list"
                    role="listbox"
                >
                    <For each={matches()}>
                        {(user, index) => (
                            <li
                                id={option_id(user.user_id)}
                                class={[
                                    "compose-recipient-menu-option",
                                    {"compose-recipient-menu-option-active": index() === active()},
                                ]}
                                role="option"
                                aria-selected={index() === active() ? "true" : "false"}
                                onPointerDown={(event) => {
                                    event.preventDefault();
                                }}
                                onClick={() => {
                                    add(user.user_id);
                                }}
                            >
                                <span class="compose-user-option-name">{user.full_name}</span>
                                <span class="compose-user-option-email">{user.email}</span>
                            </li>
                        )}
                    </For>
                </ul>
            </Show>
        </div>
    );
}
