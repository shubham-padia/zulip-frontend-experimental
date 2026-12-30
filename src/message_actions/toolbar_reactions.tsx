// The first buttons of a message's toolbar: the emoji that the user
// uses the most, to react with one click.

import type {JSX} from "@solidjs/web";
import type {Accessor} from "solid-js";
import {
    For,
    createContext,
    createMemo,
    createSignal,
    onSettled,
    untrack,
    useContext,
} from "solid-js";

import {emoji_reaction_details} from "../emoji/emoji_data.ts";
import {get_frequently_used_emojis} from "../emoji/emoji_frequency.ts";
import {EmojiGlyph} from "../emoji/emoji_glyph.tsx";
import type {EmojiSuggestion} from "../emoji/emoji_matching.ts";
import {get_quick_emojis} from "../emoji/emoji_picker_catalog.ts";
import {display_name} from "../emoji/emoji_picker_labels.ts";
import {use_emoji_data} from "../emoji/use_emoji_data.ts";
import type {AppState} from "../state/types.ts";

import type {MessageActions} from "./message_actions.ts";
import {create_has_reacted} from "./reaction_picker.tsx";

const TOOLBAR_REACTION_COUNT = 3;

type ToolbarEmojis = {
    emojis: Accessor<EmojiSuggestion[]>;
    // Loads them, once a toolbar shows.
    want: () => void;
    // Whether the selected message shows its toolbar, as keys moved the
    // selection.
    selects_with_keys: Accessor<boolean>;
};

export const ToolbarEmojisContext = createContext<ToolbarEmojis | null>(null);

// All toolbars of a feed show the same emoji while it is open, so that
// each button stays where the user learned it is.
export function create_toolbar_emojis(
    state: AppState,
    selects_with_keys: Accessor<boolean>,
): ToolbarEmojis {
    const [is_wanted, set_is_wanted] = createSignal(false);
    const emoji_data = use_emoji_data(state, is_wanted);
    const frequently_used = createMemo(() =>
        is_wanted() ? untrack(() => get_frequently_used_emojis(state)) : [],
    );
    const emojis = createMemo(() => {
        const data = emoji_data();
        return data === undefined
            ? []
            : get_quick_emojis(data, frequently_used(), TOOLBAR_REACTION_COUNT);
    });
    return {
        emojis,
        want() {
            set_is_wanted(true);
        },
        selects_with_keys,
    };
}

export function ToolbarReactions(props: {
    message_id: number;
    message_actions: MessageActions;
}): JSX.Element {
    const toolbar_emojis = useContext(ToolbarEmojisContext);
    onSettled(() => {
        toolbar_emojis?.want();
    });
    const has_reacted = create_has_reacted(() => props.message_id);
    return (
        <For each={toolbar_emojis?.emojis() ?? []}>
            {(suggestion) => (
                <button
                    type="button"
                    class="message-control message-control-emoji"
                    aria-label={display_name(suggestion)}
                    aria-pressed={has_reacted(suggestion.emoji) ? "true" : "false"}
                    data-tooltip={display_name(suggestion)}
                    data-tooltip-placement="top"
                    onClick={() => {
                        props.message_actions.toggle_reaction(
                            props.message_id,
                            emoji_reaction_details(suggestion.emoji),
                        );
                    }}
                >
                    <EmojiGlyph emoji={suggestion.emoji} />
                </button>
            )}
        </For>
    );
}
