// The topics being renamed in place in a feed. The feed draws only
// what is near the screen, so a recipient header can go away and come
// back, or show again on another part of its conversation, while its
// topic is being renamed. The feed keeps what the user typed.
//
// A new name shows before the server accepts it, and a topic's own
// view follows it, with a new feed. So a name that the server refuses
// is kept for all feeds, to correct it or try again.

import type {Accessor} from "solid-js";
import {createSignal} from "solid-js";

import type {MoveTimeLimit} from "../api/messages.ts";
import type {AppState, ChannelMessage} from "../state/types.ts";

// A question to answer before the rename goes on.
export type TopicEditQuestion =
    {kind: "merge"; topic: string} | {kind: "partial"; limit: MoveTimeLimit};

export type TopicEdit = {
    // The first message of the conversation, and its topic, as they
    // were when the edit started.
    message_id: number;
    from: {stream_id: number; topic: string};
    topic: Accessor<string>;
    set_topic: (topic: string) => void;
    saving: Accessor<boolean>;
    set_saving: (saving: boolean) => void;
    question: Accessor<TopicEditQuestion | undefined>;
    set_question: (question: TopicEditQuestion | undefined) => void;
    // Tells of a field that now shows the edit, and focuses it if the
    // edit is new or the user was typing in another of its fields.
    // Returns what to call when the field goes away.
    add_input: (input: HTMLInputElement) => () => void;
    // The field added last, which asks the question.
    main_input: Accessor<HTMLInputElement | undefined>;
};

export type TopicEdits = {
    // The edit that the header of this message shows.
    find: (header_message_id: number) => TopicEdit | undefined;
    start: (message: ChannelMessage) => void;
    stop: (edit: TopicEdit) => void;
    // Shows an edit again if it stopped before the server refused it.
    keep_refused: (edit: TopicEdit) => void;
};

function focus_like(input: HTMLInputElement, previous: HTMLInputElement): void {
    input.focus({preventScroll: true});
    input.setSelectionRange(previous.selectionStart, previous.selectionEnd);
}

function create_topic_edit(message: ChannelMessage): TopicEdit {
    const [topic, set_topic] = createSignal(message.topic);
    const [saving, set_saving] = createSignal(false);
    const [question, set_question] = createSignal<TopicEditQuestion | undefined>(undefined);
    const [inputs, set_inputs] = createSignal<readonly HTMLInputElement[]>([]);
    let shown = false;
    // The field that had the focus when it went away, with no other
    // to pass it to.
    let focused_when_removed: HTMLInputElement | undefined;
    let current: readonly HTMLInputElement[] = [];

    return {
        message_id: message.id,
        from: {stream_id: message.stream_id, topic: message.topic},
        topic,
        set_topic,
        saving,
        set_saving,
        question,
        set_question,
        add_input(input) {
            const focused = current.find((other) => other === document.activeElement);
            if (!shown) {
                input.focus();
                input.select();
            } else if (focused !== undefined) {
                focus_like(input, focused);
            } else if (
                focused_when_removed !== undefined &&
                (document.activeElement === null || document.activeElement === document.body)
            ) {
                focus_like(input, focused_when_removed);
            }
            shown = true;
            focused_when_removed = undefined;
            current = [...current, input];
            set_inputs(current);
            return () => {
                const had_focus = document.activeElement === input;
                current = current.filter((other) => other !== input);
                set_inputs(current);
                const next = current.at(-1);
                if (had_focus && next !== undefined) {
                    focus_like(next, input);
                } else if (had_focus) {
                    focused_when_removed = input;
                }
            };
        },
        main_input: () => inputs().at(-1),
    };
}

type RefusedEdits = {
    edits: Accessor<readonly TopicEdit[]>;
    change: (change: (all: readonly TopicEdit[]) => readonly TopicEdit[]) => void;
};

const refused_edits_by_state = new WeakMap<AppState, RefusedEdits>();

function refused_edits(state: AppState): RefusedEdits {
    let refused = refused_edits_by_state.get(state);
    if (refused === undefined) {
        const [edits, change] = createSignal<readonly TopicEdit[]>([]);
        refused = {edits, change};
        refused_edits_by_state.set(state, refused);
    }
    return refused;
}

// header_of returns the message whose header stands for a message's
// conversation now, which changes as older messages load.
export function create_topic_edits(
    state: AppState,
    header_of: (message_id: number) => number | undefined,
): TopicEdits {
    const [edits, set_edits] = createSignal<readonly TopicEdit[]>([]);
    const refused = refused_edits(state);
    return {
        find: (header_message_id) =>
            [...edits(), ...refused.edits()].find(
                (edit) => header_of(edit.message_id) === header_message_id,
            ),
        start(message) {
            const edit = create_topic_edit(message);
            set_edits((all) => [...all, edit]);
        },
        stop(edit) {
            const without = (all: readonly TopicEdit[]): readonly TopicEdit[] =>
                all.filter((other) => other !== edit);
            set_edits(without);
            refused.change(without);
        },
        keep_refused(edit) {
            if (!edits().includes(edit) && !refused.edits().includes(edit)) {
                refused.change((all) => [...all, edit]);
            }
        },
    };
}
