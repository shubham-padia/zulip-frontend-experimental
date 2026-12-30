// The text of a message's field in pieces, for what is drawn over it:
// files, and what does not fit in a message.

import {code_point_length} from "../util.ts";

import type {FileToken} from "./file_tokens.ts";
import {file_contents, find_file_tokens} from "./file_tokens.ts";

export type MessagePiece = {text: string; token: FileToken | undefined; is_over: boolean};

// Where the text goes over the limit, if it does.
export function overflow_start(
    text: string,
    max_message_length: number,
    markdown: (label: string) => string,
): number | undefined {
    // As content_to_send, which leaves these out.
    const end = text.trimEnd().length;
    let position = /^(?:\r?\n)*/.exec(text)![0].length;
    let remaining = max_message_length;
    const take_text = (until: number): boolean => {
        const letters = [...text.slice(position, until)];
        position += letters.slice(0, remaining).join("").length;
        remaining -= letters.length;
        return remaining >= 0;
    };
    for (const token of file_contents(text, markdown)) {
        if (!take_text(token.start)) {
            return position;
        }
        remaining -= code_point_length(token.content);
        if (remaining < 0) {
            return token.start;
        }
        position = token.end;
    }
    return take_text(end) ? undefined : position;
}

// Where in the text a position of the message's content is.
export function field_position(
    text: string,
    content_position: number,
    markdown: (label: string) => string,
): number {
    let position = 0;
    let remaining = content_position;
    for (const token of file_contents(text, markdown)) {
        if (position + remaining <= token.start) {
            break;
        }
        remaining -= token.start - position + token.content.length;
        position = token.end;
    }
    return position + Math.max(0, remaining);
}

export function message_pieces(text: string, over_from: number = text.length): MessagePiece[] {
    const pieces: MessagePiece[] = [];
    let position = 0;
    const add_text = (until: number): void => {
        const limit = Math.min(Math.max(over_from, position), until);
        for (const [start, end, is_over] of [
            [position, limit, false],
            [limit, until, true],
        ] as const) {
            if (start < end) {
                pieces.push({text: text.slice(start, end), token: undefined, is_over});
            }
        }
    };
    for (const token of find_file_tokens(text)) {
        add_text(token.start);
        pieces.push({
            text: text.slice(token.start, token.end),
            token,
            is_over: token.start >= over_from,
        });
        position = token.end;
    }
    add_text(text.length);
    return pieces;
}
