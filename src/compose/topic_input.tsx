// The compose box's topic field, with the channel's topics as
// suggestions, as the web app's topic typeahead in
// composebox_typeahead.ts. A topic picked from the list, as Enter
// without the list, moves on with on_enter. As in the web app, it
// also offers people, to switch to a direct message with one.

import "./topic_input.css";

import type {JSX} from "@solidjs/web";
import {Show, createEffect, createMemo, createSignal, createUniqueId, untrack} from "solid-js";

import {IconButton} from "../controls/icon_button.tsx";
import {$t} from "../i18n.ts";
import {CornerDownRightIcon, SquarePlusIcon} from "../icons.tsx";
import {use_app} from "../state/app_context.ts";
import {get_channel_info} from "../state/channel_info.ts";
import {
    can_create_new_topics_in_channel,
    can_use_empty_topic,
    is_empty_topic_only_channel,
} from "../state/topics_policy.ts";
import type {ChannelInfo} from "../state/types.ts";
import {get_final_topic_display_name} from "../topics.ts";
import {MatchedText} from "../typeahead/matched_text.tsx";
import {create_recency_snapshot} from "../typeahead/people_ranking.ts";
import {PersonTypeaheadItem} from "../typeahead/person_typeahead_item.tsx";
import {
    TypeaheadItem,
    TypeaheadList,
    create_typeahead_navigation,
    typeahead_option_id,
} from "../typeahead/typeahead_list.tsx";

import type {TopicOption} from "./topic_suggestions.ts";
import {
    get_person_suggestion_for_topic_typeahead,
    get_topic_suggestions,
    wants_people,
} from "./topic_suggestions.ts";

export function TopicInput(props: {
    channel_id: number | undefined;
    value: string;
    on_input: (value: string) => void;
    on_enter: () => void;
    // Runs instead of on_enter when the user picks a suggested topic.
    on_pick?: () => void;
    // The topics to suggest, instead of the channel's in the state,
    // newest first.
    topics?: readonly string[] | undefined;
    disabled?: boolean;
    placeholder?: string;
    // Where the suggestions show; above the field by default.
    placement?: "above" | "below";
    // The field's label, "Topic" by default.
    label?: string;
    // The people of the current view, offered first.
    participant_ids?: readonly number[];
    // Offers people, to switch to a direct message with the one
    // picked.
    on_select_person?: (user_id: number) => void;
    // The id of the field's error, if it has one.
    error_id?: string | undefined;
    // The id of what follows from the topic, for one that is fine.
    note_id?: string | undefined;
    shaking?: boolean;
    on_shake_end?: () => void;
    // For the compose box to focus the field.
    ref?: (element: HTMLInputElement) => void;
    // Adds the compose box's "New topic" button, which empties the
    // field, as Zulip's recipient_box_clear_topic_button.
    new_topic_button?: boolean;
    // Names the topic that an empty field stands for, where the user
    // may leave it empty, as the compose box does.
    names_empty_topic?: boolean;
    on_focus_change?: (focused: boolean) => void;
}): JSX.Element {
    const {state, actions} = use_app();
    const list_id = createUniqueId();
    let input: HTMLInputElement | undefined;
    const can_create_topic = (): boolean => {
        const current = channel();
        return current === undefined || can_create_new_topics_in_channel(state, current);
    };
    const new_topic_label = (): string =>
        can_create_topic()
            ? $t({defaultMessage: "New topic"})
            : $t({defaultMessage: "Clear topic"});
    // The list shows only while the user types in the field, as a
    // typeahead looks up on keyup.
    const [open, set_open_signal] = createSignal(false);
    // How recently people wrote, for the people it offers, worked
    // out when first needed and kept while the list is open.
    const recency = create_recency_snapshot(state);
    function set_open(value: boolean): void {
        if (!value) {
            recency.clear();
        }
        set_open_signal(value);
    }

    const channel = (): ChannelInfo | undefined =>
        props.channel_id === undefined ? undefined : get_channel_info(state, props.channel_id);
    const empty_topic_only = (): boolean => is_empty_topic_only_channel(channel(), state.realm);
    const [focused, set_focused] = createSignal(false);
    // As Zulip's handle_topic_length_limit: what does not fit is cut
    // off, and the field shakes to say so.
    const [too_long, set_too_long] = createSignal(false);
    function cut_to_limit(field: HTMLInputElement): void {
        const limit = state.realm.max_topic_length;
        if (field.value.length > limit) {
            field.value = field.value.slice(0, limit);
            set_too_long(true);
        }
    }
    // As Zulip's update_topic_displayed_text.
    const shows_empty_topic = (): boolean =>
        empty_topic_only() ||
        (props.names_empty_topic === true && !focused() && can_use_empty_topic(state, channel()));
    const placeholder = (): string => {
        const empty_topic_name = get_final_topic_display_name("", state.realm);
        if (shows_empty_topic()) {
            return empty_topic_name;
        }
        if (props.names_empty_topic === true && can_use_empty_topic(state, channel())) {
            return $t(
                {defaultMessage: "Enter a topic (skip for {empty_topic_name})"},
                {empty_topic_name},
            );
        }
        return props.placeholder ?? $t({defaultMessage: "Topic"});
    };
    const get_topics = (): string[] => {
        if (props.channel_id === undefined || empty_topic_only()) {
            return [];
        }
        if (props.topics !== undefined) {
            return [...props.topics];
        }
        return (state.topics[props.channel_id] ?? []).map((summary) => summary.topic);
    };
    function get_options(): TopicOption[] {
        const people =
            props.on_select_person !== undefined && wants_people(props.value)
                ? get_person_suggestion_for_topic_typeahead(props.value, state, {
                      participant_ids: props.participant_ids ?? [],
                      recency: recency.get(),
                      stream_id: props.channel_id,
                      topic: props.value,
                  })
                : [];
        return get_topic_suggestions(
            props.value,
            get_topics(),
            state.realm,
            can_create_topic(),
            people,
        );
    }
    // They stay as they are when messages arrive, as in the web app, so
    // that Enter or a click picks what the user sees. The channel's
    // topics are new once they are fetched.
    const looked_up = (): unknown[] => [
        props.value,
        props.channel_id,
        props.topics,
        props.channel_id !== undefined && state.fetched_topics[props.channel_id],
    ];
    const options = createMemo((): TopicOption[] => {
        looked_up();
        return open() ? untrack(get_options) : [];
    });
    const navigation = create_typeahead_navigation(options);
    const shown = (): boolean => options().length > 0;

    // The web app fetches a channel's topic history when its topics
    // are first suggested.
    createEffect(
        () => (open() ? props.channel_id : undefined),
        (channel_id) => {
            if (channel_id !== undefined) {
                actions.load_channel_topics(channel_id);
            }
        },
    );

    function choose(option: TopicOption): void {
        set_open(false);
        if (option.type === "user") {
            props.on_select_person?.(option.user.user_id);
            return;
        }
        props.on_input(option.topic);
        (props.on_pick ?? props.on_enter)();
    }

    // As the web app's topic_typeahead_hint template.
    function footer(): string {
        const topic_count = options().filter((option) => option.type === "topic").length;
        if (!can_create_topic()) {
            if (topic_count === 0) {
                return $t({defaultMessage: "Switch to DM."});
            }
            return topic_count < options().length
                ? $t({defaultMessage: "Continue a conversation or switch to DM."})
                : $t({defaultMessage: "Continue a conversation."});
        }
        if (topic_count === 0) {
            return $t({defaultMessage: "Start a new topic or switch to DM."});
        }
        if (topic_count < options().length) {
            return $t({defaultMessage: "Start or continue a topic, or switch to DM."});
        }
        return $t({defaultMessage: "Start a new topic or continue a conversation."});
    }

    function on_keydown(event: KeyboardEvent): void {
        if (shown()) {
            const action = navigation.handle_key(event);
            if (action === "moved") {
                event.preventDefault();
                return;
            }
            if (action === "close") {
                event.preventDefault();
                set_open(false);
                return;
            }
            if (action === "select") {
                event.preventDefault();
                choose(options()[navigation.active_index()]!);
                return;
            }
        }
        if (event.key === "Enter" && !event.isComposing) {
            event.preventDefault();
            props.on_enter();
        }
    }

    return (
        <div class="topic-input-field">
            <TypeaheadList
                id={list_id}
                label={$t({defaultMessage: "Topics"})}
                items={options()}
                query={props.value}
                placement={props.placement ?? "above"}
                navigation={navigation}
                on_select={choose}
                render_item={(option) =>
                    option.type === "user" ? (
                        <PersonTypeaheadItem item={option} is_dm={true} />
                    ) : (
                        <TypeaheadItem
                            image={<CornerDownRightIcon class="typeahead-item-icon" />}
                            primary={
                                <MatchedText
                                    text={get_final_topic_display_name(option.topic, state.realm)}
                                />
                            }
                            primary_class={option.topic === "" ? "typeahead-empty-topic" : ""}
                        />
                    )
                }
                option_label={(option) => {
                    if (option.type === "user") {
                        return $t({defaultMessage: "DM"});
                    }
                    return option.is_new ? $t({defaultMessage: "New"}) : undefined;
                }}
                footer={footer()}
            />
            <input
                ref={(element) => {
                    input = element;
                    props.ref?.(element);
                }}
                class={[
                    "topic-input",
                    {
                        "topic-input-invalid": props.error_id !== undefined,
                        "topic-input-empty-topic": shows_empty_topic(),
                        "compose-shake": props.shaking === true || too_long(),
                    },
                ]}
                type="text"
                value={empty_topic_only() ? "" : props.value}
                disabled={empty_topic_only() || props.disabled === true}
                placeholder={placeholder()}
                aria-label={props.label ?? $t({defaultMessage: "Topic"})}
                aria-invalid={props.error_id === undefined ? undefined : "true"}
                aria-describedby={props.error_id ?? props.note_id}
                onAnimationEnd={() => {
                    set_too_long(false);
                    props.on_shake_end?.();
                }}
                autocomplete="off"
                role="combobox"
                aria-autocomplete="list"
                aria-expanded={shown() ? "true" : "false"}
                aria-controls={list_id}
                aria-activedescendant={
                    shown() ? typeahead_option_id(list_id, navigation.active_index()) : undefined
                }
                onInput={(event) => {
                    set_open(true);
                    cut_to_limit(event.currentTarget);
                    props.on_input(event.currentTarget.value);
                }}
                onKeyDown={on_keydown}
                onFocus={() => {
                    set_focused(true);
                    // Where the user may not start a topic, the list
                    // offers the existing ones at once.
                    if (!can_create_topic()) {
                        set_open(true);
                    }
                    props.on_focus_change?.(true);
                }}
                onBlur={() => {
                    set_focused(false);
                    props.on_focus_change?.(false);
                    set_open(false);
                }}
            />
            <Show
                when={
                    props.new_topic_button === true &&
                    props.value !== "" &&
                    !empty_topic_only() &&
                    props.disabled !== true
                }
            >
                <IconButton
                    class="topic-input-new-button"
                    label={new_topic_label()}
                    icon={SquarePlusIcon}
                    size="small"
                    // As in Zulip, Tab goes from the topic to the message.
                    tabindex="-1"
                    onMouseDown={(event) => {
                        event.preventDefault();
                    }}
                    onClick={() => {
                        props.on_input("");
                        input?.focus();
                    }}
                />
            </Show>
        </div>
    );
}
