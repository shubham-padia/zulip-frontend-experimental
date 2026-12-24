// The message length indicator, as zulip/zulip's
// compose_validate.check_overflow_text (Apache-2.0): it shows the
// characters left once fewer than 900 are, and a negative number
// once the message is too long to send.

import {code_point_length} from "../util.ts";

import {content_to_send} from "./compose_validate.ts";

export const approaching_limit_characters = 900;

export type MessageLengthStatus = {
    level: "ok" | "approaching" | "over";
    remaining_characters: number;
};

export function message_length_status(
    content: string,
    max_message_length: number,
): MessageLengthStatus {
    const length = code_point_length(content_to_send(content));
    const remaining_characters = max_message_length - length;
    if (remaining_characters < 0) {
        return {level: "over", remaining_characters};
    }
    if (remaining_characters <= approaching_limit_characters) {
        return {level: "approaching", remaining_characters};
    }
    return {level: "ok", remaining_characters};
}
