// The browser tab's icon: the Zulip logo with the unread count and a
// dot for unread direct messages, as zulip/zulip's web/src/favicon.ts
// and web/templates/favicon.svg.hbs draw it (Apache-2.0).

import {createEffect, createMemo} from "solid-js";

import type {AppState} from "../state/types.ts";
import {notifiable_unread_count, shared_unread_counts} from "../state/unread_counts.ts";

const zulip_logo_path =
    "M688.52 150.67c0 33.91-15.23 64.04-38.44 82.31L424.79 434.17c-4.18 3.59-9.62-2.19-6.61-7.03l82.64-165.46c2.31-4.63-.69-10.33-5.44-10.33H174.86c-49.64 0-90.26-45.31-90.26-100.68 0-55.37 40.62-100.68 90.26-100.68h423.39c49.65 0 90.27 45.31 90.27 100.68zM174.86 723.13h423.39c49.64 0 90.26-45.31 90.26-100.68 0-55.37-40.62-100.68-90.26-100.68H277.73c-4.75 0-7.76-5.7-5.44-10.33l82.64-165.46c3.01-4.83-2.42-10.62-6.61-7.03L123.04 540.14c-23.21 18.27-38.44 48.4-38.44 82.31 0 55.37 40.62 100.68 90.26 100.68z";

// As the web app: 999, then 1K up to 999K, then 1M and so on.
export function format_favicon_count(count: number): string {
    if (count === 0) {
        return "";
    }
    const power = Math.floor(Math.log10(count) / 3);
    const suffix = ["", "K", "M", "G", "T"][power];
    return suffix === undefined ? "∞" : `${Math.floor(count / 1000 ** power)}${suffix}`;
}

export function favicon_svg(unread_count: number, has_unread_direct_messages: boolean): string {
    const count = format_favicon_count(unread_count);
    const size =
        count.length > 2
            ? 'font-size="9" textLength="14" lengthAdjust="spacingAndGlyphs"'
            : 'font-size="11"';
    const text = (outline: string): string =>
        `<text x="15" y="15" text-anchor="end" font-family="sans-serif" font-weight="bold" letter-spacing="-0.5" ${outline} ${size}>${count}</text>`;
    return [
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16">',
        '<linearGradient id="a" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#50adff"/><stop offset="1" stop-color="#7877fc"/></linearGradient>',
        `<path d="${zulip_logo_path}" fill="url(#a)" transform="translate(8 8) scale(0.023769201057729446) translate(-386.56 -386.56)"/>`,
        count === ""
            ? ""
            : text(
                  'fill="white" stroke="white" stroke-width="2" stroke-linejoin="round" opacity=".5"',
              ) + text(""),
        has_unread_direct_messages ? '<circle cx="14" cy="4" r="2" fill="#f00"/>' : "",
        "</svg>",
    ].join("");
}

// Keeps the tab's icon up to date with the unread counts. Must be
// called in a reactive owner, which removes the icon when disposed.
export function use_unread_favicon(state: AppState): void {
    const {counts, mentions} = shared_unread_counts(state);
    const notifiable_count = createMemo(() =>
        notifiable_unread_count(
            counts(),
            mentions(),
            state.user_settings.desktop_icon_count_display,
        ),
    );
    createEffect(
        () =>
            favicon_svg(
                // The same count as the tab's title.
                notifiable_count(),
                state.unread_direct_message_count > 0,
            ),
        (svg) => {
            const link = document.createElement("link");
            link.rel = "icon";
            link.type = "image/svg+xml";
            link.href = `data:image/svg+xml,${encodeURIComponent(svg)}`;
            document.head.append(link);
            return () => {
                link.remove();
            };
        },
    );
}
