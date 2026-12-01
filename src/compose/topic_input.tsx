// The compose box's topic field, with the channel's topics as
// suggestions, as the web app's topic typeahead in
// composebox_typeahead.ts. A topic picked from the list, as Enter
// without the list, moves on with on_enter. The web app also offers
// people to switch to a direct message from this field; this one
// offers topics only.

import "./topic_input.css";

import type {JSX} from "@solidjs/web";
import {createEffect, createMemo, createSignal, createUniqueId} from "solid-js";

import {$t} from "../i18n.ts";
import {CornerDownRightIcon} from "../icons.tsx";
import {use_app} from "../state/app_context.ts";
import type {Channel} from "../state/types.ts";
import {get_final_topic_display_name} from "../typeahead/typeahead_helper.ts";
import {
    TypeaheadItem,
    TypeaheadList,
    create_typeahead_navigation,
    typeahead_option_id,
} from "../typeahead/typeahead_list.tsx";

import {is_empty_topic_only_channel} from "./compose_validate.ts";
import type {TopicOption} from "./topic_suggestions.ts";
import {get_topic_suggestions} from "./topic_suggestions.ts";

export function TopicInput(props: {
    channel_id: number | undefined;
    value: string;
    on_input: (value: string) => void;
    on_enter: () => void;
    invalid?: boolean;
    // For the compose box to focus the field.
    ref?: (element: HTMLInputElement) => void;
}): JSX.Element {
    const {state, actions} = use_app();
    const list_id = createUniqueId();
    // The list shows only while the user types in the field, as a
    // typeahead looks up on keyup.
    const [open, set_open] = createSignal(false);

    const channel = (): Channel | undefined =>
        props.channel_id === undefined ? undefined : state.channels[props.channel_id];
    const empty_topic_only = (): boolean => is_empty_topic_only_channel(channel(), state.realm);
    const topics = (): string[] => {
        if (props.channel_id === undefined || empty_topic_only()) {
            return [];
        }
        return (state.topics[props.channel_id] ?? []).map((summary) => summary.topic);
    };
    const options = createMemo((): TopicOption[] =>
        open() ? get_topic_suggestions(props.value, topics(), state.realm) : [],
    );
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
        props.on_input(option.topic);
        props.on_enter();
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
                navigation={navigation}
                on_select={choose}
                render_item={(option) => (
                    <TypeaheadItem
                        image={<CornerDownRightIcon class="typeahead-item-icon" />}
                        primary={get_final_topic_display_name(option.topic, state.realm)}
                        primary_class={option.topic === "" ? "typeahead-empty-topic" : ""}
                    />
                )}
                option_label={(option) => (option.is_new ? $t({defaultMessage: "New"}) : undefined)}
                footer={$t({defaultMessage: "Start a new topic or continue a conversation."})}
            />
            <input
                ref={(element) => {
                    props.ref?.(element);
                }}
                class={[
                    "topic-input",
                    {
                        "topic-input-invalid": props.invalid === true,
                        "topic-input-empty-topic": empty_topic_only(),
                    },
                ]}
                type="text"
                value={empty_topic_only() ? "" : props.value}
                disabled={empty_topic_only()}
                placeholder={
                    empty_topic_only()
                        ? state.realm.realm_empty_topic_display_name
                        : $t({defaultMessage: "Topic"})
                }
                aria-label={$t({defaultMessage: "Topic"})}
                aria-invalid={props.invalid === true ? "true" : undefined}
                maxlength={state.realm.max_topic_length}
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
                    props.on_input(event.currentTarget.value);
                }}
                onKeyDown={on_keydown}
                onBlur={() => {
                    set_open(false);
                }}
            />
        </div>
    );
}
