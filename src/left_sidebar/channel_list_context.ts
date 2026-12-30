// What the rows of the left sidebar's channels share.

import {createContext, useContext} from "solid-js";

import type {Narrow} from "../narrow_url.ts";
import type {Channel} from "../state/types.ts";

import type {PhoneChannelList} from "./phone_channel_list.ts";
import type {TopicList} from "./topic_list_data.ts";

export type ChannelListContextValue = {
    // On a phone, where the channels are a screen of their own.
    phone_list: PhoneChannelList | undefined;
    // The view's narrow, undefined in views such as Inbox.
    narrow: () => Narrow | undefined;
    current_channel_id: () => number | undefined;
    // Whether the channel, rather than one of its topics, is the current
    // row.
    is_channel_view: (channel_id: number) => boolean;
    // The topics below a channel's row, if it shows any.
    shown_topics: (channel: Channel, zoomed: boolean) => TopicList | undefined;
    // As a click on the channel.
    open_channel: (channel_id: number) => Promise<void>;
    // Shows all the channel's topics in place of the other channels.
    zoom_in: (channel_id: number) => void;
};

export const ChannelListContext = createContext<ChannelListContextValue>();

export function use_channel_list(): ChannelListContextValue {
    return useContext(ChannelListContext);
}
