// The banners above the compose box, as zulip/zulip's
// web/src/compose_banner.ts (Apache-2.0) shows them: errors that
// stop a message from being sent, warnings about who will see it,
// notices after it is sent, and the choices for a long paste. A sent
// message that is not on screen gets a toast instead, as in the
// Frosted look.

import {createIntl} from "@formatjs/intl";
import type {JSX} from "@solidjs/web";
import {Portal} from "@solidjs/web";
import type {FormatXMLElementFn, PrimitiveType} from "intl-messageformat";
import {For, Show, createEffect, createMemo, createSignal, untrack} from "solid-js";

import {Button} from "../controls/button.tsx";
import {$t, intl} from "../i18n.ts";
import {feed_end} from "../message_feed/feed_end.ts";
import {is_conversation_view} from "../message_feed/read_policy.ts";
import {message_hash} from "../message_link.ts";
import type {Narrow} from "../narrow_url.ts";
import {narrow_to_hash} from "../narrow_url.ts";
import {get_recipient_names, is_conversation_with_self} from "../people.ts";
import type {TopicRef} from "../popovers/topic_actions.ts";
import {toggle_topic_resolved} from "../popovers/topic_actions.ts";
import {unresolve_name} from "../resolved_topic.ts";
import {use_app} from "../state/app_context.ts";
import {can_resolve_topics} from "../state/message_permissions.ts";
import {can_apply_locally, contains_no_partial_conversations} from "../state/narrow_filter.ts";
import {narrow_key} from "../state/narrow_key.ts";
import {make_narrow_url_context} from "../state/narrow_url_context.ts";
import type {Message, SentMessage} from "../state/types.ts";
import {topic_display_name} from "../topics.ts";
import {get_display_group_name} from "../typeahead/people_ranking.ts";

import type {BannerType} from "./compose_banner_row.tsx";
import {ComposeBannerRow} from "./compose_banner_row.tsx";
import "./compose_banners.css";
import {create_compose_fade} from "./compose_fade.ts";
import type {SentNotice} from "./compose_notifications.ts";
import {
    fading_notices,
    get_muted_narrow,
    is_outside_narrow,
    jump_to_conversation_notice,
    notice_after_send,
    sent_message_conversation,
    should_jump_to_sent_message,
    visibility_policy_notice,
} from "./compose_notifications.ts";
import {paste_context} from "./compose_paste.ts";
import type {ComposeRecipient} from "./compose_recipient.ts";
import type {MovedFrom} from "./compose_state.ts";
import {compose_controller} from "./compose_state.ts";
import type {ComposeError, ComposeErrorBanner} from "./compose_validate.ts";
import type {ComposeWarning} from "./compose_warnings.ts";
import {channels_needing_subscribers, compose_warnings, warning_key} from "./compose_warnings.ts";
import type {LongPaste} from "./long_paste_banner.tsx";
import {create_long_paste_banner} from "./long_paste_banner.tsx";

// How long the toast for a sent message that is not on screen stays,
// as Frosted's toast with an action.
const sent_toast_duration_ms = 5000;

type ComposeBanner =
    | {key: string; source: "error"; banner: ComposeErrorBanner}
    | {key: string; source: "warning"; warning: ComposeWarning}
    | {key: string; source: "notice"; notice: SentNotice}
    | {key: string; source: "topic_moved"; from: MovedFrom}
    | {key: string; source: "jumped_to_conversation"}
    | {key: string; source: "partial_conversation"}
    | {key: string; source: "messages_faded"; view: keyof typeof fading_notices}
    | {key: string; source: "long_paste"; long_paste: LongPaste};

// The message is outside the view, or in it below the screen.
type SentToast = {id: number; message: Message; place: "outside" | "below"};

// The errors that come with a banner of their own; Zulip shows
// the others next to a field. A missing subscription and a missing
// channel show as warnings while composing, before any send.
const error_banner_kinds = new Set<ComposeErrorBanner["kind"]>([
    "topic_missing",
    "wildcard_not_allowed",
    "wildcard_warning",
]);

// Banners that the user cannot close: they go away once the
// problem does, as in Zulip.
const unclosable_banners = new Set<string>([
    "not_subscribed",
    "wildcard_warning",
    "automatic_new_visibility_policy",
    "jumped_to_conversation",
    "messages_faded",
]);

function banner_type(banner: ComposeBanner): BannerType {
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

function banner_kind(banner: ComposeBanner): string {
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

// Translations whose rich text parts, such as <b>…</b>, render as
// elements. It shares the locale and error handling of $t.
const rich_intl = createIntl<JSX.Element>({
    locale: intl.locale,
    defaultLocale: intl.defaultLocale,
    messages: {},
    onError: intl.onError,
});

function $t_jsx(
    descriptor: {defaultMessage: string},
    values: Record<string, PrimitiveType | FormatXMLElementFn<JSX.Element>>,
): JSX.Element {
    const message = {...descriptor, id: descriptor.defaultMessage};
    return rich_intl.formatMessage(message, values);
}

const bold = (chunks: JSX.Element[]): JSX.Element => (
    <strong class="compose-banner-highlight">{chunks}</strong>
);

export type ComposeBanners = {
    view: () => JSX.Element;
    // Whether there are any above the box. Reactive.
    are_shown: () => boolean;
    // For the textarea's events. on_paste may take over the paste.
    on_paste: (event: ClipboardEvent, textarea: HTMLTextAreaElement) => void;
    on_input: () => void;
    // Before a message is sent, and once the server has it.
    on_sending: () => void;
    on_sent: (to: ComposeRecipient, sent: SentMessage) => void;
};

export function create_compose_banners(options: {
    open: () => boolean;
    // Undefined in a view that is not a narrow, such as Inbox.
    narrow: () => Narrow | undefined;
    // Where the message goes, with the topic it would be sent to.
    recipient: () => ComposeRecipient;
    content: () => string;
    error: () => ComposeError | undefined;
    // The id that the error's field names as its description.
    error_id: (field: ComposeError["field"]) => string;
    clear_error: () => void;
    // Sends the message, as the user confirmed a wildcard mention.
    confirm_wildcard: () => void;
    // Goes to the conversation that the box sends to.
    go_to_conversation: () => void;
    upload_file: (file: File) => void;
    get_textarea: () => HTMLTextAreaElement | undefined;
}): ComposeBanners {
    const {state, actions} = use_app();
    const compose = compose_controller(state);
    const [dismissed, set_dismissed] = createSignal<ReadonlySet<string>>(new Set());
    const [notice, set_notice] = createSignal<SentNotice | undefined>(undefined);
    const long_paste = create_long_paste_banner({
        get_textarea: options.get_textarea,
        upload_file: options.upload_file,
        paste_context: () => paste_context(state),
    });
    const [sent_toast, set_sent_toast] = createSignal<SentToast | undefined>(undefined);
    let toast_count = 0;
    const end = feed_end(state);
    // The names of channels the user composed to, for when one is
    // archived.
    const known_channel_names = new Map<number, string>();

    function dismiss(key: string): void {
        set_dismissed((keys) => new Set([...keys, key]));
    }

    // Zulip clears the banners when the box closes.
    createEffect(options.open, (open) => {
        if (!open) {
            set_dismissed(new Set<string>());
            set_notice(undefined);
            long_paste.close();
        }
    });
    // And the notices about a sent message when the view changes.
    createEffect(options.narrow, () => {
        set_notice(undefined);
        set_sent_toast(undefined);
    });

    // Scrolled to, the message needs no more pointing at.
    createEffect(
        () => sent_toast()?.place === "below" && !end.is_above_end(),
        (is_seen) => {
            if (is_seen) {
                set_sent_toast(undefined);
            }
        },
    );

    const warnings = createMemo(() =>
        options.open() ? compose_warnings(options.recipient(), options.content(), state) : [],
    );

    // Fetches the subscribers that the warnings need.
    createEffect(
        () =>
            options.open()
                ? channels_needing_subscribers(options.recipient(), options.content(), state)
                : [],
        (channel_ids) => {
            for (const channel_id of channel_ids) {
                void (async () => {
                    try {
                        await actions.load_channel_subscribers(channel_id);
                    } catch {
                        // The warnings then assume the worst.
                    }
                })();
            }
        },
    );

    createEffect(
        () => {
            const recipient = options.recipient();
            if (recipient.kind !== "channel" || recipient.channel_id === undefined) {
                return undefined;
            }
            const channel_id = recipient.channel_id;
            const channel = state.channels[channel_id] ?? state.unsubscribed_channels[channel_id];
            return channel === undefined ? undefined : ([channel_id, channel.name] as const);
        },
        (known) => {
            if (known !== undefined) {
                known_channel_names.set(known[0], known[1]);
            }
        },
    );

    function channel_name(channel_id: number): string {
        return (
            state.channels[channel_id]?.name ??
            state.unsubscribed_channels[channel_id]?.name ??
            known_channel_names.get(channel_id) ??
            String(channel_id)
        );
    }

    // A notice goes away once it no longer applies: the user
    // unmuted the topic, or dismissed the one-time notice.
    const current_notice = (): SentNotice | undefined => {
        const sent_notice = notice();
        if (sent_notice === undefined) {
            return undefined;
        }
        if (sent_notice.kind === "unmute") {
            const muted_narrow = get_muted_narrow(sent_notice.channel_id, sent_notice.topic, state);
            return muted_narrow === undefined ? undefined : {...sent_notice, muted_narrow};
        }
        return state.one_time_notices[visibility_policy_notice] === true ? sent_notice : undefined;
    };

    // Whether sending the last message moved the app to this view, for
    // a user who was not told yet how to go back.
    const jumped_here = (): boolean => {
        const conversation = compose.jumped_to();
        const narrow = options.narrow();
        return (
            state.one_time_notices[jump_to_conversation_notice] === true &&
            conversation !== undefined &&
            narrow !== undefined &&
            narrow_key(conversation) === narrow_key(narrow)
        );
    };

    // As compose_validate.warn_if_in_search_view: a search may leave
    // out newer messages of the conversation the user replies to.
    const replying_to_partial_conversation = (): boolean => {
        const narrow = options.narrow();
        return (
            options.open() &&
            compose.is_reply() &&
            narrow !== undefined &&
            !contains_no_partial_conversations(narrow)
        );
    };

    // The view whose messages fade, for a user who was not told yet
    // why they do.
    const compose_fade = create_compose_fade(state);
    const unexplained_fading = createMemo((): keyof typeof fading_notices | undefined => {
        const narrow = options.narrow();
        if (narrow === undefined) {
            return undefined;
        }
        const view = is_conversation_view(narrow) ? "conversation" : "interleaved";
        return state.one_time_notices[fading_notices[view]] === true &&
            state.narrows[narrow_key(narrow)]?.message_ids.some((id) =>
                compose_fade.is_faded(id),
            ) === true
            ? view
            : undefined;
    });

    const banners = createMemo((): ComposeBanner[] => {
        const list: ComposeBanner[] = [];
        const error_banner = options.error()?.banner;
        if (error_banner !== undefined && error_banner_kinds.has(error_banner.kind)) {
            list.push({key: `error:${error_banner.kind}`, source: "error", banner: error_banner});
        }
        const errors_shown = list.some((banner) => banner_type(banner) === "error");
        for (const warning of warnings()) {
            const key = warning_key(warning);
            const is_error =
                warning.kind === "not_subscribed" || warning.kind === "channel_does_not_exist";
            // As Zulip, an error hides the warnings, and a failed send
            // shows its error again.
            if (
                (errors_shown && !is_error) ||
                (dismissed().has(key) && error_banner?.kind !== warning.kind)
            ) {
                continue;
            }
            list.push({key, source: "warning", warning});
        }
        const sent_notice = current_notice();
        if (sent_notice !== undefined && !dismissed().has(`notice:${sent_notice.kind}`)) {
            list.push({key: `notice:${sent_notice.kind}`, source: "notice", notice: sent_notice});
        }
        if (jumped_here() && !dismissed().has("jumped_to_conversation")) {
            list.push({key: "jumped_to_conversation", source: "jumped_to_conversation"});
        }
        const fading_view = unexplained_fading();
        if (fading_view !== undefined && !dismissed().has("messages_faded")) {
            list.push({key: "messages_faded", source: "messages_faded", view: fading_view});
        }
        if (replying_to_partial_conversation() && !dismissed().has("partial_conversation")) {
            list.push({key: "partial_conversation", source: "partial_conversation"});
        }
        const moved_from = compose.moved_from();
        if (moved_from !== undefined) {
            // Each move shows its banner, also after the user closed
            // that of an earlier one.
            const key = `topic_moved:${moved_from.channel_id}:${moved_from.topic}`;
            if (!dismissed().has(key)) {
                list.push({key, source: "topic_moved", from: moved_from});
            }
        }
        const paste = long_paste.current();
        if (paste !== undefined) {
            list.push({key: "long_paste", source: "long_paste", long_paste: paste});
        }
        return list;
    });
    const banner_by_key = createMemo(
        () => new Map(banners().map((banner) => [banner.key, banner])),
    );
    const banner_keys = createMemo(() => banners().map((banner) => banner.key), {
        equals: (a, b) => a.length === b.length && a.every((key, index) => key === b[index]),
    });

    // Whether the banner shows the error of the last send.
    function shows_error(banner: ComposeBanner): boolean {
        const error_banner = options.error()?.banner;
        return error_banner !== undefined && banner_kind(banner) === error_banner.kind;
    }

    function close(banner: ComposeBanner): void {
        if (banner.source === "error") {
            options.clear_error();
        } else if (banner.source === "long_paste") {
            long_paste.close();
        } else {
            dismiss(banner.key);
        }
        options.get_textarea()?.focus();
    }

    async function run(action: () => Promise<void>): Promise<void> {
        try {
            await action();
        } catch {
            // The banner stays, to try again.
        }
    }

    function topic_url(channel_id: number, topic: string, message_id: number): string {
        const message = state.messages[message_id];
        const context = make_narrow_url_context(state);
        return message === undefined
            ? narrow_to_hash({kind: "topic", channel_id, topic}, context)
            : message_hash(message, context);
    }

    function render_content(banner: ComposeBanner): JSX.Element {
        switch (banner.source) {
            case "error":
                return render_error(banner.banner);
            case "warning":
                return render_warning(banner.warning);
            case "notice":
                return render_notice(banner.notice);
            case "topic_moved":
                return render_topic_moved(banner.from);
            case "jumped_to_conversation":
                return $t_jsx(
                    {
                        defaultMessage:
                            "Viewing the conversation where you sent your message. To go back, use the <z-highlight>back</z-highlight> button in your browser or desktop app.",
                    },
                    {"z-highlight": bold},
                );
            case "partial_conversation":
                return $t({
                    defaultMessage:
                        "This conversation may have additional messages not shown in this view.",
                });
            case "messages_faded":
                return banner.view === "conversation"
                    ? $t({
                          defaultMessage:
                              "Messages in your view are faded to remind you that you are viewing a different conversation from the one you are composing to.",
                      })
                    : $t({
                          defaultMessage:
                              "To make it easier to tell where your message will be sent, messages in conversations you are not composing to are faded.",
                      });
            // "long_paste"
            default:
                return long_paste.text(banner.long_paste);
        }
    }

    function render_error(error_banner: ComposeErrorBanner): JSX.Element {
        switch (error_banner.kind) {
            case "topic_missing":
                return $t_jsx(
                    {
                        defaultMessage:
                            "Sending messages to the <z-empty-topic>{empty_topic_display_name}</z-empty-topic> topic is not allowed in this channel.",
                    },
                    {
                        empty_topic_display_name: state.realm.realm_empty_topic_display_name,
                        "z-empty-topic": (chunks) => (
                            <span class="compose-banner-empty-topic">{chunks}</span>
                        ),
                    },
                );
            case "wildcard_not_allowed":
                return $t_jsx(
                    {
                        defaultMessage:
                            "You do not have permission to use <b>@{wildcard}</b> mentions in this channel.",
                    },
                    {wildcard: error_banner.wildcard, b: bold},
                );
            case "wildcard_warning":
                return $t_jsx(
                    {
                        defaultMessage:
                            "Are you sure you want to send @-mention notifications to the <b>{subscriber_count}</b> users subscribed to #{channel_name}? If not, please edit your message to remove the <b>@{wildcard}</b> mention.",
                    },
                    {
                        subscriber_count: error_banner.subscriber_count,
                        channel_name: channel_name(error_banner.channel_id),
                        wildcard: error_banner.wildcard,
                        b: bold,
                    },
                );
            // "not_subscribed", "channel_does_not_exist"
            default:
                return undefined;
        }
    }

    function render_warning(warning: ComposeWarning): JSX.Element {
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
                        b: bold,
                        "z-link": (chunks) => (
                            <a class="compose-banner-link" href="#channels/all">
                                {chunks}
                            </a>
                        ),
                    },
                );
            case "recipient_not_subscribed": {
                const name = state.users[warning.user_id]?.full_name ?? "";
                const is_guest =
                    state.realm.realm_enable_guest_user_indicator &&
                    state.users[warning.user_id]?.is_guest === true;
                const guest = (chunks: JSX.Element[]): JSX.Element => <i>{chunks}</i>;
                if (warning.can_subscribe_others) {
                    return is_guest
                        ? $t_jsx(
                              {
                                  defaultMessage:
                                      "<b>{name}</b> <i>(guest)</i> is not subscribed to this channel. They will not be notified unless you subscribe them.",
                              },
                              {name, b: bold, i: guest},
                          )
                        : $t_jsx(
                              {
                                  defaultMessage:
                                      "<b>{name}</b> is not subscribed to this channel. They will not be notified unless you subscribe them.",
                              },
                              {name, b: bold},
                          );
                }
                return is_guest
                    ? $t_jsx(
                          {
                              defaultMessage:
                                  "<b>{name}</b> <i>(guest)</i> is not subscribed to this channel. They will not be notified if you mention them.",
                          },
                          {name, b: bold, i: guest},
                      )
                    : $t_jsx(
                          {
                              defaultMessage:
                                  "<b>{name}</b> is not subscribed to this channel. They will not be notified if you mention them.",
                          },
                          {name, b: bold},
                      );
            }
            case "group_not_subscribed":
                return $t_jsx(
                    {
                        defaultMessage:
                            "None of the members of <b>{group_name}</b> are subscribed to this channel.",
                    },
                    {
                        group_name: get_display_group_name(
                            state.user_groups[warning.group_id]?.name ?? "",
                        ),
                        b: bold,
                    },
                );
            case "private_channel_link":
                return $t_jsx(
                    {
                        defaultMessage:
                            "Warning: Not all subscribers of <b>#{audience_channel_name}</b> can view <b>#{channel_name}</b>, a private channel.",
                    },
                    {
                        audience_channel_name: channel_name(warning.channel_id),
                        channel_name: channel_name(warning.linked_channel_id),
                        b: bold,
                    },
                );
            case "guest_in_dm": {
                const names = warning.user_ids.map(
                    (user_id) => state.users[user_id]?.full_name ?? "",
                );
                return names.length === 1
                    ? $t(
                          {defaultMessage: "{name} is a guest in this organization."},
                          {name: names[0]},
                      )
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

    function render_notice(sent_notice: SentNotice): JSX.Element {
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
                class="compose-banner-link"
                href={topic_url(sent_notice.channel_id, sent_notice.topic, sent_notice.message_id)}
            >
                {chunks}
            </a>
        );
        const values = {
            channel_name: channel_name(sent_notice.channel_id),
            topic_name: topic_display_name(sent_notice.topic, state.realm),
            "z-link": link,
        };
        return sent_notice.followed
            ? $t_jsx(
                  {
                      defaultMessage:
                          "Now following <z-link>#{channel_name} > {topic_name}</z-link>.",
                  },
                  values,
              )
            : $t_jsx(
                  {defaultMessage: "Unmuted <z-link>#{channel_name} > {topic_name}</z-link>."},
                  values,
              );
    }

    function render_topic_moved(from: MovedFrom): JSX.Element {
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
                    <a class="compose-banner-link" href={href}>
                        {`#${channel_name(from.channel_id)} > ${topic_display_name(from.topic, state.realm)}`}
                    </a>
                ),
            },
        );
    }

    // Never shows the one-time notice again.
    function render_got_it(key: string, one_time_notice: string): JSX.Element {
        return (
            <Button
                variant="secondary"
                size="small"
                onClick={() => {
                    dismiss(key);
                    void run(async () => actions.mark_one_time_notice_as_read(one_time_notice));
                    options.get_textarea()?.focus();
                }}
            >
                {$t({defaultMessage: "Got it"})}
            </Button>
        );
    }

    function render_actions(banner: ComposeBanner): JSX.Element {
        switch (banner.source) {
            case "error":
                return (
                    <Show when={banner.banner.kind === "wildcard_warning"}>
                        <Button variant="primary" size="small" onClick={options.confirm_wildcard}>
                            {$t({defaultMessage: "Yes, send"})}
                        </Button>
                    </Show>
                );
            case "warning":
                return render_warning_actions(banner.warning);
            case "notice": {
                const sent_notice = banner.notice;
                if (sent_notice.kind === "unmute") {
                    return (
                        <Button
                            variant="secondary"
                            size="small"
                            onClick={() => {
                                void run(async () =>
                                    actions.set_topic_visibility_policy(
                                        sent_notice.channel_id,
                                        sent_notice.topic,
                                        "unmuted",
                                    ),
                                );
                            }}
                        >
                            {$t({defaultMessage: "Unmute topic"})}
                        </Button>
                    );
                }
                return render_got_it(banner.key, visibility_policy_notice);
            }
            case "jumped_to_conversation":
                return render_got_it(banner.key, jump_to_conversation_notice);
            case "messages_faded":
                return render_got_it(banner.key, fading_notices[banner.view]);
            case "partial_conversation":
                return (
                    <Button variant="secondary" size="small" onClick={options.go_to_conversation}>
                        {$t({defaultMessage: "Go to conversation"})}
                    </Button>
                );
            case "topic_moved":
                return undefined;
            // "long_paste"
            default:
                return long_paste.actions(banner.long_paste);
        }
    }

    function can_resolve_in(channel_id: number): boolean {
        const channel = state.channels[channel_id];
        return channel !== undefined && can_resolve_topics(state, channel);
    }

    // The box follows the topic to its new name, from the server's
    // event. A topic with no messages only has its name to change.
    async function unresolve_topic(topic: TopicRef): Promise<void> {
        const {channel_id} = topic;
        const message_id = await actions.get_topic_message_id(channel_id, topic.topic);
        if (message_id === undefined) {
            compose.set_recipient({
                kind: "channel",
                channel_id,
                topic: unresolve_name(topic.topic),
            });
            return;
        }
        await toggle_topic_resolved(state, actions, topic, message_id);
    }

    function render_warning_actions(warning: ComposeWarning): JSX.Element {
        switch (warning.kind) {
            case "not_subscribed":
                return (
                    <Show when={warning.can_subscribe}>
                        <Button
                            variant="secondary"
                            size="small"
                            onClick={() => {
                                void run(async () =>
                                    actions.subscribe_to_channel(warning.channel_id),
                                );
                            }}
                        >
                            {$t({defaultMessage: "Subscribe"})}
                        </Button>
                    </Show>
                );
            case "recipient_not_subscribed":
                return (
                    <Show when={warning.can_subscribe_others}>
                        <Button
                            variant="secondary"
                            size="small"
                            onClick={() => {
                                void run(async () =>
                                    actions.subscribe_users_to_channel(warning.channel_id, [
                                        warning.user_id,
                                    ]),
                                );
                            }}
                        >
                            {$t({defaultMessage: "Subscribe them"})}
                        </Button>
                    </Show>
                );
            case "topic_resolved":
                return (
                    <Show when={can_resolve_in(warning.channel_id)}>
                        <Button
                            variant="secondary"
                            size="small"
                            onClick={() => {
                                void run(async () => unresolve_topic(warning));
                            }}
                        >
                            {$t({defaultMessage: "Unresolve topic"})}
                        </Button>
                    </Show>
                );
            default:
                return undefined;
        }
    }

    function show_sent_toast(message: Message, place: SentToast["place"]): void {
        toast_count += 1;
        set_sent_toast({id: toast_count, message, place});
    }

    // Points to a sent message that the user can't see where they are.
    function note_sent_message(message_id: number, narrow: Narrow | undefined): void {
        const message = state.messages[message_id];
        if (message === undefined) {
            return;
        }
        // A view that is not a narrow shows no messages.
        if (narrow === undefined || is_outside_narrow(message, narrow, state)) {
            show_sent_toast(message, "outside");
        } else if (untrack(end.is_above_end)) {
            show_sent_toast(message, "below");
        }
    }

    // Only the server knows if a message belongs in a search, as in
    // the web app's notify_messages_outside_current_search.
    async function note_sent_from_search(message_id: number, narrow: Narrow): Promise<void> {
        const key = narrow_key(narrow);
        let matches: ReadonlySet<number> | undefined;
        try {
            matches = await actions.check_narrow_matches(key, [message_id]);
        } catch {
            // The message was sent, and only this notice is lost.
            return;
        }
        const current = untrack(options.narrow);
        if (matches === undefined || current === undefined || narrow_key(current) !== key) {
            return;
        }
        const message = state.messages[message_id];
        if (message !== undefined && !matches.has(message_id)) {
            show_sent_toast(message, "outside");
        } else {
            note_sent_message(message_id, narrow);
        }
    }

    function sent_toast_label(message: Message): string {
        if (message.type === "stream") {
            return $t(
                {defaultMessage: "Message sent to #{channel_name} › {topic_name}"},
                {
                    channel_name: channel_name(message.stream_id),
                    topic_name: topic_display_name(message.topic, state.realm),
                },
            );
        }
        if (is_conversation_with_self(message.recipient_ids, state)) {
            return $t({defaultMessage: "Message sent to yourself"});
        }
        return $t(
            {defaultMessage: "Message sent to {recipient_names}"},
            {
                recipient_names: intl.formatList(get_recipient_names(message.recipient_ids, state)),
            },
        );
    }

    return {
        are_shown: () => banner_keys().length > 0,
        view: () => (
            <>
                <Show when={banner_keys().length > 0}>
                    <div class="compose-banners">
                        <For each={banner_keys()}>
                            {(key) => {
                                const banner = (): ComposeBanner | undefined =>
                                    banner_by_key().get(key);
                                return (
                                    <Show when={banner()}>
                                        {(current) => (
                                            <ComposeBannerRow
                                                type={banner_type(current())}
                                                kind={banner_kind(current()).replaceAll("_", "-")}
                                                id={
                                                    shows_error(current())
                                                        ? options.error_id(
                                                              options.error()?.field ?? "content",
                                                          )
                                                        : undefined
                                                }
                                                closable={
                                                    !unclosable_banners.has(banner_kind(current()))
                                                }
                                                on_close={() => {
                                                    close(current());
                                                }}
                                                text={render_content(current())}
                                                actions={render_actions(current())}
                                            />
                                        )}
                                    </Show>
                                );
                            }}
                        </For>
                    </div>
                </Show>
                <SentToastView
                    toast={sent_toast()}
                    label={(message) => sent_toast_label(message)}
                    href={(message) => message_hash(message, make_narrow_url_context(state))}
                    on_scroll_down={end.scroll_to_end}
                    on_done={() => {
                        set_sent_toast(undefined);
                    }}
                />
            </>
        ),
        on_paste: long_paste.on_paste,
        on_input: long_paste.on_input,
        on_sending() {
            // As Zulip's clear_message_sent_banners.
            set_notice(undefined);
            set_sent_toast(undefined);
        },
        on_sent(to, sent) {
            if (to.kind === "channel" && to.channel_id !== undefined) {
                const sent_notice = notice_after_send(sent, to.channel_id, to.topic, state);
                if (sent_notice !== undefined) {
                    set_notice(sent_notice);
                    set_dismissed((keys) => {
                        const remaining = new Set(keys);
                        remaining.delete(`notice:${sent_notice.kind}`);
                        return remaining;
                    });
                }
            }
            const narrow = options.narrow();
            // The message may not have reached the client yet, so
            // the move goes by where it was sent.
            const conversation = sent_message_conversation(to, state.current_user_id);
            if (
                conversation !== undefined &&
                should_jump_to_sent_message(conversation, narrow, state)
            ) {
                compose.set_jumped_to(conversation);
                window.location.hash = `${narrow_to_hash(
                    conversation,
                    make_narrow_url_context(state),
                )}/near/${sent.message_id}`;
                return;
            }
            if (narrow !== undefined && !can_apply_locally(narrow)) {
                void note_sent_from_search(sent.message_id, narrow);
                return;
            }
            note_sent_message(sent.message_id, narrow);
        },
    };
}

// The Frosted toast for a sent message that is not on screen, with a
// link to its conversation if it is outside the view, or a button that
// scrolls to it if it is further down. It stays while the pointer or focus is on it.
function SentToastView(props: {
    toast: SentToast | undefined;
    label: (message: Message) => string;
    href: (message: Message) => string;
    on_scroll_down: () => void;
    on_done: () => void;
}): JSX.Element {
    const [held, set_held] = createSignal(false);
    function finish(): void {
        set_held(false);
        props.on_done();
    }
    createEffect(
        () => [props.toast, held()] as const,
        ([toast, is_held]) => {
            if (toast === undefined || is_held) {
                return undefined;
            }
            const timer = setTimeout(() => {
                props.on_done();
            }, sent_toast_duration_ms);
            return () => {
                clearTimeout(timer);
            };
        },
    );
    return (
        <Portal>
            <div class="compose-sent-toast-region" role="status" aria-live="polite">
                <Show when={props.toast} keyed>
                    {(toast) => (
                        <div
                            class="compose-sent-toast"
                            onPointerEnter={() => {
                                set_held(true);
                            }}
                            onPointerLeave={() => {
                                set_held(false);
                            }}
                            onFocusIn={() => {
                                set_held(true);
                            }}
                            onFocusOut={() => {
                                set_held(false);
                            }}
                        >
                            <Show
                                when={toast.place === "outside"}
                                fallback={
                                    <>
                                        <span class="compose-sent-toast-text">
                                            {$t({
                                                defaultMessage:
                                                    "Sent! Scroll down to view your message.",
                                            })}
                                        </span>
                                        <button
                                            type="button"
                                            class="compose-sent-toast-action"
                                            onClick={() => {
                                                finish();
                                                props.on_scroll_down();
                                            }}
                                        >
                                            {$t({defaultMessage: "Scroll down"})}
                                        </button>
                                    </>
                                }
                            >
                                <span class="compose-sent-toast-text">
                                    {props.label(toast.message)}
                                </span>
                                <a
                                    class="compose-sent-toast-action"
                                    href={props.href(toast.message)}
                                    onClick={finish}
                                >
                                    {$t({defaultMessage: "Go to conversation"})}
                                </a>
                            </Show>
                        </div>
                    )}
                </Show>
            </div>
        </Portal>
    );
}
