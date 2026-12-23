// The icon of a direct message conversation: a figure for one person,
// or several for a group. They are gray: only channels have a color.

import type {JSX} from "@solidjs/web";
import {Show} from "solid-js";

import {PersonIcon, UsersIcon} from "./icons.tsx";
import {sorted_other_user_ids} from "./narrow_terms.ts";
import {use_app} from "./state/app_context.ts";

// The current user may be among the participants, or not.
export function ConversationIcon(props: {user_ids: readonly number[]; class: string}): JSX.Element {
    const {state} = use_app();
    const others = (): number[] => sorted_other_user_ids(props.user_ids, state.current_user_id);
    return (
        <Show when={others().length > 1} fallback={<PersonIcon class={props.class} shade="gray" />}>
            <UsersIcon class={props.class} shade="gray" />
        </Show>
    );
}
