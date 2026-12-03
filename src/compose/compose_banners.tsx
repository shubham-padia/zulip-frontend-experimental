// The banners above the compose box, as zulip/zulip's
// web/src/compose_banner.ts (Apache-2.0) shows them: errors that
// stop a message from being sent, warnings about who will see it,
// notices after it is sent, and the choices for a long paste. A
// message sent outside the current view gets a toast instead, as in
// the Frosted look.

import {createIntl} from "@formatjs/intl";
import type {JSX} from "@solidjs/web";
import {Portal} from "@solidjs/web";
import type {FormatXMLElementFn, PrimitiveType} from "intl-messageformat";
import {For, Show, createEffect, createMemo, createSignal, untrack} from "solid-js";

import {$t, intl} from "../i18n.ts";
import {CloseIcon} from "../icons.tsx";
import {message_hash} from "../message_link.ts";
import type {Narrow} from "../narrow_url.ts";
import {narrow_to_hash} from "../narrow_url.ts";
import {get_recipient_names, is_conversation_with_self} from "../people.ts";
import {use_app} from "../state/app_context.ts";
import {make_narrow_url_context} from "../state/narrow_url_context.ts";
import type {Message, SentMessage} from "../state/types.ts";
import {get_display_group_name} from "../typeahead/people_ranking.ts";

import "./compose_banners.css";
import type {TextSelection} from "./compose_format.ts";
import {long_paste_options, pasted_text_file} from "./compose_long_paste.ts";
import type {SentNotice} from "./compose_notifications.ts";
import {
    get_muted_narrow,
    is_outside_narrow,
    notice_after_send,
    sent_message_conversation,
    should_jump_to_sent_message,
    visibility_policy_notice,
} from "./compose_notifications.ts";
import type {ComposeRecipient} from "./compose_recipient.ts";
import {apply_selection, textarea_selection} from "./compose_textarea.ts";
import type {ComposeError, ComposeErrorBanner} from "./compose_validate.ts";
import type {ComposeWarning} from "./compose_warnings.ts";
import {channels_needing_subscribers, compose_warnings, warning_key} from "./compose_warnings.ts";

// How long the toast for a message sent outside the view stays,
// as Frosted's toast with an action.
const sent_toast_duration_ms = 5000;

type BannerType = "error" | "warning" | "success" | "info";

type LongPaste = {
    show_paste_button: boolean;
    pasted_text: string;
    // The message before the paste, to go back to when the text
    // becomes a file.
    before: TextSelection;
};

type ComposeBanner =
    | {key: string; source: "error"; banner: ComposeErrorBanner}
    | {key: string; source: "warning"; warning: ComposeWarning}
    | {key: string; source: "notice"; notice: SentNotice}
    | {key: string; source: "long_paste"; long_paste: LongPaste};

type SentToast = {id: number; message: Message};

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
        // "long_paste"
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
        // "long_paste"
        default:
            return "long_paste";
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
    upload_file: (file: File) => void;
    get_textarea: () => HTMLTextAreaElement | undefined;
}): ComposeBanners {
    const {state, actions} = use_app();
    const [dismissed, set_dismissed] = createSignal<ReadonlySet<string>>(new Set());
    const [notice, set_notice] = createSignal<SentNotice | undefined>(undefined);
    const [long_paste, set_long_paste] = createSignal<LongPaste | undefined>(undefined);
    const [sent_toast, set_sent_toast] = createSignal<SentToast | undefined>(undefined);
    let toast_count = 0;
    // Whether input after a long paste is the user's next edit, rather
    // than the paste itself.
    let long_paste_input_armed = false;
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
            set_long_paste(undefined);
        }
    });
    // And the notices about a sent message when the view changes.
    createEffect(options.narrow, () => {
        set_notice(undefined);
        set_sent_toast(undefined);
    });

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
        const paste = long_paste();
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
            set_long_paste(undefined);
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

    function convert_to_file(paste: LongPaste): void {
        set_long_paste(undefined);
        const textarea = options.get_textarea();
        if (textarea !== undefined) {
            // As Zulip, this undoes the paste only while the message is
            // as the paste left it; any further input closes the banner.
            apply_selection(textarea, paste.before);
        }
        options.upload_file(pasted_text_file(paste.pasted_text));
    }

    function paste_text(paste: LongPaste): void {
        set_long_paste(undefined);
        const textarea = options.get_textarea();
        if (textarea !== undefined) {
            const {text, start, end} = textarea_selection(textarea);
            const cursor = start + paste.pasted_text.length;
            apply_selection(textarea, {
                text: text.slice(0, start) + paste.pasted_text + text.slice(end),
                start: cursor,
                end: cursor,
            });
        }
    }

    function topic_display_name(topic: string): string {
        return topic === "" ? state.realm.realm_empty_topic_display_name : topic;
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
            // "long_paste"
            default:
                return banner.long_paste.show_paste_button
                    ? $t({defaultMessage: "Paste text directly or convert to a file?"})
                    : $t({defaultMessage: "Do you want to convert the pasted text into a file?"});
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
            topic_name: topic_display_name(sent_notice.topic),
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

    function render_actions(banner: ComposeBanner): JSX.Element {
        switch (banner.source) {
            case "error":
                return (
                    <Show when={banner.banner.kind === "wildcard_warning"}>
                        <BannerButton primary on_click={options.confirm_wildcard}>
                            {$t({defaultMessage: "Yes, send"})}
                        </BannerButton>
                    </Show>
                );
            case "warning":
                return render_warning_actions(banner.warning);
            case "notice": {
                const sent_notice = banner.notice;
                if (sent_notice.kind === "unmute") {
                    return (
                        <BannerButton
                            on_click={() => {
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
                        </BannerButton>
                    );
                }
                return (
                    <BannerButton
                        on_click={() => {
                            dismiss(banner.key);
                            options.get_textarea()?.focus();
                        }}
                    >
                        {$t({defaultMessage: "Got it"})}
                    </BannerButton>
                );
            }
            // "long_paste"
            default: {
                const paste = banner.long_paste;
                return paste.show_paste_button ? (
                    <>
                        <BannerButton
                            primary
                            class="compose-banner-paste-button"
                            on_click={() => {
                                paste_text(paste);
                            }}
                        >
                            {$t({defaultMessage: "Paste"})}
                        </BannerButton>
                        <BannerButton
                            on_click={() => {
                                convert_to_file(paste);
                            }}
                        >
                            {$t({defaultMessage: "Convert"})}
                        </BannerButton>
                    </>
                ) : (
                    <BannerButton
                        on_click={() => {
                            convert_to_file(paste);
                        }}
                    >
                        {$t({defaultMessage: "Yes, convert"})}
                    </BannerButton>
                );
            }
        }
    }

    function render_warning_actions(warning: ComposeWarning): JSX.Element {
        switch (warning.kind) {
            case "not_subscribed":
                return (
                    <Show when={warning.can_subscribe}>
                        <BannerButton
                            on_click={() => {
                                void run(async () =>
                                    actions.subscribe_to_channel(warning.channel_id),
                                );
                            }}
                        >
                            {$t({defaultMessage: "Subscribe"})}
                        </BannerButton>
                    </Show>
                );
            case "recipient_not_subscribed":
                return (
                    <Show when={warning.can_subscribe_others}>
                        <BannerButton
                            on_click={() => {
                                void run(async () =>
                                    actions.subscribe_users_to_channel(warning.channel_id, [
                                        warning.user_id,
                                    ]),
                                );
                            }}
                        >
                            {$t({defaultMessage: "Subscribe them"})}
                        </BannerButton>
                    </Show>
                );
            default:
                return undefined;
        }
    }

    function show_sent_toast(message: Message): void {
        toast_count += 1;
        set_sent_toast({id: toast_count, message});
    }

    function sent_toast_label(message: Message): string {
        if (message.type === "stream") {
            return $t(
                {defaultMessage: "Message sent to #{channel_name} › {topic_name}"},
                {
                    channel_name: channel_name(message.stream_id),
                    topic_name: topic_display_name(message.topic),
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
                                            <div
                                                class={[
                                                    "compose-banner",
                                                    `compose-banner-${banner_type(current())}`,
                                                    `compose-banner-${banner_kind(current()).replaceAll("_", "-")}`,
                                                ]}
                                                id={
                                                    shows_error(current())
                                                        ? options.error_id(
                                                              options.error()?.field ?? "content",
                                                          )
                                                        : undefined
                                                }
                                                role={
                                                    banner_type(current()) === "error"
                                                        ? "alert"
                                                        : "status"
                                                }
                                            >
                                                <p class="compose-banner-text">
                                                    {render_content(current())}
                                                </p>
                                                <div class="compose-banner-actions">
                                                    {render_actions(current())}
                                                    <Show
                                                        when={
                                                            !unclosable_banners.has(
                                                                banner_kind(current()),
                                                            )
                                                        }
                                                    >
                                                        <button
                                                            type="button"
                                                            class="compose-banner-close"
                                                            aria-label={$t({
                                                                defaultMessage: "Dismiss",
                                                            })}
                                                            title={$t({defaultMessage: "Dismiss"})}
                                                            onClick={() => {
                                                                close(current());
                                                            }}
                                                        >
                                                            <CloseIcon class="compose-banner-close-icon" />
                                                        </button>
                                                    </Show>
                                                </div>
                                            </div>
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
                    on_done={() => {
                        set_sent_toast(undefined);
                    }}
                />
            </>
        ),
        on_paste(event, textarea) {
            const transfer = event.clipboardData;
            if (transfer === null || transfer.files.length > 0) {
                return;
            }
            const pasted_text = transfer.getData("text");
            const paste_options = long_paste_options(pasted_text);
            if (paste_options === undefined) {
                return;
            }
            set_long_paste({
                ...paste_options,
                pasted_text,
                before: textarea_selection(textarea),
            });
            long_paste_input_armed = false;
            if (paste_options.show_paste_button) {
                event.preventDefault();
            }
            setTimeout(() => {
                long_paste_input_armed = true;
                if (paste_options.show_paste_button) {
                    document
                        .querySelector<HTMLButtonElement>(".compose-banner-paste-button")
                        ?.focus({focusVisible: true});
                }
            }, 0);
        },
        on_input() {
            if (long_paste_input_armed && untrack(long_paste) !== undefined) {
                set_long_paste(undefined);
            }
        },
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
                window.location.hash = `${narrow_to_hash(
                    conversation,
                    make_narrow_url_context(state),
                )}/near/${sent.message_id}`;
                return;
            }
            const message = state.messages[sent.message_id];
            // A view that is not a narrow shows no messages.
            if (
                message !== undefined &&
                (narrow === undefined || is_outside_narrow(message, narrow, state))
            ) {
                show_sent_toast(message);
            }
        },
    };
}

function BannerButton(props: {
    primary?: boolean;
    class?: string;
    on_click: () => void;
    children: JSX.Element;
}): JSX.Element {
    return (
        <button
            type="button"
            class={[
                "compose-banner-button",
                props.class,
                {"compose-banner-button-primary": props.primary === true},
            ]}
            onClick={() => {
                props.on_click();
            }}
        >
            {props.children}
        </button>
    );
}

// The Frosted toast for a message sent outside the view, with a link
// to its conversation. It stays while the pointer or focus is on it.
function SentToastView(props: {
    toast: SentToast | undefined;
    label: (message: Message) => string;
    href: (message: Message) => string;
    on_done: () => void;
}): JSX.Element {
    const [held, set_held] = createSignal(false);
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
                            <span class="compose-sent-toast-text">
                                {props.label(toast.message)}
                            </span>
                            <a
                                class="compose-sent-toast-action"
                                href={props.href(toast.message)}
                                onClick={() => {
                                    set_held(false);
                                    props.on_done();
                                }}
                            >
                                {$t({defaultMessage: "Go to conversation"})}
                            </a>
                        </div>
                    )}
                </Show>
            </div>
        </Portal>
    );
}
