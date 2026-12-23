import {$t} from "../i18n.ts";

// Why the people that a channel's pill stands for cannot be added.
export function get_subscriber_fetch_failure_message(channel_name: string): string {
    return $t(
        {
            defaultMessage:
                "Failed to fetch subscribers of #{channel_name}. Remove the channel and try again.",
        },
        {channel_name},
    );
}
