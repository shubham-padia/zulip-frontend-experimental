// Shows the open popover, if any. The app has one layer, so that the
// feed's rows and the sidebars' rows need only open popovers, not
// hold them.

import type {JSX} from "@solidjs/web";
import {For} from "solid-js";

import {ChannelPopover} from "./channel_popover.tsx";
import type {PopoverRequest} from "./popover_state.ts";
import {close_popover, open_popover} from "./popover_state.ts";
import {ScrollToTimePopover} from "./scroll_to_time_popover.tsx";
import {TopicPopover} from "./topic_popover.tsx";
import {UserCard} from "./user_card.tsx";

function render_popover(request: PopoverRequest): JSX.Element {
    if (request.kind === "channel") {
        return (
            <ChannelPopover
                channel_id={request.channel_id}
                anchor={request.anchor}
                placement={request.placement}
                on_close={close_popover}
            />
        );
    }
    if (request.kind === "topic") {
        return (
            <TopicPopover
                channel_id={request.channel_id}
                topic={request.topic}
                anchor={request.anchor}
                placement={request.placement}
                on_close={close_popover}
            />
        );
    }
    if (request.kind === "scroll_to_time") {
        return (
            <ScrollToTimePopover
                narrow={request.narrow}
                timestamp={request.timestamp}
                anchor={request.anchor}
                placement={request.placement}
                on_close={close_popover}
            />
        );
    }
    return (
        <UserCard
            user_id={request.user_id}
            anchor={request.anchor}
            placement={request.placement}
            on_close={close_popover}
        />
    );
}

export function PopoverLayer(): JSX.Element {
    // A new request draws a new popover, even of the same kind.
    const requests = (): PopoverRequest[] => {
        const request = open_popover();
        return request === undefined ? [] : [request];
    };
    return <For each={requests()}>{(request) => render_popover(request)}</For>;
}
