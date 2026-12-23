// The buttons of the banners above the compose box.

import type {JSX} from "@solidjs/web";
import {Match, Switch} from "solid-js";

import {Button} from "../controls/button.tsx";
import {report_failure} from "../hotkeys/report_failure.ts";
import {$t} from "../i18n.ts";
import type {Narrow} from "../narrow_url.ts";
import type {TopicRef} from "../popovers/topic_actions.ts";
import {toggle_topic_resolved} from "../popovers/topic_actions.ts";
import {unresolve_name} from "../resolved_topic.ts";
import {open_narrow} from "../routing/open_view.ts";
import {use_app} from "../state/app_context.ts";
import {can_resolve_topics} from "../state/message_permissions.ts";
import {topic_key} from "../topics.ts";

import type {ComposeBanner} from "./compose_banner_text.tsx";
import "./compose_banners.css";
import {
    fading_notices,
    jump_to_conversation_notice,
    visibility_policy_notice,
} from "./compose_notifications.ts";
import {compose_controller} from "./compose_state.ts";
import type {ComposeWarning} from "./compose_warnings.ts";
import {LongPasteActions} from "./long_paste_banner.tsx";
import type {LongPasteBanner} from "./long_paste_banner.tsx";
import {SubscribeThemButton} from "./mention_warnings.tsx";

function WarningActions(props: {warning: ComposeWarning; narrow: Narrow | undefined}): JSX.Element {
    const {state, actions} = use_app();
    const compose = compose_controller(state);

    function can_resolve_in(channel_id: number): boolean {
        const channel = state.channels[channel_id];
        return channel !== undefined && can_resolve_topics(state, channel);
    }

    // The box follows the topic to its new name, from the server's
    // event. A topic with no messages only has its name to change, in
    // the box and in the view, if it is open.
    async function unresolve_topic(topic: TopicRef): Promise<void> {
        const {channel_id} = topic;
        const message_id = await actions.get_topic_message_id(channel_id, topic.topic);
        if (message_id === undefined) {
            const {narrow} = props;
            const new_topic = unresolve_name(topic.topic);
            compose.set_recipient({kind: "channel", channel_id, topic: new_topic});
            if (
                narrow?.kind === "topic" &&
                topic_key(narrow.channel_id, narrow.topic) === topic_key(channel_id, topic.topic)
            ) {
                open_narrow(state, {kind: "topic", channel_id, topic: new_topic});
            }
            return;
        }
        await toggle_topic_resolved(state, actions, topic, message_id);
    }

    return (
        <Switch>
            <Match
                when={
                    props.warning.kind === "not_subscribed" &&
                    props.warning.can_subscribe &&
                    props.warning
                }
            >
                {(warning) => (
                    <Button
                        variant="secondary"
                        size="small"
                        onClick={() => {
                            void report_failure(
                                state,
                                actions.subscribe_to_channel(warning().channel_id),
                            );
                        }}
                    >
                        {$t({defaultMessage: "Subscribe"})}
                    </Button>
                )}
            </Match>
            <Match when={props.warning.kind === "recipient_not_subscribed" && props.warning}>
                {(warning) => <SubscribeThemButton warning={warning()} />}
            </Match>
            <Match
                when={
                    props.warning.kind === "topic_resolved" &&
                    can_resolve_in(props.warning.channel_id) &&
                    props.warning
                }
            >
                {(warning) => (
                    <Button
                        variant="secondary"
                        size="small"
                        onClick={() => {
                            void report_failure(state, unresolve_topic(warning()));
                        }}
                    >
                        {$t({defaultMessage: "Unresolve topic"})}
                    </Button>
                )}
            </Match>
        </Switch>
    );
}

// The one-time notice that a banner explains, which "Got it" keeps
// from showing again.
function one_time_notice_of(banner: ComposeBanner): string | undefined {
    switch (banner.source) {
        case "notice":
            return banner.notice.kind === "unmute" ? undefined : visibility_policy_notice;
        case "jumped_to_conversation":
            return jump_to_conversation_notice;
        case "messages_faded":
            return fading_notices[banner.view];
        default:
            return undefined;
    }
}

export function ComposeBannerActions(props: {
    banner: ComposeBanner;
    // Undefined in a view that is not a narrow, such as Inbox.
    narrow: Narrow | undefined;
    long_paste: LongPasteBanner;
    // Whether confirming a wildcard mention schedules the message.
    is_scheduling: boolean;
    on_confirm_wildcard: () => void;
    on_go_to_conversation: () => void;
    on_got_it: () => void;
}): JSX.Element {
    const {state, actions} = use_app();
    return (
        <Switch>
            <Match
                when={
                    props.banner.source === "error" &&
                    props.banner.banner.kind === "wildcard_warning"
                }
            >
                <Button
                    variant="primary"
                    size="small"
                    onClick={() => {
                        props.on_confirm_wildcard();
                    }}
                >
                    {props.is_scheduling
                        ? $t({defaultMessage: "Yes, schedule"})
                        : $t({defaultMessage: "Yes, send"})}
                </Button>
            </Match>
            <Match when={props.banner.source === "warning" && props.banner.warning}>
                {(warning) => <WarningActions warning={warning()} narrow={props.narrow} />}
            </Match>
            <Match
                when={
                    props.banner.source === "notice" &&
                    props.banner.notice.kind === "unmute" &&
                    props.banner.notice
                }
            >
                {(notice) => (
                    <Button
                        variant="secondary"
                        size="small"
                        onClick={() => {
                            void report_failure(
                                state,
                                actions.set_topic_visibility_policy(
                                    notice().channel_id,
                                    notice().topic,
                                    "unmuted",
                                ),
                            );
                        }}
                    >
                        {$t({defaultMessage: "Unmute topic"})}
                    </Button>
                )}
            </Match>
            <Match when={one_time_notice_of(props.banner)}>
                {(one_time_notice) => (
                    <Button
                        variant="secondary"
                        size="small"
                        onClick={() => {
                            const read = actions.mark_one_time_notice_as_read(one_time_notice());
                            props.on_got_it();
                            void report_failure(state, read);
                        }}
                    >
                        {$t({defaultMessage: "Got it"})}
                    </Button>
                )}
            </Match>
            <Match when={props.banner.source === "partial_conversation"}>
                <Button
                    variant="secondary"
                    size="small"
                    onClick={() => {
                        props.on_go_to_conversation();
                    }}
                >
                    {$t({defaultMessage: "Go to conversation"})}
                </Button>
            </Match>
            <Match when={props.banner.source === "long_paste" && props.banner.long_paste}>
                {(paste) => (
                    <LongPasteActions
                        paste={paste()}
                        on_paste={props.long_paste.paste_text}
                        on_convert={props.long_paste.convert_to_file}
                    />
                )}
            </Match>
        </Switch>
    );
}
