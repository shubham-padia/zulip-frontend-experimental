// What a channel's row says on a phone.

import type {JSX} from "@solidjs/web";
import {Show, createMemo} from "solid-js";

import {$t} from "../i18n.ts";
import {BellOffLineIcon, PinIcon} from "../icons.tsx";
import type {RecentTopic} from "../recent_view/recent_view_data.ts";
import type {Channel} from "../state/types.ts";
import type {CountDisplay} from "../state/unread_counts.ts";

import type {PhoneChannelList} from "./phone_channel_list.ts";
import {PhoneRowText} from "./phone_row.tsx";
import {CountMarks} from "./sidebar_row_parts.tsx";

export function PhoneChannelText(props: {
    channel: Channel;
    display: CountDisplay;
    list: PhoneChannelList;
}): JSX.Element {
    const latest = createMemo((): RecentTopic | undefined =>
        props.list.latest(props.channel.stream_id),
    );
    const detail = createMemo((): string | undefined => {
        const topic = latest();
        return topic && props.list.latest_text(topic);
    });
    return (
        <PhoneRowText
            name={props.channel.name}
            timestamp={latest()?.last_timestamp}
            today={props.list.today()}
            detail={detail()}
            marks={
                <>
                    <Show when={props.channel.pin_to_top}>
                        <PinIcon class="channel-pinned-icon" />
                        <span class="visually-hidden">{$t({defaultMessage: "Pinned"})}</span>
                    </Show>
                    <Show when={props.channel.is_muted}>
                        <BellOffLineIcon class="channel-muted-icon" />
                        <span class="visually-hidden">{$t({defaultMessage: "Muted"})}</span>
                    </Show>
                    <CountMarks display={props.display} />
                </>
            }
        />
    );
}
