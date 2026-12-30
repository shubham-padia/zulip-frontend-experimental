// The search bar's pills, as zulip/zulip's web/src/search_pill.ts
// shows them (Apache-2.0): one for each term, with the people of a
// user operator by name and avatar.

import "../pills/pill_list.css";

import type {JSX} from "@solidjs/web";
import {For, Show} from "solid-js";

import {$t} from "../i18n.ts";
import {CloseIcon, DeactivatedIcon} from "../icons.tsx";
import type {NarrowCanonicalTerm} from "../narrow_terms.ts";
import {term_to_suggestion} from "../narrow_terms.ts";
import {use_app} from "../state/app_context.ts";
import {PersonNameMarks} from "../typeahead/person_typeahead_item.tsx";
import {UserPicture} from "../user_picture/user_picture.tsx";

import {FilterSign} from "./filter_sign.tsx";
import {display_names, term_operand_label, term_user_ids} from "./term_labels.ts";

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

// On the corner of a deactivated person's picture.
function DeactivatedMark(props: {user_id: number}): JSX.Element {
    const {state} = use_app();
    return (
        <Show when={state.users[props.user_id]?.is_active === false}>
            <DeactivatedIcon class="search-pill-deactivated-icon" />
        </Show>
    );
}

function UserPillContent(props: {
    user_ids: readonly number[];
    // Whether each name has its picture, for a pill of several people.
    has_pictures: boolean;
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
                    <Show when={props.has_pictures}>
                        <UserPicture class="search-pill-avatar" user_id={user_id} />
                        <DeactivatedMark user_id={user_id} />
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
    const only_user_id = (): number | undefined =>
        user_ids()?.length === 1 ? user_ids()?.[0] : undefined;
    const has_sign = (): boolean => user_ids() === undefined || only_user_id() !== undefined;
    return (
        <>
            <Show when={has_sign()}>
                <FilterSign filter={{...term_to_suggestion(props.term), term: props.term}} />
            </Show>
            <Show when={only_user_id()}>
                {(user_id) => <DeactivatedMark user_id={user_id()} />}
            </Show>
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
                        {term_operand_label(props.term, display_names(state))}
                    </span>
                }
            >
                {(ids) => <UserPillContent user_ids={ids()} has_pictures={!has_sign()} />}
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
                            has_pictures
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
