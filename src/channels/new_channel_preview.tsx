// How a new channel will look: among the user's channels in the left
// sidebar, and at the top of its own page. It repeats the form, so
// screen readers skip it.

import type {JSX} from "@solidjs/web";
import {For, Show, createMemo} from "solid-js";

import {$t} from "../i18n.ts";
import {ChannelIcon} from "../icons.tsx";
import {use_app} from "../state/app_context.ts";
import type {ChannelInfo} from "../state/types.ts";
import {strcmp} from "../util.ts";

import type {ChannelPrivacy} from "./channel_permissions.ts";
import {privacy_description} from "./channel_privacy_names.ts";
import {ChannelTile} from "./channel_tile.tsx";
import {subscriber_count_text} from "./subscriber_count.tsx";

// How many of the folder's channels to show on each side of the new one.
const NEIGHBOR_COUNT = 1;

type PreviewRow = {
    name: string;
    channel: Pick<ChannelInfo, "stream_id" | "invite_only" | "is_web_public">;
    is_new: boolean;
};

export function NewChannelPreview(props: {
    name: string;
    description: string;
    privacy: ChannelPrivacy;
    folder_id: number | null;
    subscriber_count: number;
}): JSX.Element {
    const {state} = use_app();
    const channel = (): PreviewRow["channel"] => ({
        // No channel's, for a color of no channel.
        stream_id: -1,
        invite_only: props.privacy === "private",
        is_web_public: props.privacy === "web_public",
    });
    const name = (): string =>
        props.name.trim() === "" ? $t({defaultMessage: "Channel name"}) : props.name.trim();
    const folder_name = (): string =>
        state.channel_folders[props.folder_id ?? -1]?.name ?? $t({defaultMessage: "Other"});
    const others = createMemo((): PreviewRow[] =>
        Object.values(state.channels)
            .filter((other) => other.folder_id === props.folder_id && !other.is_archived)
            .map((other) => ({name: other.name, channel: other, is_new: false}))
            .toSorted((a, b) => strcmp(a.name, b.name)),
    );
    const rows = createMemo((): PreviewRow[] => {
        const after = others().findIndex((other) => strcmp(other.name, name()) > 0);
        const index = after === -1 ? others().length : after;
        return [
            ...others().slice(Math.max(0, index - NEIGHBOR_COUNT), index),
            {name: name(), channel: channel(), is_new: true},
            ...others().slice(index, index + NEIGHBOR_COUNT),
        ];
    });
    return (
        <aside class="new-channel-preview" aria-hidden="true">
            <p class="new-channel-preview-label">{$t({defaultMessage: "In the sidebar"})}</p>
            <div class="new-channel-preview-sidebar">
                <p class="new-channel-preview-folder">{folder_name()}</p>
                <For each={rows()}>
                    {(row) => (
                        <p class={{"new-channel-preview-row": true, "is-new": row.is_new}}>
                            <ChannelIcon class="new-channel-preview-icon" channel={row.channel} />
                            <span dir="auto" class="new-channel-preview-row-name">
                                {row.name}
                            </span>
                        </p>
                    )}
                </For>
            </div>
            <p class="new-channel-preview-label">{$t({defaultMessage: "Its first page"})}</p>
            <div class="new-channel-preview-page">
                <ChannelTile channel={channel()} class="new-channel-preview-tile" />
                <p dir="auto" class="new-channel-preview-name">
                    {name()}
                </p>
                <Show when={props.description.trim()}>
                    {(description) => (
                        <p dir="auto" class="new-channel-preview-description">
                            {description()}
                        </p>
                    )}
                </Show>
                <p class="new-channel-preview-facts">
                    {subscriber_count_text(props.subscriber_count)}
                    <br />
                    {privacy_description(props.privacy)}
                </p>
            </div>
        </aside>
    );
}
