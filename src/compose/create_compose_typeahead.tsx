// The compose box's typeahead, attached to its textarea: it suggests
// mentions, channel and topic links, emoji, code block languages and
// slash commands as the user types, as zulip/zulip's
// composebox_typeahead.ts does (Apache-2.0).
//
// The compose box calls on_input after each input, gives on_keydown
// every keydown first (and does not send when it returns true), calls
// on_blur, and renders view() inside a positioned container around
// the textarea; the list opens above it.

import type {JSX} from "@solidjs/web";
import {Match, Show, Switch, createEffect, createSignal, createUniqueId, onCleanup} from "solid-js";

import {vivid_channel_color} from "../channel_color.ts";
import {get_frequently_used_emojis} from "../emoji/emoji_frequency.ts";
import {EmojiGlyph} from "../emoji/emoji_glyph.tsx";
import {use_emoji_data} from "../emoji/use_emoji_data.ts";
import {$t} from "../i18n.ts";
import {ChannelIcon, ClockIcon, CornerDownRightIcon} from "../icons.tsx";
import {use_app} from "../state/app_context.ts";
import {default_code_block_language} from "../state/channel_info.ts";
import {is_subscribed_channel} from "../state/initial_state.ts";
import {make_narrow_url_context} from "../state/narrow_url_context.ts";
import type {Channel, ChannelInfo} from "../state/types.ts";
import {topic_display_name} from "../topics.ts";
import {create_lazy_snapshot} from "../typeahead/lazy_snapshot.ts";
import {build_recency} from "../typeahead/people_ranking.ts";
import {PersonTypeaheadItem} from "../typeahead/person_typeahead_item.tsx";
import {get_caret_coordinates} from "../typeahead/textarea_caret.ts";
import {
    TypeaheadItem,
    TypeaheadList,
    create_typeahead_navigation,
    typeahead_option_id,
} from "../typeahead/typeahead_list.tsx";

import {TimePickerPopover, current_time_to_hour} from "./compose_time_picker.tsx";
import type {
    Completion,
    ComposeSuggestion,
    ComposeTypeaheadContext,
    Insertion,
} from "./compose_typeahead.ts";
import {apply_suggestion, apply_time, get_candidates, typed_time} from "./compose_typeahead.ts";

export type ComposeTypeaheadOptions = {
    get_textarea: () => HTMLTextAreaElement | undefined;
    // Called with the new text after a suggestion is picked.
    set_content: (value: string) => void;
    // Where the message goes. dm_user_ids, an extension of the
    // compose box's interface, marks a direct message: it offers
    // only the wildcards of direct messages, and makes a mention of
    // the only recipient silent, as in the web app.
    get_context: () => {channel_id?: number; topic?: string; dm_user_ids?: number[]};
};

export type ComposeTypeahead = {
    on_input: () => void;
    // After the code button added a code block: offers languages at
    // the opening fence, before any is typed.
    offer_code_languages: () => void;
    // True when the typeahead used the key, so that it must not also
    // send the message or move the focus.
    on_keydown: (event: KeyboardEvent) => boolean;
    on_blur: () => void;
    view: () => JSX.Element;
};

// Keys that move the cursor without input; the suggestions follow
// the cursor, as the web app looks up on every keyup.
const cursor_keys = new Set(["ArrowLeft", "ArrowRight", "Home", "End", "PageUp", "PageDown"]);

function ChannelTypeaheadItem(props: {
    channel: ChannelInfo | Channel;
    // Among topics, its name is enough.
    hide_description?: boolean;
}): JSX.Element {
    return (
        <TypeaheadItem
            image={
                <span
                    class="typeahead-item-channel-icon"
                    style={{
                        "--typeahead-icon-color": vivid_channel_color(
                            is_subscribed_channel(props.channel) ? props.channel.color : undefined,
                        ),
                    }}
                >
                    <ChannelIcon channel={props.channel} class="typeahead-item-icon" />
                </span>
            }
            primary={props.channel.name}
            secondary_html={
                props.hide_description === true ? undefined : props.channel.rendered_description
            }
        />
    );
}

// Replaces the field's text as typing would, so that the browser's
// undo can take the insertion back, as the web app does with
// text-field-edit. Only the part that changed is replaced.
function replace_text(field: HTMLTextAreaElement, text: string): void {
    const old_text = field.value;
    let from = 0;
    while (from < old_text.length && from < text.length && old_text[from] === text[from]) {
        from += 1;
    }
    let to_old = old_text.length;
    let to_new = text.length;
    while (to_old > from && to_new > from && old_text[to_old - 1] === text[to_new - 1]) {
        to_old -= 1;
        to_new -= 1;
    }
    field.focus();
    field.setSelectionRange(from, to_old);
    const replacement = text.slice(from, to_new);
    // execCommand is deprecated, but it is still the only way to
    // edit a field with undo; setRangeText is the fallback.
    // eslint-disable-next-line @typescript-eslint/no-deprecated
    if (!document.execCommand("insertText", false, replacement)) {
        field.setRangeText(replacement, from, to_old, "end");
    }
}

// The gap between the cursor's line and the list, and the least
// space the list keeps from the window's edges.
const CARET_GAP = 2;
const WINDOW_EDGE = 8;

// Places the list at the cursor, as the web app's typeahead does:
// above the cursor's line, from the cursor's left, or under the line
// when there is more room there. It stays inside the window.
export function place_at_caret(menu: HTMLElement, textarea: HTMLTextAreaElement): void {
    const container = menu.offsetParent;
    if (container === null) {
        return;
    }
    const field = textarea.getBoundingClientRect();
    const frame = container.getBoundingClientRect();
    const caret = get_caret_coordinates(textarea, textarea.selectionStart);
    const line_top = field.top + caret.top - textarea.scrollTop;
    const line_bottom = line_top + caret.height;
    const height = menu.offsetHeight;
    const room_above = line_top - CARET_GAP - WINDOW_EDGE;
    const room_below = window.innerHeight - line_bottom - CARET_GAP - WINDOW_EDGE;
    const above = height <= room_above || room_above >= room_below;
    const top = above
        ? Math.max(WINDOW_EDGE, line_top - CARET_GAP - height)
        : line_bottom + CARET_GAP;
    const max_left = window.innerWidth - WINDOW_EDGE - menu.offsetWidth;
    const left = Math.max(
        WINDOW_EDGE,
        Math.min(field.left + caret.left - textarea.scrollLeft, max_left),
    );
    menu.style.setProperty("top", `${top - frame.top}px`);
    menu.style.setProperty("bottom", "auto");
    menu.style.setProperty("left", `${left - frame.left}px`);
    menu.style.setProperty("transform-origin", above ? "bottom left" : "top left");
}

export function create_compose_typeahead(options: ComposeTypeaheadOptions): ComposeTypeahead {
    const {state, actions} = use_app();
    const emoji_data = use_emoji_data(state);
    // Worked out when a mention or emoji is first completed, and
    // kept while the list is open.
    const frequently_used_emojis = create_lazy_snapshot(() => get_frequently_used_emojis(state));
    const recency = create_lazy_snapshot(() => build_recency(state));
    const url_context = make_narrow_url_context(state);
    const list_id = createUniqueId();

    const [completion, set_completion] = createSignal<Completion | undefined>(undefined);
    const items = (): ComposeSuggestion[] => completion()?.items ?? [];
    const shown = (): boolean => items().length > 0;
    const navigation = create_typeahead_navigation(items);

    function make_context(code_block_added = false): ComposeTypeaheadContext {
        const target = options.get_context();
        return {
            state,
            emoji_data: emoji_data(),
            get frequently_used_emojis() {
                return frequently_used_emojis.get();
            },
            get recency() {
                return recency.get();
            },
            url_context,
            channel_id: target.channel_id,
            topic: target.topic,
            dm_user_ids: target.dm_user_ids,
            shown: shown() || code_block_added,
        };
    }

    function load_subscribers(channel_id: number): void {
        void (async () => {
            try {
                await actions.load_channel_subscribers(channel_id);
            } catch {
                // Without them, people rank by recency alone.
            }
        })();
    }

    function split_at_cursor(textarea: HTMLTextAreaElement): [string, string] {
        const cursor = textarea.selectionStart;
        return [textarea.value.slice(0, cursor), textarea.value.slice(cursor)];
    }

    // Set while a suggestion is inserted, whose input event is not
    // the user's typing.
    let selecting = false;

    function insert(textarea: HTMLTextAreaElement, insertion: Insertion): void {
        selecting = true;
        replace_text(textarea, insertion.text);
        selecting = false;
        textarea.setSelectionRange(insertion.selection_start, insertion.selection_end);
        options.set_content(insertion.text);
    }

    // The time picker, while it is open for a "<time" in the textarea.
    const [time_picker, set_time_picker] = createSignal<
        {textarea: HTMLTextAreaElement; initial: Date | undefined} | undefined
    >(undefined);

    function show(result: Completion | undefined): void {
        if (result === undefined) {
            frequently_used_emojis.clear();
            recency.clear();
        }
        set_completion(result);
    }

    function hide(): void {
        show(undefined);
    }

    function lookup(code_block_added = false): void {
        const textarea = options.get_textarea();
        if (textarea === undefined) {
            hide();
            return;
        }
        const [before, after] = split_at_cursor(textarea);
        const context = make_context(code_block_added);
        const result = get_candidates(before, after, context);
        if (result?.completing === "topic_list") {
            const channel_id = result.items.find((item) => item.type === "topic_list")?.channel
                .stream_id;
            if (channel_id !== undefined) {
                actions.load_channel_topics(channel_id);
            }
        }
        const channel_id = options.get_context().channel_id;
        if (
            (result?.completing === "mention" || result?.completing === "silent_mention") &&
            channel_id !== undefined
        ) {
            // The channel's subscribers rank first, and decide which
            // wildcards it offers; they arrive for a later keystroke,
            // as in the web app.
            load_subscribers(channel_id);
        }
        if (result?.completing === "topic_jump") {
            // Typing ">" after a channel link starts a topic link at
            // once.
            select(result, result.items[0]!, {});
            return;
        }
        show(result);
    }

    function select(
        current: Completion,
        item: ComposeSuggestion,
        select_options: {escape?: boolean; key?: string},
    ): void {
        const textarea = options.get_textarea();
        if (textarea === undefined) {
            return;
        }
        const [before, after] = split_at_cursor(textarea);
        if (item.type === "time_jump") {
            hide();
            set_time_picker({textarea, initial: typed_time(before)});
            return;
        }
        const insertion = apply_suggestion(
            before,
            after,
            current,
            item,
            make_context(),
            select_options,
        );
        insert(textarea, insertion);
        if (
            (current.completing === "stream" || current.completing === "topic_jump") &&
            select_options.escape !== true
        ) {
            // After a channel, the typeahead goes on with its topics.
            lookup();
        } else {
            hide();
        }
    }

    function insert_time(syntax: string): void {
        const textarea = options.get_textarea();
        if (textarea !== undefined) {
            insert(textarea, apply_time(...split_at_cursor(textarea), syntax));
        }
    }

    function select_active(select_options: {escape?: boolean; key?: string} = {}): void {
        const current = completion();
        const item = items()[navigation.active_index()];
        if (current !== undefined && item !== undefined) {
            select(current, item, select_options);
        }
    }

    // The list follows the cursor while it is open.
    createEffect(
        () => (shown() ? completion() : undefined),
        (current) => {
            const textarea = options.get_textarea();
            const menu = document.querySelector(`#${CSS.escape(list_id)}`)?.parentElement;
            if (current !== undefined && textarea !== undefined && menu instanceof HTMLElement) {
                place_at_caret(menu, textarea);
            }
        },
    );

    // The textarea controls the list. It keeps its textbox role, as a
    // multi-line field, and names the active suggestion.
    createEffect(
        () => ({
            textarea: options.get_textarea(),
            active: shown() ? typeahead_option_id(list_id, navigation.active_index()) : undefined,
        }),
        ({textarea, active}) => {
            if (textarea === undefined) {
                return;
            }
            textarea.setAttribute("aria-autocomplete", "list");
            textarea.setAttribute("aria-controls", list_id);
            textarea.removeAttribute("aria-activedescendant");
            if (active !== undefined) {
                textarea.setAttribute("aria-activedescendant", active);
            }
        },
    );

    // A click that moves the cursor updates the suggestions, or
    // closes them, as in the web app, so that a pick never replaces
    // text away from the cursor. The document hears it, since the
    // textarea may come and go.
    const on_click = (event: MouseEvent): void => {
        const textarea = options.get_textarea();
        if (textarea !== undefined && event.target === textarea) {
            lookup();
        }
    };
    document.addEventListener("click", on_click);
    onCleanup(() => {
        document.removeEventListener("click", on_click);
    });

    function on_keydown(event: KeyboardEvent): boolean {
        if (cursor_keys.has(event.key)) {
            setTimeout(lookup, 0);
            return false;
        }
        const current = completion();
        if (current === undefined || !shown()) {
            return false;
        }
        if (current.completing === "stream" && event.key === ">") {
            event.preventDefault();
            select_active({key: ">"});
            return true;
        }
        // As in the web app, Enter and Tab pick a suggestion whatever
        // modifier is held, so that Shift+Enter or Ctrl+Enter never
        // sends or breaks the line with half a mention.
        if ((event.key === "Enter" || event.key === "Tab") && !event.isComposing) {
            navigation.set_mouse_moved(false);
            event.preventDefault();
            select_active({key: event.key});
            return true;
        }
        switch (navigation.handle_key(event)) {
            case "moved":
                event.preventDefault();
                return true;
            case "select":
                event.preventDefault();
                select_active({key: event.key});
                return true;
            case "close":
                event.preventDefault();
                if (current.completing === "topic_list") {
                    select_active({escape: true});
                }
                hide();
                return true;
            case undefined:
                return false;
        }
        return false;
    }

    function option_label(item: ComposeSuggestion): string | undefined {
        if (item.type === "topic_list") {
            if (item.is_channel_link) {
                return $t({defaultMessage: "(link to channel)"});
            }
            if (item.is_new_topic) {
                return $t({defaultMessage: "New"});
            }
        } else if (item.type === "syntax") {
            if (
                item.language !== "" &&
                item.language ===
                    default_code_block_language(state, options.get_context().channel_id)
            ) {
                return $t({defaultMessage: "(default)"});
            }
            if (item.language === "text") {
                return $t({defaultMessage: "(no highlighting)"});
            }
        }
        return undefined;
    }

    function render_item(item: ComposeSuggestion): JSX.Element {
        return (
            <Switch>
                <Match when={item.type === "emoji" ? item.emoji : undefined}>
                    {(emoji) => (
                        <TypeaheadItem
                            image={
                                <EmojiGlyph emoji={emoji().emoji} class="typeahead-item-emoji" />
                            }
                            primary={emoji().emoji_name.replaceAll("_", " ")}
                        />
                    )}
                </Match>
                <Match when={item.type === "mention" ? item.item : undefined}>
                    {(person) => (
                        <PersonTypeaheadItem
                            item={person()}
                            is_dm={options.get_context().dm_user_ids !== undefined}
                        />
                    )}
                </Match>
                <Match when={item.type === "slash" ? item.command : undefined}>
                    {(command) => (
                        <TypeaheadItem primary={`/${command().name}`} secondary={command().info} />
                    )}
                </Match>
                <Match when={item.type === "stream" ? item.channel : undefined}>
                    {(channel) => <ChannelTypeaheadItem channel={channel()} />}
                </Match>
                <Match when={item.type === "syntax" ? item.language : undefined}>
                    {(language) => <TypeaheadItem primary={language()} />}
                </Match>
                <Match when={item.type === "time_jump"}>
                    <TypeaheadItem
                        image={<ClockIcon class="typeahead-item-icon" />}
                        primary={$t({defaultMessage: "Mention a time-zone-aware time"})}
                    />
                </Match>
                <Match when={item.type === "topic_list" ? item : undefined}>
                    {(topic) => (
                        <Show
                            when={!topic().is_channel_link}
                            fallback={
                                <ChannelTypeaheadItem channel={topic().channel} hide_description />
                            }
                        >
                            <TypeaheadItem
                                image={<CornerDownRightIcon class="typeahead-item-icon" />}
                                primary={topic_display_name(topic().topic, state.realm)}
                                primary_class={topic().topic === "" ? "typeahead-empty-topic" : ""}
                            />
                        </Show>
                    )}
                </Match>
            </Switch>
        );
    }

    return {
        on_input() {
            if (!selecting) {
                lookup();
            }
        },
        offer_code_languages() {
            lookup(true);
        },
        on_keydown,
        on_blur: hide,
        view: () => (
            <>
                <Show when={time_picker()}>
                    {(picker) => (
                        <TimePickerPopover
                            anchor={picker().textarea}
                            initial={picker().initial ?? current_time_to_hour(new Date())}
                            twenty_four_hour_time={state.user_settings.twenty_four_hour_time}
                            on_close={() => {
                                set_time_picker(undefined);
                            }}
                            on_pick={insert_time}
                        />
                    )}
                </Show>
                <TypeaheadList
                    id={list_id}
                    label={$t({defaultMessage: "Suggestions"})}
                    items={items()}
                    navigation={navigation}
                    on_select={(item) => {
                        const current = completion();
                        if (current !== undefined) {
                            select(current, item, {});
                        }
                    }}
                    render_item={render_item}
                    option_label={option_label}
                    footer={
                        completion()?.completing === "silent_mention"
                            ? $t({
                                  defaultMessage:
                                      "This silent mention won't trigger notifications.",
                              })
                            : undefined
                    }
                    class="compose-typeahead"
                />
            </>
        ),
    };
}
