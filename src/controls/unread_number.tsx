// The number of unread messages on a sign, where there is no room for a
// long one.

import type {JSX} from "@solidjs/web";

import {$t} from "../i18n.ts";

export function UnreadNumber(props: {count: number}): JSX.Element {
    return (
        <>
            <bdi>{props.count > 99 ? "99+" : props.count}</bdi>
            <span class="visually-hidden"> {$t({defaultMessage: "Unread"})}</span>
        </>
    );
}
