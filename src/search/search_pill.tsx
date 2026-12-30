// The search bar's pills, as zulip/zulip's web/src/search_pill.ts
// shows them (Apache-2.0): one for each term, with the people of a
// user operator by name and avatar.

import "../pills/pill_list.css";

import type {JSX} from "@solidjs/web";
import {For, Show} from "solid-js";

import {$t, intl} from "../i18n.ts";
import {CloseIcon, DeactivatedIcon} from "../icons.tsx";
import type {NarrowCanonicalTerm} from "../narrow_terms.ts";
import {use_app} from "../state/app_context.ts";
import {find_channel} from "../state/channel_info.ts";
import type {AppState} from "../state/types.ts";
import {get_final_topic_display_name} from "../topics.ts";
import {PersonNameMarks} from "../typeahead/person_typeahead_item.tsx";
import {UserPicture} from "../user_picture/user_picture.tsx";

import type {DatePillName} from "./date_suggestions.ts";
import {date_pill_name} from "./date_suggestions.ts";

const date_pill_names: Record<DatePillName, () => string> = {
    today: () => $t({defaultMessage: "today"}),
    yesterday: () => $t({defaultMessage: "yesterday"}),
    a_week_ago: () => $t({defaultMessage: "a week ago"}),
    a_month_ago: () => $t({defaultMessage: "a month ago"}),
};

type TermNames = {channel: (id: number) => string; empty_topic: string};

function term_names(state: AppState): TermNames {
    return {
        channel: (id) => find_channel(state, id)?.name ?? $t({defaultMessage: "Unknown channel"}),
        empty_topic: get_final_topic_display_name("", state.realm),
    };
}

// The people of a term about people.
function term_user_ids(term: NarrowCanonicalTerm): readonly number[] | undefined {
    switch (term.operator) {
        case "dm":
        case "dm-including":
            return term.operand;
        case "sender":
        case "mentions":
            return [term.operand];
    }
    return undefined;
}

// What a pill or a suggestion shows for a term: the operator, and the
// operand by name.
function term_operand_label(term: NarrowCanonicalTerm, names: TermNames): string {
    switch (term.operator) {
        case "channel":
            return names.channel(term.operand);
        case "topic":
            return term.operand === "" ? names.empty_topic : term.operand;
        case "date": {
            const name = date_pill_name(term.operand);
            return name === undefined ? term.operand : date_pill_names[name]();
        }
    }
    return String(term.operand);
}

// A term as text, such as "channel: design".
export function search_term_text(term: NarrowCanonicalTerm, state: AppState): string {
    const user_ids = term_user_ids(term);
    const operand =
        user_ids === undefined
            ? term_operand_label(term, term_names(state))
            : intl.formatList(
                  user_ids.map(
                      (user_id) =>
                          state.users[user_id]?.full_name ?? $t({defaultMessage: "Unknown user"}),
                  ),
              );
    return `${term.negated ? "-" : ""}${term.operator}: ${operand}`;
}

// The term without one of the people of a group direct message pill,
// as the web app's on_pill_exit removes one person from such a pill.
// Undefined where the term has no one else.
export function term_without_user(
    term: NarrowCanonicalTerm,
    user_id: number,
): NarrowCanonicalTerm | undefined {
    if (term.operator !== "dm" && term.operator !== "dm-including") {
        return undefined;
    }
    const operand = term.operand.filter((id) => id !== user_id);
    return operand.length === 0 ? undefined : {...term, operand};
}

function UserPillContent(props: {
    user_ids: readonly number[];
    // Gives each person a button that removes them from the pill.
    on_remove_user?: (user_id: number) => void;
}): JSX.Element {
    const {state} = use_app();
    return (
        <For each={props.user_ids}>
            {(user_id) => (
                <span
                    class={[
                        "search-pill-user",
                        {
                            "search-pill-deactivated-user":
                                state.users[user_id]?.is_active === false,
                        },
                    ]}
                >
                    <UserPicture class="search-pill-avatar" user_id={user_id} />
                    <Show when={state.users[user_id]?.is_active === false}>
                        <DeactivatedIcon class="search-pill-deactivated-icon" />
                    </Show>
                    <span dir="auto" class="search-pill-value">
                        <Show
                            when={state.users[user_id]}
                            fallback={$t({defaultMessage: "Unknown user"})}
                        >
                            {(user) => (
                                <>
                                    {user().full_name}
                                    <PersonNameMarks user={user()} />
                                </>
                            )}
                        </Show>
                    </span>
                    <Show when={props.on_remove_user}>
                        {(on_remove_user) => (
                            <PillRemoveButton
                                on_remove={() => {
                                    on_remove_user()(user_id);
                                }}
                            />
                        )}
                    </Show>
                </span>
            )}
        </For>
    );
}

// A term as a pill, without the button to remove it.
export function SearchPillContent(props: {term: NarrowCanonicalTerm}): JSX.Element {
    const {state} = use_app();
    const user_ids = (): readonly number[] | undefined => term_user_ids(props.term);
    return (
        <>
            <span class="search-pill-operator">
                {`${props.term.negated ? "-" : ""}${props.term.operator}:`}
            </span>
            <Show
                when={user_ids()}
                fallback={
                    <span
                        class={[
                            "search-pill-value",
                            {
                                "search-pill-empty-topic":
                                    props.term.operator === "topic" && props.term.operand === "",
                            },
                        ]}
                    >
                        {term_operand_label(props.term, term_names(state))}
                    </span>
                }
            >
                {(ids) => <UserPillContent user_ids={ids()} />}
            </Show>
        </>
    );
}

function PillRemoveButton(props: {on_remove: () => void}): JSX.Element {
    return (
        <button
            type="button"
            class="pill-button pill-remove"
            tabindex="-1"
            aria-label={$t({defaultMessage: "Remove"})}
            // Keep the focus in the search field.
            onMouseDown={(event) => {
                event.preventDefault();
            }}
            onClick={() => {
                props.on_remove();
            }}
        >
            <CloseIcon class="pill-button-icon" />
        </button>
    );
}

// A pill of a group direct message names each person with a button
// that removes only them, as the web app's search_user_pill.hbs.
export function SearchPill(props: {
    term: NarrowCanonicalTerm;
    on_remove: () => void;
    on_change: (term: NarrowCanonicalTerm) => void;
}): JSX.Element {
    const group_user_ids = (): readonly number[] | undefined =>
        (props.term.operator === "dm" || props.term.operator === "dm-including") &&
        props.term.operand.length > 1
            ? props.term.operand
            : undefined;
    return (
        <span
            class={["search-pill", {"search-pill-group": group_user_ids() !== undefined}]}
            role="listitem"
            // The search bar moves the focus between its pills.
            tabindex="-1"
        >
            <Show
                when={group_user_ids()}
                fallback={
                    <>
                        <SearchPillContent term={props.term} />
                        <PillRemoveButton on_remove={props.on_remove} />
                    </>
                }
            >
                {(user_ids) => (
                    <>
                        <span class="search-pill-operator">
                            {`${props.term.negated ? "-" : ""}${props.term.operator}:`}
                        </span>
                        <UserPillContent
                            user_ids={user_ids()}
                            on_remove_user={(user_id) => {
                                const term = term_without_user(props.term, user_id);
                                if (term === undefined) {
                                    props.on_remove();
                                } else {
                                    props.on_change(term);
                                }
                            }}
                        />
                    </>
                )}
            </Show>
        </span>
    );
}
