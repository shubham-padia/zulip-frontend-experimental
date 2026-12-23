// The back button of the bar at the top of a phone's screen, as a phone
// app's: it goes back where the user came from
// in this app, or, on the first page of a visit, up from the narrow:
// from a topic to its channel, and from any other narrow to the home
// view.

import type {JSX} from "@solidjs/web";
import {Show} from "solid-js";

import {$t} from "../i18n.ts";
import {ArrowLeftIcon} from "../icons.tsx";
import type {Narrow} from "../narrow_url.ts";
import {narrow_to_hash} from "../narrow_url.ts";
import {close_beside_inbox, is_open_beside_inbox} from "../routing/beside_inbox.ts";
import {home_view_hash} from "../routing/home_view.ts";
import {use_app} from "../state/app_context.ts";
import {make_narrow_url_context} from "../state/narrow_url_context.ts";
import type {AppState} from "../state/types.ts";

// Where up from the narrow is, or undefined where the narrow is the
// home view.
export function up_hash(narrow: Narrow | undefined, state: AppState): string | undefined {
    if (narrow?.kind === "topic") {
        return narrow_to_hash(
            {kind: "channel", channel_id: narrow.channel_id},
            make_narrow_url_context(state),
        );
    }
    const home = home_view_hash(state);
    return narrow?.kind === "combined_feed" && home === "#feed" ? undefined : home;
}

export function NavbarBackButton(props: {
    // Undefined for a view that is not a narrow.
    narrow: Narrow | undefined;
    // How many entries back in the browser's history the view before
    // this one is, or 0 without one.
    steps_to_view_before: number;
}): JSX.Element {
    const {state} = use_app();
    const up = (): string | undefined => up_hash(props.narrow, state);
    return (
        <Show when={props.steps_to_view_before > 0 || up() !== undefined}>
            <a
                class="navbar-icon-button navbar-back-button"
                // The link goes up, for a new tab.
                href={up() ?? "#feed"}
                aria-label={$t({defaultMessage: "Back"})}
                data-tooltip={$t({defaultMessage: "Back"})}
                onClick={(event) => {
                    if (is_open_beside_inbox()) {
                        event.preventDefault();
                        close_beside_inbox();
                    } else if (props.steps_to_view_before > 0) {
                        event.preventDefault();
                        window.history.go(-props.steps_to_view_before);
                    }
                }}
            >
                <ArrowLeftIcon class="app-icon" />
            </a>
        </Show>
    );
}
