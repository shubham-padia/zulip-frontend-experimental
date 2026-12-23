// What a channel's menu or card shows, for as long as the user can see
// the channel.

import type {JSX} from "@solidjs/web";
import type {Accessor} from "solid-js";
import {Show, createMemo} from "solid-js";

import type {Channel, ChannelInfo} from "../state/types.ts";

// The user may lose the channel while its menu is open. What the menu
// computes may then run once more before the menu goes, and an error
// there would stop the whole app from updating, so the children always
// get the last known channel.
export function ShownChannel(props: {
    channel: Channel | ChannelInfo | undefined;
    children: (channel: Accessor<Channel | ChannelInfo>) => JSX.Element;
}): JSX.Element {
    const last_known = createMemo(
        (previous: Channel | ChannelInfo | undefined) => props.channel ?? previous,
    );
    return (
        <Show when={props.channel !== undefined}>
            <Show when={last_known()}>{(channel) => props.children(channel)}</Show>
        </Show>
    );
}
