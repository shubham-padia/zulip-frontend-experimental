// The navbar's back button, on screens where the left sidebar is an
// overlay, as a phone app's: it goes back where the user came from
// in this app, or, on the first page of a visit, up from the narrow:
// from a topic to its channel, and from any other narrow to the home
// view.

import "./navbar_back_button.css";

import type {JSX} from "@solidjs/web";
import {Show} from "solid-js";

import {$t} from "../i18n.ts";
import {ArrowLeftIcon} from "../icons.tsx";
import type {Narrow} from "../narrow_url.ts";
import {narrow_to_hash} from "../narrow_url.ts";
import {use_app} from "../state/app_context.ts";
import {make_narrow_url_context} from "../state/narrow_url_context.ts";
import type {AppState, WebHomeView} from "../state/types.ts";

const home_view_hashes: Record<WebHomeView, string> = {
    inbox: "#inbox",
    recent_topics: "#recent",
    all_messages: "#feed",
};

// Where up from the narrow is, or undefined where the narrow is the
// home view.
export function up_hash(narrow: Narrow, state: AppState): string | undefined {
    if (narrow.kind === "topic") {
        return narrow_to_hash(
            {kind: "channel", channel_id: narrow.channel_id},
            make_narrow_url_context(state),
        );
    }
    const home = home_view_hashes[state.user_settings.web_home_view];
    return narrow.kind === "combined_feed" && home === "#feed" ? undefined : home;
}

export function NavbarBackButton(props: {
    narrow: Narrow;
    // How many of the browser's history entries before this one are
    // this app's.
    history_depth: number;
}): JSX.Element {
    const {state} = use_app();
    const up = (): string | undefined => up_hash(props.narrow, state);
    return (
        <Show when={props.history_depth > 0 || up() !== undefined}>
            <a
                class="navbar-icon-button navbar-back-button"
                // The link goes up, for a new tab.
                href={up() ?? "#feed"}
                aria-label={$t({defaultMessage: "Back"})}
                data-tooltip={$t({defaultMessage: "Back"})}
                onClick={(event) => {
                    if (props.history_depth > 0) {
                        event.preventDefault();
                        window.history.back();
                    }
                }}
            >
                <ArrowLeftIcon class="app-icon" />
            </a>
        </Show>
    );
}
