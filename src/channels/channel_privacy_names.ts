// The web app's names and descriptions for who can access a channel.

import {$t} from "../i18n.ts";

import type {ChannelPrivacy} from "./channel_permissions.ts";

export function privacy_label(privacy: ChannelPrivacy): string {
    switch (privacy) {
        case "web_public":
            return $t({defaultMessage: "Web-public"});
        case "public":
            return $t({defaultMessage: "Public"});
    }
    return $t({defaultMessage: "Private"});
}

export function privacy_description(privacy: ChannelPrivacy): string {
    switch (privacy) {
        case "web_public":
            return $t({defaultMessage: "Anyone on the internet can view"});
        case "public":
            return $t({defaultMessage: "Everyone except guests can view and join"});
    }
    return $t({defaultMessage: "Requires permission to view and join"});
}
