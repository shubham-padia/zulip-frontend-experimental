// Announces short texts to screen readers, politely, from one hidden
// live region. Text that is not on screen, such as a new message in
// a feed the user is not reading, goes here; text that is on screen
// uses its own role="status" or role="alert".

import "./live_announcer.css";

import type {JSX} from "@solidjs/web";
import {For, createSignal, onCleanup} from "solid-js";

// The region keeps the last few texts, so that texts announced
// together, such as two messages in one event, are all read.
const KEPT_ANNOUNCEMENTS = 5;

type Announcement = {id: number; text: string};

let next_id = 0;
const [announcements, set_announcements] = createSignal<Announcement[]>([], {
    // The region clears them when it goes.
    ownedWrite: true,
});

export function announce(text: string): void {
    next_id += 1;
    const announcement = {id: next_id, text};
    set_announcements((current) => [...current, announcement].slice(-KEPT_ANNOUNCEMENTS));
}

export function LiveAnnouncer(): JSX.Element {
    // Nothing announced in a session is left for the next one.
    onCleanup(() => {
        set_announcements([]);
    });
    return (
        <div class="visually-hidden live-announcer" aria-live="polite">
            {/* Each text is a new node, even when it repeats one, so
                that screen readers read it. */}
            <For each={announcements()} keyed={(announcement) => announcement.id}>
                {(announcement) => <p class="live-announcer-text">{announcement().text}</p>}
            </For>
        </div>
    );
}
