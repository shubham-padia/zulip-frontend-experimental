import type {JSX} from "@solidjs/web";
import {Show} from "solid-js";

import {DeactivatedIcon} from "../icons.tsx";
import type {PresenceStatus} from "../state/presence.ts";

import "./presence_dot.css";

// The mark of a user's presence, or as in Zulip, an icon for one who
// has been deactivated. In a .presence-holder, it sits on the corner of
// the picture before it.
export function PresenceDot(props: {
    status: PresenceStatus | "deactivated";
    class?: string;
    tooltip?: string | undefined;
}): JSX.Element {
    return (
        <Show
            when={props.status !== "deactivated"}
            fallback={
                <span
                    class={["presence-dot", "presence-dot-deactivated", props.class]}
                    aria-hidden="true"
                >
                    <DeactivatedIcon class="presence-dot-deactivated-icon" />
                </span>
            }
        >
            <span
                class={["presence-dot", `presence-dot-${props.status}`, props.class]}
                data-tooltip={props.tooltip}
                aria-hidden="true"
            />
        </Show>
    );
}
