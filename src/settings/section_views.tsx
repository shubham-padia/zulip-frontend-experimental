// The view of each settings section, keyed by "<tab>/<section key>",
// as in settings_sections.ts. A section without a view shows a
// placeholder.

import type {JSX} from "@solidjs/web";

import {ChannelFoldersSection} from "./sections/channel_folders.tsx";
import {DefaultChannelsSettings} from "./sections/default_channels.tsx";
import {EmojiSettings} from "./sections/emoji_settings.tsx";
import {LinkifierSettings} from "./sections/linkifier_settings.tsx";
import {PlaygroundSettings} from "./sections/playground_settings.tsx";

export const settings_section_views: Record<string, (() => JSX.Element) | undefined> = {
    "organization/emoji-settings": EmojiSettings,
    "organization/channel-folders": ChannelFoldersSection,
    "organization/default-channels-list": DefaultChannelsSettings,
    "organization/linkifier-settings": LinkifierSettings,
    "organization/playground-settings": PlaygroundSettings,
};
