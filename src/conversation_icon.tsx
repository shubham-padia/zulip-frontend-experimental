// The icon of a direct message conversation: a figure for one person,
// or several for a group, in the color of the person, or of the
// group's first one.

import type {JSX} from "@solidjs/web";
import {Show} from "solid-js";

import {type IconShade, PersonIcon, UsersIcon} from "./icons.tsx";
import {sorted_other_user_ids} from "./narrow_terms.ts";
import {use_app} from "./state/app_context.ts";

const person_shades: readonly IconShade[] = [
    "blue",
    "orange",
    "teal",
    "pink",
    "green",
    "violet",
    "amber",
];

function person_shade(user_id: number): IconShade {
    return person_shades[user_id % person_shades.length] ?? "gray";
}

// The current user may be among the participants, or not.
export function ConversationIcon(props: {user_ids: readonly number[]; class: string}): JSX.Element {
    const {state} = use_app();
    const others = (): number[] => sorted_other_user_ids(props.user_ids, state.current_user_id);
    const shade = (): IconShade => {
        const first = others()[0];
        return first === undefined ? "gray" : person_shade(first);
    };
    return (
        <Show
            when={others().length > 1}
            fallback={<PersonIcon class={props.class} shade={shade()} />}
        >
            <UsersIcon class={props.class} shade={shade()} />
        </Show>
    );
}
