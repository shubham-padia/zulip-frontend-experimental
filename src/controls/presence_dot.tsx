import type {JSX} from "@solidjs/web";
import {Show} from "solid-js";

import {DeactivatedIcon} from "../icons.tsx";
import type {PresenceStatus} from "../state/presence.ts";

import "./presence_dot.css";

// The sidebars' presence dot of a user, or as in Zulip, an icon for
// one who has been deactivated.
export function PresenceDot(props: {status: PresenceStatus | "deactivated"}): JSX.Element {
    return (
        <Show
            when={props.status !== "deactivated"}
            fallback={<DeactivatedIcon class="presence-dot-deactivated-icon" />}
        >
            <span class={["presence-dot", `presence-dot-${props.status}`]} aria-hidden="true" />
        </Show>
    );
}
