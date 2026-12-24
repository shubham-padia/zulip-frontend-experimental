// The pills of an input that takes several people, groups, channels
// or emails, with the keys of zulip/zulip's web/src/input_pill.ts
// (Apache-2.0): Backspace or the Left key at the start of the input
// focuses the last pill, as a sign that it is next to go; the Left
// and Right keys move between the pills and back to the input; and
// Backspace removes the focused one. Copying a focused pill copies
// its text.

import "./pill_list.css";

import type {JSX} from "@solidjs/web";
import {Show, createUniqueId} from "solid-js";

import {$t} from "../i18n.ts";
import type {IconComponent} from "../icons.tsx";
import {BotIcon, CloseIcon, DeactivatedIcon} from "../icons.tsx";
import {reading_order_key} from "../layout/page_direction.ts";
import type {CardTarget} from "../popovers/popover_state.ts";
import {toggle_card} from "../popovers/popover_state.ts";
import {use_app} from "../state/app_context.ts";
import {UserPicture} from "../user_picture/user_picture.tsx";
import {UserStatusEmoji} from "../user_status/user_status_emoji.tsx";

function pill_elements(list: HTMLElement): HTMLElement[] {
    return [...list.querySelectorAll<HTMLElement>(":scope > [data-pill-text]")];
}

// For the keys of the input: whether the key focused the last pill.
export function focus_last_pill(event: KeyboardEvent, list: HTMLElement | undefined): boolean {
    const input = event.currentTarget;
    if (
        !(input instanceof HTMLInputElement) ||
        input.selectionStart !== 0 ||
        input.selectionEnd !== 0 ||
        !["Backspace", "ArrowLeft"].includes(reading_order_key(event.key))
    ) {
        return false;
    }
    const last = list === undefined ? undefined : pill_elements(list).at(-1);
    if (last === undefined) {
        return false;
    }
    event.preventDefault();
    last.focus();
    return true;
}

export function PillList(props: {
    // The list's name, for screen readers.
    label: string;
    ref: (element: HTMLElement) => void;
    // The input after the pills, which takes the focus back.
    input: () => HTMLInputElement | undefined;
    on_remove: (index: number) => void;
    children: JSX.Element;
}): JSX.Element {
    let list: HTMLElement | undefined;

    function on_keydown(event: KeyboardEvent): void {
        const pills = pill_elements(list!);
        const index = pills.findIndex((pill) => pill === event.target);
        if (index === -1) {
            return;
        }
        switch (reading_order_key(event.key)) {
            case "ArrowLeft":
                event.preventDefault();
                pills[Math.max(0, index - 1)]!.focus();
                break;
            case "ArrowRight":
                event.preventDefault();
                (pills[index + 1] ?? props.input())?.focus();
                break;
            case "Backspace":
            case "Delete":
                event.preventDefault();
                props.on_remove(index);
                props.input()?.focus();
                break;
        }
    }

    function on_copy(event: ClipboardEvent): void {
        const pill = pill_elements(list!).find((element) => element === document.activeElement);
        const text = pill?.dataset["pillText"];
        if (text !== undefined) {
            event.clipboardData?.setData("text/plain", text);
            event.preventDefault();
        }
    }

    return (
        <span
            ref={(element) => {
                list = element;
                props.ref(element);
            }}
            class="pill-list"
            role="list"
            aria-label={props.label}
            onKeyDown={on_keydown}
            onCopy={on_copy}
        >
            {props.children}
        </span>
    );
}

// A small button in a pill.
export function PillButton(props: {
    label: string;
    // The id of what the button is for, which screen readers say after
    // the label.
    subject_id?: string;
    icon: IconComponent;
    class?: string;
    // Leaves the button out of the Tab order, where a key does the
    // same.
    has_key?: boolean;
    on_click: () => void;
}): JSX.Element {
    const id = createUniqueId();
    return (
        <button
            id={id}
            type="button"
            class={["pill-button", props.class ?? ""]}
            tabindex={props.has_key === true ? "-1" : undefined}
            aria-label={props.label}
            aria-labelledby={
                props.subject_id === undefined ? undefined : `${id} ${props.subject_id}`
            }
            onClick={() => {
                props.on_click();
            }}
        >
            <props.icon class="pill-button-icon" />
        </button>
    );
}

// The avatar in a user's pill, also of a user the client lacks.
export function UserPillImage(props: {user_id: number}): JSX.Element {
    const {state} = use_app();
    return (
        <>
            <UserPicture class="pill-image" user_id={props.user_id} />
            <Show when={state.users[props.user_id]?.is_active === false}>
                <DeactivatedIcon class="pill-deactivated-icon" />
            </Show>
        </>
    );
}

// What follows the name in a user's pill: whether they are a guest or
// a bot, and, where a message goes to them, their status emoji.
export function UserPillMarks(props: {user_id: number; show_status?: boolean}): JSX.Element {
    const {state} = use_app();
    return (
        <Show when={state.users[props.user_id]}>
            {(user) => (
                <>
                    <Show when={user().is_guest && state.realm.realm_enable_guest_user_indicator}>
                        <i class="pill-guest">{$t({defaultMessage: "(guest)"})}</i>
                    </Show>
                    <Show when={props.show_status === true}>
                        <UserStatusEmoji user_id={props.user_id} />
                    </Show>
                    <Show when={user().is_bot}>
                        <span class="pill-bot" role="img" aria-label={$t({defaultMessage: "Bot"})}>
                            <BotIcon class="pill-bot-icon" />
                        </span>
                    </Show>
                </>
            )}
        </Show>
    );
}

// A pill in a PillList: its image or icon, its name and the button
// that removes it.
export function PillItem(props: {
    name: string;
    // The beginning of the name that is enough to see, from
    // first_names. The rest is in a tooltip.
    first_name?: string | undefined;
    // The id of the name, for buttons in children.
    name_id?: string;
    // What copying the pill copies, if not its name.
    text?: string | undefined;
    // A UserPillImage, or an icon with the class pill-icon.
    image?: JSX.Element;
    class?: string | undefined;
    data?: Record<string, string> | undefined;
    // Strikes the name through, as of a deactivated user.
    deactivated?: boolean;
    disabled?: boolean | undefined;
    // What a click on the pill shows.
    card?: CardTarget | undefined;
    on_remove: () => void;
    // What goes between the name and the button.
    children?: JSX.Element;
}): JSX.Element {
    const own_name_id = createUniqueId();
    const name_id = (): string => props.name_id ?? own_name_id;
    const shown_name = (): string => props.first_name ?? props.name;
    const hidden_name = (): string => props.name.slice(shown_name().length);
    function toggle(event: Event & {currentTarget: HTMLElement}): void {
        const {target, currentTarget} = event;
        if (
            props.card !== undefined &&
            target instanceof Element &&
            target.closest("button") === null
        ) {
            toggle_card(props.card, currentTarget);
        }
    }

    return (
        <span
            {...props.data}
            data-pill-text={props.text ?? props.name}
            class={["pill", props.class ?? "", {"pill-deactivated": props.deactivated === true}]}
            role="listitem"
            tabindex={props.disabled === true ? undefined : 0}
            data-tooltip={hidden_name() === "" ? undefined : props.name}
            onClick={toggle}
            onKeyDown={(event) => {
                if (event.key === "Enter" && props.card !== undefined) {
                    event.preventDefault();
                    toggle(event);
                }
            }}
        >
            {props.image}
            <span id={name_id()} dir="auto" class="pill-name">
                {shown_name()}
                <Show when={hidden_name()}>
                    {(rest) => <span class="visually-hidden">{rest()}</span>}
                </Show>
            </span>
            {props.children}
            <Show when={props.disabled !== true}>
                <PillButton
                    label={$t({defaultMessage: "Remove"})}
                    subject_id={name_id()}
                    icon={CloseIcon}
                    class="pill-remove"
                    has_key
                    on_click={props.on_remove}
                />
            </Show>
        </span>
    );
}
