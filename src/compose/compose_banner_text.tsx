// What the banners above the compose box say, and their kinds.

import type {JSX} from "@solidjs/web";

import {$t, intl} from "../i18n.ts";
import {message_hash} from "../message_link.ts";
import {narrow_to_hash} from "../narrow_url.ts";
import {make_narrow_url_context} from "../state/narrow_url_context.ts";
import type {AppState} from "../state/types.ts";
import {$t_jsx} from "../t_jsx.tsx";
import {get_final_topic_display_name} from "../topics.ts";

import type {BannerType} from "./compose_banner_row.tsx";
import "./compose_banners.css";
import "../controls/text_link.css";
import type {SentNotice, fading_notices} from "./compose_notifications.ts";
import type {MovedFrom} from "./compose_state.ts";
import type {ComposeErrorBanner} from "./compose_validate.ts";
import type {ComposeWarning} from "./compose_warnings.ts";
import type {LongPaste} from "./long_paste_banner.tsx";
import {banner_highlight, mention_warning_text, wildcard_text} from "./mention_warnings.tsx";

export type ComposeBanner =
    | {key: string; source: "error"; banner: ComposeErrorBanner}
    | {key: string; source: "warning"; warning: ComposeWarning}
    | {key: string; source: "notice"; notice: SentNotice}
    | {key: string; source: "topic_moved"; from: MovedFrom}
    | {key: string; source: "jumped_to_conversation"}
    | {key: string; source: "partial_conversation"}
    | {key: string; source: "messages_faded"; view: keyof typeof fading_notices}
    | {key: string; source: "long_paste"; long_paste: LongPaste};

export function banner_type(banner: ComposeBanner): BannerType {
    switch (banner.source) {
        case "error":
            return banner.banner.kind === "wildcard_warning" ? "warning" : "error";
        case "warning":
            return banner.warning.kind === "not_subscribed" ||
                banner.warning.kind === "channel_does_not_exist"
                ? "error"
                : "warning";
        case "notice":
            return banner.notice.kind === "unmute" ? "warning" : "success";
        case "jumped_to_conversation":
            return "success";
        case "partial_conversation":
            return "warning";
        // "messages_faded", "topic_moved", "long_paste"
        default:
            return "info";
    }
}

export function banner_kind(banner: ComposeBanner): string {
    switch (banner.source) {
        case "error":
            return banner.banner.kind;
        case "warning":
            return banner.warning.kind;
        case "notice":
            return banner.notice.kind;
        // "messages_faded", "partial_conversation", "topic_moved",
        // "long_paste"
        default:
            return banner.source;
    }
}

type ChannelName = (channel_id: number) => string;

function topic_url(channel_id: number, topic: string, message_id: number, state: AppState): string {
    const message = state.messages[message_id];
    const context = make_narrow_url_context(state);
    return message === undefined
        ? narrow_to_hash({kind: "topic", channel_id, topic}, context)
        : message_hash(message, context);
}

export function banner_text(
    banner: Exclude<ComposeBanner, {source: "long_paste"}>,
    channel_name: ChannelName,
    state: AppState,
): JSX.Element {
    switch (banner.source) {
        case "error":
            return error_text(banner.banner, channel_name, state);
        case "warning":
            return warning_text(banner.warning, channel_name, state);
        case "notice":
            return notice_text(banner.notice, channel_name, state);
        case "topic_moved":
            return topic_moved_text(banner.from, channel_name, state);
        case "jumped_to_conversation":
            return $t_jsx(
                {
                    defaultMessage:
                        "Viewing the conversation where you sent your message. To go back, use the <z-highlight>back</z-highlight> button in your browser or desktop app.",
                },
                {"z-highlight": banner_highlight},
            );
        case "partial_conversation":
            return $t({
                defaultMessage:
                    "This conversation may have additional messages not shown in this view.",
            });
        // "messages_faded"
        default:
            return banner.view === "conversation"
                ? $t({
                      defaultMessage:
                          "Messages in your view are faded to remind you that you are viewing a different conversation from the one you are composing to.",
                  })
                : $t({
                      defaultMessage:
                          "To make it easier to tell where your message will be sent, messages in conversations you are not composing to are faded.",
                  });
    }
}

function error_text(
    error_banner: ComposeErrorBanner,
    channel_name: ChannelName,
    state: AppState,
): JSX.Element {
    switch (error_banner.kind) {
        case "topic_missing":
            return $t_jsx(
                {
                    defaultMessage:
                        "Sending messages to the <z-empty-topic>{empty_topic_display_name}</z-empty-topic> topic is not allowed in this channel.",
                },
                {
                    empty_topic_display_name: get_final_topic_display_name("", state.realm),
                    "z-empty-topic": (chunks) => (
                        <span class="compose-banner-empty-topic">{chunks}</span>
                    ),
                },
            );
        case "wildcard_not_allowed":
        case "wildcard_warning":
            return wildcard_text(error_banner, channel_name);
        // "not_subscribed", "channel_does_not_exist"
        default:
            return undefined;
    }
}

function warning_text(
    warning: ComposeWarning,
    channel_name: ChannelName,
    state: AppState,
): JSX.Element {
    switch (warning.kind) {
        case "not_subscribed":
            return $t({
                defaultMessage:
                    "You're not subscribed to this channel. You will not be notified if other users reply to your message.",
            });
        case "channel_does_not_exist":
            return $t_jsx(
                {
                    defaultMessage:
                        "The channel <b>#{channel_name}</b> does not exist. Manage your subscriptions <z-link>on your Channels page</z-link>.",
                },
                {
                    channel_name: channel_name(warning.channel_id),
                    b: banner_highlight,
                    "z-link": (chunks) => (
                        <a class="text-link text-link-strong" href="#channels/all">
                            {chunks}
                        </a>
                    ),
                },
            );
        case "recipient_not_subscribed":
        case "group_not_subscribed":
        case "private_channel_link":
            return mention_warning_text(state, warning, channel_name);
        case "guest_in_dm": {
            const names = warning.user_ids.map((user_id) => state.users[user_id]?.full_name ?? "");
            return names.length === 1
                ? $t({defaultMessage: "{name} is a guest in this organization."}, {name: names[0]})
                : $t(
                      {defaultMessage: "{names} are guests in this organization."},
                      {names: intl.formatList(names, {type: "conjunction"})},
                  );
        }
        // "topic_resolved"
        default:
            return $t({
                defaultMessage:
                    "You are sending a message to a resolved topic. You can send as-is or unresolve the topic first.",
            });
    }
}

function notice_text(
    sent_notice: SentNotice,
    channel_name: ChannelName,
    state: AppState,
): JSX.Element {
    if (sent_notice.kind === "unmute") {
        return (
            <>
                {sent_notice.muted_narrow === "channel"
                    ? $t({defaultMessage: "Your message was sent to a channel you have muted."})
                    : $t({
                          defaultMessage: "Your message was sent to a topic you have muted.",
                      })}{" "}
                {$t({defaultMessage: "You will not receive notifications about new messages."})}
            </>
        );
    }
    const link = (chunks: JSX.Element[]): JSX.Element => (
        <a
            class="text-link text-link-strong"
            href={topic_url(
                sent_notice.channel_id,
                sent_notice.topic,
                sent_notice.message_id,
                state,
            )}
        >
            {chunks}
        </a>
    );
    const values = {
        channel_name: channel_name(sent_notice.channel_id),
        topic_name: get_final_topic_display_name(sent_notice.topic, state.realm),
        "z-link": link,
    };
    return sent_notice.followed
        ? $t_jsx(
              {
                  defaultMessage: "Now following <z-link>#{channel_name} > {topic_name}</z-link>.",
              },
              values,
          )
        : $t_jsx(
              {defaultMessage: "Unmuted <z-link>#{channel_name} > {topic_name}</z-link>."},
              values,
          );
}

function topic_moved_text(
    from: MovedFrom,
    channel_name: ChannelName,
    state: AppState,
): JSX.Element {
    const href = narrow_to_hash(
        {kind: "topic", channel_id: from.channel_id, topic: from.topic},
        make_narrow_url_context(state),
    );
    return $t_jsx(
        {
            defaultMessage:
                "The topic you were composing to (<z-link></z-link>) was moved, and the destination for your message has been updated to its new location.",
        },
        {
            "z-link": () => (
                <a class="text-link text-link-strong" href={href}>
                    {`#${channel_name(from.channel_id)} > ${get_final_topic_display_name(from.topic, state.realm)}`}
                </a>
            ),
        },
    );
}
