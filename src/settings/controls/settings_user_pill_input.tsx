// The users of a profile field: a pill for each, and suggestions of
// people, not bots, as the web app's user_pill.ts.

import type {JSX} from "@solidjs/web";

import {MemberPillInput} from "../../pills/member_pill_input.tsx";
import {use_app} from "../../state/app_context.ts";
import {with_plain_users} from "../../state/plain_state.ts";
import {create_lazy_snapshot} from "../../typeahead/lazy_snapshot.ts";
import {build_recency} from "../../typeahead/people_ranking.ts";
import {get_person_suggestions} from "../../typeahead/person_suggestions.ts";
import type {GroupPillSuggestion} from "../group_pills.ts";

export function SettingsUserPillInput(props: {
    id?: string;
    user_ids: readonly number[];
    on_change: (user_ids: number[]) => void;
    disabled?: boolean;
    label: string;
}): JSX.Element {
    const {state} = use_app();
    // How recently people wrote, kept until the input is empty again.
    const recency = create_lazy_snapshot(() => build_recency(state));

    function suggest(query: string): GroupPillSuggestion[] {
        if (query.trim() === "") {
            return [];
        }
        return get_person_suggestions(query, with_plain_users(state), {
            want_broadcast: false,
            is_dm: false,
            groups: "dm",
            stream_id: undefined,
            topic: undefined,
            recency: recency.get(),
            exclude_user_ids: props.user_ids,
        }).flatMap((item) => (item.type === "user" && !item.user.is_bot ? item : []));
    }

    return (
        <MemberPillInput
            id={props.id}
            class="settings-pill-field"
            pills={props.user_ids.map((user_id) => ({type: "user", user_id}))}
            on_change={(pills) => {
                props.on_change(
                    pills.flatMap((pill) => (pill.type === "user" ? pill.user_id : [])),
                );
            }}
            suggest={suggest}
            on_text_change={(has_text) => {
                if (!has_text) {
                    recency.clear();
                }
            }}
            label={props.label}
            placeholder=""
            disabled={props.disabled}
        />
    );
}
