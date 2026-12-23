import type {JSX} from "@solidjs/web";

import type {PresenceStatus} from "../state/presence.ts";

import "./presence_dot.css";

// The sidebars' presence dot of a user.
export function PresenceDot(props: {status: PresenceStatus | "deactivated"}): JSX.Element {
    return <span class={["presence-dot", `presence-dot-${props.status}`]} aria-hidden="true" />;
}
