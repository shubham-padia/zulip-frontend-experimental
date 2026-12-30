// How many people are in a channel, as a sentence.

import {$t} from "../i18n.ts";

export function subscriber_count_text(count: number): string {
    return $t(
        {
            defaultMessage:
                "{count, plural, =0 {No subscribers} =1 {1 subscriber} other {# subscribers}}",
        },
        {count},
    );
}
