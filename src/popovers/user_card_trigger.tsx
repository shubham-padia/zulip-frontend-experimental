// A user's name or pill that opens their card, as zulip/zulip's
// .view_user_profile (Apache-2.0). The card is drawn here rather than
// by PopoverLayer, as what is outside a modal dialog is inert.

import type {JSX} from "@solidjs/web";
import {Show, createSignal} from "solid-js";

import {UserCard} from "./user_card.tsx";

export function UserCardTrigger(props: {
    user_id: number;
    class?: JSX.ClassValue;
    children: JSX.Element;
}): JSX.Element {
    let button: HTMLButtonElement | undefined;
    // The user of the open card: a bot's card can go on to its owner's.
    const [card_user_id, set_card_user_id] = createSignal<number>();
    return (
        <>
            <button
                ref={(element) => {
                    button = element;
                }}
                type="button"
                class={props.class}
                data-user-id={props.user_id}
                aria-haspopup="dialog"
                aria-expanded={card_user_id() === undefined ? "false" : "true"}
                onClick={() => {
                    set_card_user_id((current) =>
                        current === undefined ? props.user_id : undefined,
                    );
                }}
            >
                {props.children}
            </button>
            <Show when={card_user_id()} keyed>
                {(user_id) => (
                    <UserCard
                        user_id={user_id}
                        anchor={button!}
                        placement="right-start"
                        on_show_user={set_card_user_id}
                        on_close={() => {
                            set_card_user_id(undefined);
                        }}
                    />
                )}
            </Show>
        </>
    );
}
