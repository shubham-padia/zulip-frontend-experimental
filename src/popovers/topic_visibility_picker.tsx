// The row of a topic's menu that picks its visibility policy, and the
// names and icons of the policies, for every menu that offers them.

import "../controls/sign_choices.css";

import type {JSX} from "@solidjs/web";
import {For, Match, Switch} from "solid-js";

import {report_failure} from "../hotkeys/report_failure.ts";
import {$t} from "../i18n.ts";
import {BellLineIcon, BellOffLineIcon, BellRingLineIcon, FollowLineIcon} from "../icons.tsx";
import {use_app} from "../state/app_context.ts";
import type {VisibilityPolicy} from "../state/types.ts";

export function visibility_choice_label(policy: VisibilityPolicy | undefined): string {
    switch (policy) {
        case "muted":
            return $t({defaultMessage: "Mute"});
        case "unmuted":
            return $t({defaultMessage: "Unmute"});
        case "followed":
            return $t({defaultMessage: "Follow"});
    }
    return $t({defaultMessage: "Default"});
}

// How the topic is now, below the icon of the choice.
function visibility_state(policy: VisibilityPolicy | undefined): string {
    switch (policy) {
        case "muted":
            return $t({defaultMessage: "Muted"});
        case "unmuted":
            return $t({defaultMessage: "Unmuted"});
        case "followed":
            return $t({defaultMessage: "Followed"});
    }
    return $t({defaultMessage: "Default"});
}

export function VisibilityPolicyIcon(props: {
    policy: VisibilityPolicy | undefined;
    class: string;
}): JSX.Element {
    return (
        <Switch fallback={<BellLineIcon class={props.class} />}>
            <Match when={props.policy === "followed"}>
                <FollowLineIcon class={props.class} />
            </Match>
            <Match when={props.policy === "unmuted"}>
                <BellRingLineIcon class={props.class} />
            </Match>
            <Match when={props.policy === "muted"}>
                <BellOffLineIcon class={props.class} />
            </Match>
        </Switch>
    );
}

export function TopicVisibilityPicker(props: {
    channel_id: number;
    topic: string;
    options: readonly (VisibilityPolicy | undefined)[];
    current: VisibilityPolicy | undefined;
}): JSX.Element {
    const {state, actions} = use_app();
    return (
        <div
            class="sign-choices topic-visibility-picker"
            role="group"
            aria-label={$t({defaultMessage: "Topic visibility"})}
        >
            <For each={props.options}>
                {(option) => (
                    <button
                        type="button"
                        class="popover-menu-choice sign-choice topic-visibility-option"
                        role="menuitemradio"
                        aria-checked={option === props.current ? "true" : "false"}
                        aria-label={visibility_choice_label(option)}
                        data-tooltip={visibility_choice_label(option)}
                        onClick={() => {
                            void report_failure(
                                state,
                                actions.set_topic_visibility_policy(
                                    props.channel_id,
                                    props.topic,
                                    option,
                                ),
                            );
                        }}
                    >
                        <VisibilityPolicyIcon policy={option} class="sign-choice-icon" />
                        <span class="sign-choice-word">
                            {option === props.current
                                ? visibility_state(option)
                                : visibility_choice_label(option)}
                        </span>
                    </button>
                )}
            </For>
        </div>
    );
}
