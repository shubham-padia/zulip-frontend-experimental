// Which banners show above the compose box, in order.

import type {Accessor} from "solid-js";
import {createEffect, createMemo} from "solid-js";

import {is_conversation_view} from "../message_feed/read_policy.ts";
import type {Narrow} from "../narrow_url.ts";
import {use_app} from "../state/app_context.ts";
import {contains_no_partial_conversations} from "../state/narrow_filter.ts";
import {narrow_key} from "../state/narrow_key.ts";

import type {ComposeBanner} from "./compose_banner_text.tsx";
import {banner_type} from "./compose_banner_text.tsx";
import {create_compose_fade} from "./compose_fade.ts";
import type {SentNotice} from "./compose_notifications.ts";
import {
    fading_notices,
    get_muted_narrow,
    jump_to_conversation_notice,
    visibility_policy_notice,
} from "./compose_notifications.ts";
import type {ComposeRecipient} from "./compose_recipient.ts";
import {compose_controller} from "./compose_state.ts";
import type {ComposeError, ComposeErrorBanner} from "./compose_validate.ts";
import {channels_needing_subscribers, compose_warnings, warning_key} from "./compose_warnings.ts";
import type {LongPaste} from "./long_paste_banner.tsx";

// The errors that come with a banner of their own; Zulip shows
// the others next to a field. A missing subscription and a missing
// channel show as warnings while composing, before any send.
const error_banner_kinds = new Set<ComposeErrorBanner["kind"]>([
    "topic_missing",
    "wildcard_not_allowed",
    "wildcard_warning",
]);

type BannerList = {
    // They stay the same while the banners do, so that a banner that
    // changes keeps its row.
    keys: Accessor<string[]>;
    get: (key: string) => ComposeBanner | undefined;
};

export function create_banner_list(options: {
    open: () => boolean;
    // Undefined in a view that is not a narrow, such as Inbox.
    narrow: () => Narrow | undefined;
    recipient: () => ComposeRecipient;
    content: () => string;
    error: () => ComposeError | undefined;
    // About the message sent last.
    notice: () => SentNotice | undefined;
    // The keys of the banners that the user closed.
    dismissed: () => ReadonlySet<string>;
    long_paste: () => LongPaste | undefined;
}): BannerList {
    const {state, actions} = use_app();
    const compose = compose_controller(state);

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

    // A notice goes away once it no longer applies: the user
    // unmuted the topic, or dismissed the one-time notice.
    const current_notice = (): SentNotice | undefined => {
        const sent_notice = options.notice();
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
                (options.dismissed().has(key) && error_banner?.kind !== warning.kind)
            ) {
                continue;
            }
            list.push({key, source: "warning", warning});
        }
        const sent_notice = current_notice();
        if (sent_notice !== undefined && !options.dismissed().has(`notice:${sent_notice.kind}`)) {
            list.push({key: `notice:${sent_notice.kind}`, source: "notice", notice: sent_notice});
        }
        if (jumped_here() && !options.dismissed().has("jumped_to_conversation")) {
            list.push({key: "jumped_to_conversation", source: "jumped_to_conversation"});
        }
        const fading_view = unexplained_fading();
        if (fading_view !== undefined && !options.dismissed().has("messages_faded")) {
            list.push({key: "messages_faded", source: "messages_faded", view: fading_view});
        }
        if (
            replying_to_partial_conversation() &&
            !options.dismissed().has("partial_conversation")
        ) {
            list.push({key: "partial_conversation", source: "partial_conversation"});
        }
        const moved_from = compose.moved_from();
        if (moved_from !== undefined) {
            // Each move shows its banner, also after the user closed
            // that of an earlier one.
            const key = `topic_moved:${moved_from.channel_id}:${moved_from.topic}`;
            if (!options.dismissed().has(key)) {
                list.push({key, source: "topic_moved", from: moved_from});
            }
        }
        const paste = options.long_paste();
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

    return {keys: banner_keys, get: (key) => banner_by_key().get(key)};
}
