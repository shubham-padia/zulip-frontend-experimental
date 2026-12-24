// The word beside the name of those one writes to differently: guests,
// where the organization asks for it, and bots. Other roles are in the
// person's profile.

import "./person_label.css";

import type {JSX} from "@solidjs/web";
import {Show} from "solid-js";

import {$t} from "../i18n.ts";
import {use_app} from "../state/app_context.ts";

export function PersonLabel(props: {person: {is_guest: boolean; is_bot: boolean}}): JSX.Element {
    const {state} = use_app();
    return (
        <>
            <Show when={props.person.is_guest && state.realm.realm_enable_guest_user_indicator}>
                {" "}
                <span class="person-label person-label-guest">{$t({defaultMessage: "Guest"})}</span>
            </Show>
            <Show when={props.person.is_bot}>
                {" "}
                <span class="person-label">{$t({defaultMessage: "Bot"})}</span>
            </Show>
        </>
    );
}
