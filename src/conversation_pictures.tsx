// The pictures of the people in a direct message conversation, in the
// place of an icon: one person's, or up to four that share its square.
// In a larger group, the last quarter says how many more there are.

import type {JSX} from "@solidjs/web";
import {For, Show, createMemo} from "solid-js";

import "./conversation_pictures.css";
import {sorted_other_user_ids} from "./people.ts";
import {use_app} from "./state/app_context.ts";
import {UserPicture} from "./user_picture/user_picture.tsx";

// The current user may be among the participants, or not.
export function ConversationPictures(props: {
    user_ids: readonly number[];
    class: string;
}): JSX.Element {
    const {state} = use_app();
    const others = createMemo(() => sorted_other_user_ids(props.user_ids, state.current_user_id));
    const shown = (): number[] => (others().length > 4 ? others().slice(0, 3) : others());
    const hidden_count = (): number => others().length - shown().length;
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
                    <UserPicture class="conversation-picture" user_id={user_id} loading="lazy" />
                )}
            </For>
            <Show when={hidden_count() > 0}>
                <span
                    class="conversation-picture conversation-pictures-more"
                    data-count={hidden_count()}
                    aria-hidden="true"
                />
            </Show>
        </span>
    );
}
