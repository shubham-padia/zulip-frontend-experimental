// Makes several messages of one that is too long: the box keeps what fits,
// and the rest is a draft, which opens once the first message is sent.

import {createEffect, createMemo, createSignal} from "solid-js";

import {use_app} from "../state/app_context.ts";

import {compose_drafts} from "./compose_drafts.ts";
import {same_recipient_exactly} from "./compose_recipient.ts";
import type {ComposeController} from "./compose_state.ts";
import {apply_selection} from "./compose_textarea.ts";
import type {Uploads} from "./create_uploads.tsx";
import {find_file_tokens} from "./file_tokens.ts";
import {field_position} from "./message_pieces.ts";
import {count_messages, split_message} from "./split_message.ts";

export type MessageSplit = {
    // How many messages the text makes.
    count: () => number;
    split: () => void;
    // Whether the rest of the message waits for this one to be sent.
    has_rest: () => boolean;
    put_back: () => void;
    // Returns what opens the rest after sending, if there is any.
    take_rest: () => (() => void) | undefined;
};

type SavedRest = {
    draft_id: string;
    // As it was saved.
    content: string;
    // The message in the box that it belongs to.
    message_number: number;
    // The whole content before splitting, and what the box kept of it.
    whole: string;
    first: string;
    // The field's text before, unless the rest has more than was in it.
    text: string | undefined;
    // What waited already, which is in the content, too.
    earlier: SavedRest | undefined;
};

export function create_message_split(options: {
    compose: ComposeController;
    uploads: Uploads;
    get_textarea: () => HTMLTextAreaElement | undefined;
}): MessageSplit {
    const {compose, uploads} = options;
    const {state} = use_app();
    const drafts = compose_drafts(state);
    const [saved_rest, set_saved_rest] = createSignal<SavedRest | undefined>(undefined);
    const content = createMemo(() => compose.snapshot().content);

    // Someone who meanwhile writes another message, or to someone else,
    // finds the rest in the drafts.
    const current_rest = createMemo((): SavedRest | undefined => {
        const saved = saved_rest();
        if (saved === undefined || saved.message_number !== compose.message_number()) {
            return undefined;
        }
        const draft = drafts.watch_all()[saved.draft_id];
        return draft !== undefined && same_recipient_exactly(draft, compose.snapshot().recipient)
            ? saved
            : undefined;
    });

    // Undoing the split brings the rest back, and doing it again takes it.
    createEffect(
        () => {
            const saved = saved_rest();
            return {
                now: content(),
                saved: saved?.message_number === compose.message_number() ? saved : undefined,
            };
        },
        ({now, saved}, previous) => {
            if (saved === undefined) {
                return;
            }
            if (now === saved.whole) {
                // Unless the user has changed it.
                if (drafts.get(saved.draft_id)?.content !== saved.content) {
                    return;
                }
                drafts.delete([saved.draft_id]);
                if (saved.earlier !== undefined) {
                    set_saved_rest({
                        ...saved.earlier,
                        draft_id: compose.save_other_draft(saved.earlier.content),
                    });
                }
            } else if (
                now === saved.first &&
                previous?.now === saved.whole &&
                drafts.get(saved.draft_id) === undefined
            ) {
                set_saved_rest({...saved, draft_id: compose.save_other_draft(saved.content)});
            }
        },
    );

    function set_text(textarea: HTMLTextAreaElement, text: string): void {
        apply_selection(textarea, {text, start: text.length, end: text.length});
    }

    function split_in(textarea: HTMLTextAreaElement): void {
        const whole = compose.snapshot().content;
        const {position, ending, rest} = split_message(whole, state.realm.max_message_length);
        const text = textarea.value;
        const end = field_position(text, position, uploads.markdown_of);
        const first = text.slice(0, end).trimEnd();
        // Files that did not upload are not in the draft, so they stay.
        const failed_files = find_file_tokens(text.slice(end))
            .filter(({label}) => uploads.markdown_of(label) === "")
            .map((token) => text.slice(end + token.start, end + token.end));
        const waiting = current_rest();
        const earlier =
            waiting === undefined
                ? undefined
                : {...waiting, content: drafts.get(waiting.draft_id)?.content ?? ""};
        if (earlier !== undefined) {
            drafts.delete([earlier.draft_id]);
        }
        const saved_content = [rest, earlier?.content].filter(Boolean).join("\n\n");
        const draft_id = compose.save_other_draft(saved_content);
        set_text(textarea, [first + ending, ...failed_files].join("\n"));
        set_saved_rest({
            draft_id,
            content: saved_content,
            message_number: compose.message_number(),
            whole,
            first: uploads.read_field(textarea.value),
            text: earlier === undefined ? text : undefined,
            earlier,
        });
    }

    function put_back_in(textarea: HTMLTextAreaElement, saved: SavedRest): void {
        const rest = drafts.get(saved.draft_id)?.content ?? "";
        drafts.delete([saved.draft_id]);
        const is_unchanged = compose.snapshot().content === saved.first && rest === saved.content;
        set_text(
            textarea,
            is_unchanged && saved.text !== undefined
                ? saved.text
                : `${textarea.value}\n\n${uploads.with_chips(rest)}`,
        );
    }

    return {
        count: createMemo(() => count_messages(content(), state.realm.max_message_length)),
        split() {
            const textarea = options.get_textarea();
            if (textarea !== undefined) {
                split_in(textarea);
            }
        },
        has_rest: () => current_rest() !== undefined,
        put_back() {
            const saved = current_rest();
            const textarea = options.get_textarea();
            if (saved !== undefined && textarea !== undefined) {
                put_back_in(textarea, saved);
            }
        },
        take_rest() {
            const saved = current_rest();
            set_saved_rest(undefined);
            return saved === undefined
                ? undefined
                : () => {
                      compose.open_draft(saved.draft_id);
                  };
        },
    };
}
