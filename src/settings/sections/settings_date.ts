// The dates in settings lists, such as when a file was uploaded:
// "Today", "Yesterday", "Nov 29", or "Nov 29, 2024" in another year,
// as zulip/zulip's timerender.render_now (Apache-2.0).

import {format_recipient_date} from "../../message_feed/time_format.ts";

export function format_settings_date(timestamp: number, now: Date): string {
    return format_recipient_date(timestamp, now, false).text;
}
