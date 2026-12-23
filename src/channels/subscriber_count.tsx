// How many people are in a channel, as a sentence, and as an icon with
// the number.

import type {JSX} from "@solidjs/web";

import {$t, intl} from "../i18n.ts";
import {UsersIcon} from "../icons.tsx";

export function subscriber_count_text(count: number): string {
    return $t(
        {
            defaultMessage:
                "{count, plural, =0 {No subscribers} =1 {1 subscriber} other {# subscribers}}",
        },
        {count},
    );
}

// Screen readers get the sentence.
export function SubscriberCount(props: {count: number; icon_class: string}): JSX.Element {
    return (
        <>
            <UsersIcon class={props.icon_class} />
            <span aria-hidden="true">{intl.formatNumber(props.count)}</span>
            <span class="visually-hidden">{subscriber_count_text(props.count)}</span>
        </>
    );
}
