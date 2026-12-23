// The end of a channel's feed, as zulip/zulip's bookend.hbs
// (Apache-2.0): a banner, in a channel the user is not subscribed
// to, that its feed does not update, with "Load updates" and
// "Subscribe"; a note once the user subscribes; or that the channel
// was archived.

import "./trailing_bookend.css";

import type {JSX} from "@solidjs/web";
import {Match, Switch, createMemo, createSignal, onSettled, untrack} from "solid-js";

import {Button} from "../controls/button.tsx";
import {report_failure} from "../hotkeys/report_failure.ts";
import {$t, $t_parts} from "../i18n.ts";
import type {Narrow} from "../narrow_url.ts";
import {use_app} from "../state/app_context.ts";
import type {ChannelInfo} from "../state/types.ts";

import {ChannelName, SubscriptionNote} from "./subscription_note.tsx";
import type {TrailingBookend as Bookend} from "./trailing_bookend.ts";
import {trailing_bookend} from "./trailing_bookend.ts";

// The bookend's channel, when it names one.
function bookend_channel(
    bookend: Bookend | undefined,
    kind: "subscribed" | "not_subscribed",
): ChannelInfo | undefined {
    return bookend !== undefined && bookend.kind === kind ? bookend.channel : undefined;
}

export function TrailingBookend(props: {
    narrow: Narrow;
    // The channel that the narrow, or a search, is in.
    channel_id: number;
    // The feed's messages.
    message_ids: readonly number[];
    // It ends beside the button that floats at the feed's end.
    beside_button: boolean;
    // Watches the bookend's size, until the returned function runs.
    observe_size: (element: Element) => () => void;
}): JSX.Element {
    const {state, actions} = use_app();
    let bookend_element: HTMLDivElement | undefined;
    onSettled(() =>
        bookend_element === undefined ? undefined : props.observe_size(bookend_element),
    );
    const subscribed = createMemo(() => state.channels[props.channel_id] !== undefined);
    const last_message_id = createMemo(() => props.message_ids.at(-1));
    // The feed's last message when the user last subscribed or
    // unsubscribed while viewing the channel. With a newer message,
    // the note is above that one instead.
    const change = createMemo<{subscribed: boolean; after: number | undefined}>((previous) => {
        const now_subscribed = subscribed();
        if (previous === undefined) {
            return {subscribed: now_subscribed, after: undefined};
        }
        return previous.subscribed === now_subscribed
            ? previous
            : {subscribed: now_subscribed, after: untrack(last_message_id)};
    });
    const is_last_message_historical = (): boolean => {
        const last_telling = props.message_ids.findLast(
            (message_id) => state.messages[message_id]?.is_historical !== undefined,
        );
        return last_telling !== undefined && state.messages[last_telling]?.is_historical === true;
    };
    const bookend = createMemo(() =>
        trailing_bookend(
            state,
            props.channel_id,
            is_last_message_historical() ||
                (change().after !== undefined && change().after === last_message_id()),
        ),
    );
    const [busy, set_busy] = createSignal<"load" | "subscribe" | undefined>(undefined);
    async function run(action: "load" | "subscribe"): Promise<void> {
        set_busy(action);
        await report_failure(
            state,
            action === "load"
                ? actions.load_narrow_updates(props.narrow)
                : actions.subscribe_to_channel(props.channel_id),
        );
        set_busy(undefined);
    }
    return (
        <div
            ref={(element) => {
                bookend_element = element;
            }}
            class={["trailing-bookend", {"trailing-bookend-beside-button": props.beside_button}]}
        >
            <Switch>
                <Match when={state.is_spectator}>
                    <p class="trailing-bookend-label">
                        <a class="trailing-bookend-recent-link" href="#recent">
                            {$t({defaultMessage: "Browse recent conversations"})}
                        </a>
                    </p>
                </Match>
                <Match when={bookend()?.kind === "archived"}>
                    <p class="trailing-bookend-label">
                        {$t({defaultMessage: "This channel has been archived."})}
                    </p>
                </Match>
                <Match when={bookend_channel(bookend(), "subscribed")}>
                    {(channel) => <SubscriptionNote change="subscribed" channel={channel()} />}
                </Match>
                <Match when={bookend_channel(bookend(), "not_subscribed")}>
                    {(channel) => (
                        <div class="trailing-bookend-banner not-subscribed-banner" role="note">
                            <p class="trailing-bookend-banner-label">
                                {$t_parts<JSX.Element>(
                                    {
                                        defaultMessage:
                                            "Because you aren't subscribed to <z-stream-name></z-stream-name>, you won't see new messages, reactions, and other updates.",
                                    },
                                    {
                                        "z-stream-name": () => <ChannelName channel={channel()} />,
                                    },
                                )}
                            </p>
                            <div class="trailing-bookend-banner-buttons">
                                <Button
                                    variant="quiet"
                                    size="small"
                                    class="trailing-bookend-load-updates"
                                    disabled={busy() !== undefined}
                                    onClick={() => {
                                        void run("load");
                                    }}
                                >
                                    {$t({defaultMessage: "Load updates"})}
                                </Button>
                                <Button
                                    variant="quiet"
                                    size="small"
                                    class="trailing-bookend-subscribe"
                                    disabled={busy() !== undefined}
                                    onClick={() => {
                                        void run("subscribe");
                                    }}
                                >
                                    {$t({defaultMessage: "Subscribe"})}
                                </Button>
                            </div>
                        </div>
                    )}
                </Match>
            </Switch>
        </div>
    );
}
