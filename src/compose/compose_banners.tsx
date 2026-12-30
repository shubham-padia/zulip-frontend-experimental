// The banners above the compose box, as zulip/zulip's
// web/src/compose_banner.ts (Apache-2.0) shows them: errors that
// stop a message from being sent, warnings about who will see it,
// notices after it is sent, and the choices for a long paste. A sent
// message that is not on screen gets a toast instead, as in the
// Frosted look.

import type {JSX} from "@solidjs/web";
import {For, Show, createEffect, createSignal} from "solid-js";

import type {Narrow} from "../narrow_url.ts";
import {narrow_to_hash} from "../narrow_url.ts";
import {use_app} from "../state/app_context.ts";
import {get_channel_info} from "../state/channel_info.ts";
import {make_narrow_url_context} from "../state/narrow_url_context.ts";
import type {SentMessage} from "../state/types.ts";

import {ComposeBannerActions} from "./compose_banner_actions.tsx";
import {create_banner_list} from "./compose_banner_list.ts";
import {ComposeBannerRow} from "./compose_banner_row.tsx";
import type {ComposeBanner} from "./compose_banner_text.tsx";
import {banner_kind, banner_text, banner_type} from "./compose_banner_text.tsx";
import "./compose_banners.css";
import type {SentNotice} from "./compose_notifications.ts";
import {
    notice_after_send,
    sent_message_conversation,
    should_jump_to_sent_message,
} from "./compose_notifications.ts";
import {paste_context} from "./compose_paste.ts";
import type {ComposeRecipient} from "./compose_recipient.ts";
import {compose_controller} from "./compose_state.ts";
import type {ComposeError} from "./compose_validate.ts";
import type {LongPasteBanner} from "./long_paste_banner.tsx";
import {create_long_paste_banner} from "./long_paste_banner.tsx";
import {create_sent_toast} from "./sent_toast.tsx";

// Banners that the user cannot close: they go away once the
// problem does, as in Zulip.
const unclosable_banners = new Set<string>([
    "not_subscribed",
    "wildcard_warning",
    "automatic_new_visibility_policy",
    "jumped_to_conversation",
    "messages_faded",
]);

export type ComposeBanners = {
    view: () => JSX.Element;
    // Whether there are any above the box. Reactive.
    are_shown: () => boolean;
    // For the textarea's events. on_paste may take over the paste.
    on_paste: (event: ClipboardEvent, textarea: HTMLTextAreaElement) => void;
    on_input: () => void;
    // For a message that is saved for later, as LongPasteBanner has it.
    with_waiting_text: LongPasteBanner["with_waiting_text"];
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
    // Whether confirming it schedules the message.
    is_scheduling: () => boolean;
    // Goes to the conversation that the box sends to.
    go_to_conversation: () => void;
    upload_file: (file: File) => void;
    get_textarea: () => HTMLTextAreaElement | undefined;
}): ComposeBanners {
    const {state} = use_app();
    const compose = compose_controller(state);
    const [dismissed, set_dismissed] = createSignal<ReadonlySet<string>>(new Set());
    const [notice, set_notice] = createSignal<SentNotice | undefined>(undefined);
    const long_paste = create_long_paste_banner({
        get_textarea: options.get_textarea,
        content: options.content,
        upload_file: options.upload_file,
        paste_context: () => paste_context(state),
    });
    const sent_toast = create_sent_toast({narrow: options.narrow, channel_name});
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
        sent_toast.clear();
    });

    createEffect(
        () => {
            const recipient = options.recipient();
            if (recipient.kind !== "channel" || recipient.channel_id === undefined) {
                return undefined;
            }
            const channel_id = recipient.channel_id;
            const channel = get_channel_info(state, channel_id);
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

    const list = create_banner_list({
        open: options.open,
        narrow: options.narrow,
        recipient: options.recipient,
        content: options.content,
        error: options.error,
        notice,
        dismissed,
        long_paste: long_paste.current,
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

    function render_text(banner: ComposeBanner): JSX.Element {
        return banner.source === "long_paste"
            ? long_paste.text(banner.long_paste)
            : banner_text(banner, channel_name, state);
    }

    return {
        are_shown: () => list.keys().length > 0,
        view: () => (
            <>
                <Show when={list.keys().length > 0}>
                    <div class="compose-banners">
                        <For each={list.keys()}>
                            {(key) => {
                                const banner = (): ComposeBanner | undefined => list.get(key);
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
                                                text={render_text(current())}
                                                actions={
                                                    <ComposeBannerActions
                                                        banner={current()}
                                                        narrow={options.narrow()}
                                                        long_paste={long_paste}
                                                        is_scheduling={options.is_scheduling()}
                                                        on_confirm_wildcard={
                                                            options.confirm_wildcard
                                                        }
                                                        on_go_to_conversation={
                                                            options.go_to_conversation
                                                        }
                                                        on_got_it={() => {
                                                            dismiss(current().key);
                                                            options.get_textarea()?.focus();
                                                        }}
                                                    />
                                                }
                                            />
                                        )}
                                    </Show>
                                );
                            }}
                        </For>
                    </div>
                </Show>
                {sent_toast.view()}
            </>
        ),
        on_paste: long_paste.on_paste,
        on_input: long_paste.on_input,
        with_waiting_text: long_paste.with_waiting_text,
        on_sending() {
            // As Zulip's clear_message_sent_banners.
            set_notice(undefined);
            sent_toast.clear();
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
            sent_toast.show_if_out_of_view(sent.message_id);
        },
    };
}
