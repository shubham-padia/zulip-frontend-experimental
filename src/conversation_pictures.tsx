// The pictures of the people in a direct message conversation, in the
// place of an icon: one person's, or those of two overlapping for a
// group.

import type {JSX} from "@solidjs/web";
import {For} from "solid-js";

import "./conversation_pictures.css";
import {sorted_other_user_ids} from "./narrow_terms.ts";
import {avatar_url_by_id} from "./people.ts";
import {use_app} from "./state/app_context.ts";

// The current user may be among the participants, or not.
export function ConversationPictures(props: {
    user_ids: readonly number[];
    class: string;
}): JSX.Element {
    const {state} = use_app();
    const shown = (): number[] =>
        sorted_other_user_ids(props.user_ids, state.current_user_id).slice(0, 2);
    return (
        <span
            class={[
                "conversation-pictures",
                {"conversation-pictures-group": shown().length > 1},
                props.class,
            ]}
        >
            <For each={shown()}>
                {(user_id) => (
                    <img
                        class="conversation-picture"
                        src={avatar_url_by_id(user_id, state.users)}
                        alt=""
                        loading="lazy"
                    />
                )}
            </For>
        </span>
    );
}
