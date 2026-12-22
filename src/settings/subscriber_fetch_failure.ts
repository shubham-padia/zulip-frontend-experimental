import {$t} from "../i18n.ts";

// As stream_pill.get_subscriber_fetch_failure_message: why the people
// that a channel's pill stands for cannot be added.
export function subscriber_fetch_failure(channel_name: string): string {
    return $t(
        {
            defaultMessage:
                "Failed to fetch subscribers of #{channel_name}. Remove the channel and try again.",
        },
        {channel_name},
    );
}
