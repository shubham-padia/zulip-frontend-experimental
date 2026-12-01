// The Channels overlay's hash URLs, as zulip/zulip's web/src/
// hash_util.ts and hashchange.ts (Apache-2.0) read them, such as
// "#channels/all" or "#channels/42/Denmark".

// Which channels the list shows: those the user is subscribed to,
// those they may subscribe to, or all they can see.
export type ChannelsTab = "subscribed" | "available" | "all";

export type ChannelsRoute =
    | {kind: "list"; tab: ChannelsTab}
    // A channel's settings in the web app. This client has no channel
    // settings, so it shows the channel in the list instead.
    | {kind: "channel"; channel_id: number}
    // The form to create a channel.
    | {kind: "new"};

// Undefined for a hash that is not the overlay's. Unknown sections
// show the subscribed channels, as the web app redirects them there.
export function parse_channels_hash(hash: string): ChannelsRoute | undefined {
    const [base, section] = hash.replace(/^#/, "").split("/", 2);
    // Links from before channels were renamed use "#streams".
    if (base !== "channels" && base !== "streams") {
        return undefined;
    }
    switch (section) {
        case "available":
        case "all":
            return {kind: "list", tab: section};
        case "new":
            return {kind: "new"};
    }
    if (section !== undefined && /^\d+$/.test(section)) {
        return {kind: "channel", channel_id: Number.parseInt(section, 10)};
    }
    return {kind: "list", tab: "subscribed"};
}

export function channels_tab_hash(tab: ChannelsTab): string {
    return `#channels/${tab}`;
}

export const new_channel_hash = "#channels/new";
