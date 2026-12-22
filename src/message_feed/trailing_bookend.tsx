// The end of a channel's feed, as zulip/zulip's bookend.hbs
// (Apache-2.0): a banner, in a channel the user is not subscribed
// to, that its feed does not update, with "Load updates" and
// "Subscribe"; a note once the user subscribes; or that the channel
// was archived.

import "./trailing_bookend.css";

import type {JSX} from "@solidjs/web";
import {Match, Switch, createMemo, createSignal, onSettled, untrack} from "solid-js";

import {Button} from "../controls/button.tsx";
import {$t} from "../i18n.ts";
import {ChannelIcon} from "../icons.tsx";
import type {Narrow} from "../narrow_url.ts";
import {use_app} from "../state/app_context.ts";
import type {ChannelInfo} from "../state/types.ts";

import type {TrailingBookend as Bookend} from "./trailing_bookend.ts";
import {trailing_bookend} from "./trailing_bookend.ts";

// The bookend's channel, when it names one.
function bookend_channel(
    bookend: Bookend | undefined,
    kind: "subscribed" | "not_subscribed",
): ChannelInfo | undefined {
    return bookend !== undefined && bookend.kind === kind ? bookend.channel : undefined;
}

function ChannelName(props: {channel: ChannelInfo}): JSX.Element {
    return (
        <span class="trailing-bookend-channel">
            <ChannelIcon class="trailing-bookend-channel-icon" channel={props.channel} />
            {props.channel.name}
        </span>
    );
}

// Where a translated message puts the channel's name.
const CHANNEL_NAME_MARKER = "\0";

// A translated message with the channel's name, in Zulip's words,
// so that Zulip's translations apply.
function with_channel_name(text: string, channel: ChannelInfo): JSX.Element {
    return text
        .split(CHANNEL_NAME_MARKER)
        .flatMap((part, index) => (index === 0 ? part : [<ChannelName channel={channel} />, part]));
}

const channel_name_tag = {"z-stream-name": (): string => CHANNEL_NAME_MARKER};

export function TrailingBookend(props: {
    narrow: Extract<Narrow, {kind: "channel" | "topic"}>;
    // Watches the bookend's size, until the returned function runs.
    observe_size: (element: Element) => () => void;
}): JSX.Element {
    const {state, actions} = use_app();
    let bookend_element: HTMLDivElement | undefined;
    onSettled(() =>
        bookend_element === undefined ? undefined : props.observe_size(bookend_element),
    );
    const subscribed = createMemo(() => state.channels[props.narrow.channel_id] !== undefined);
    const subscribed_at_start = untrack(subscribed);
    const bookend = createMemo(() =>
        trailing_bookend(state, props.narrow.channel_id, subscribed() !== subscribed_at_start),
    );
    const [busy, set_busy] = createSignal<"load" | "subscribe" | undefined>(undefined);
    async function run(action: "load" | "subscribe"): Promise<void> {
        set_busy(action);
        try {
            await (action === "load"
                ? actions.load_narrow_updates(props.narrow)
                : actions.subscribe_to_channel(props.narrow.channel_id));
        } catch {
            // The banner stays, to try again.
        } finally {
            set_busy(undefined);
        }
    }
    return (
        <div
            ref={(element) => {
                bookend_element = element;
            }}
            class="trailing-bookend"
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
                    {(channel) => (
                        <p class="trailing-bookend-label">
                            {with_channel_name(
                                $t(
                                    {
                                        defaultMessage:
                                            "You subscribed to <z-stream-name></z-stream-name>.",
                                    },
                                    channel_name_tag,
                                ),
                                channel(),
                            )}
                        </p>
                    )}
                </Match>
                <Match when={bookend_channel(bookend(), "not_subscribed")}>
                    {(channel) => (
                        <div class="trailing-bookend-banner not-subscribed-banner" role="note">
                            <p class="trailing-bookend-banner-label">
                                {with_channel_name(
                                    $t(
                                        {
                                            defaultMessage:
                                                "Because you aren't subscribed to <z-stream-name></z-stream-name>, you won't see new messages, reactions, and other updates.",
                                        },
                                        channel_name_tag,
                                    ),
                                    channel(),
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
