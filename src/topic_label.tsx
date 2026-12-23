// A topic's name as the app shows it, with a check mark before the name
// of a resolved one.

import type {JSX} from "@solidjs/web";
import {Show} from "solid-js";

import {ResolvedTopicIcon} from "./icons.tsx";
import {RESOLVED_TOPIC_PREFIX, is_resolved} from "./resolved_topic.ts";
import {use_app} from "./state/app_context.ts";
import {get_final_topic_display_name} from "./topics.ts";
import "./topic_label.css";

// The text stays for screen readers, and for who copies the name.
export function ResolvedTopicCheck(): JSX.Element {
    return (
        <span class="topic-label-check">
            <ResolvedTopicIcon class="topic-label-check-icon" />
            <span class="visually-hidden">{RESOLVED_TOPIC_PREFIX}</span>
        </span>
    );
}

export function TopicLabel(props: {topic: string}): JSX.Element {
    const {state} = use_app();
    return (
        <Show
            when={is_resolved(props.topic)}
            fallback={get_final_topic_display_name(props.topic, state.realm)}
        >
            <ResolvedTopicCheck />
            {get_final_topic_display_name(
                props.topic.slice(RESOLVED_TOPIC_PREFIX.length),
                state.realm,
            )}
        </Show>
    );
}
