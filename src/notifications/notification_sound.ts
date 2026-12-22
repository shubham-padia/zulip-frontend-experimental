// The notification sound, as zulip/zulip's audible_notifications.ts
// plays it (Apache-2.0). The server serves the sounds.

export type NotificationSound = {
    // Loads the sound with this name, such as "zulip"; "none" has no
    // sound.
    set_sound: (name: string) => void;
    play: () => Promise<void>;
};

export function notification_sound_url(name: string, extension: "ogg" | "mp3"): string {
    return `/static/audio/notification_sounds/${encodeURIComponent(name)}.${extension}`;
}

export function create_notification_sound(
    audio: HTMLAudioElement = document.createElement("audio"),
): NotificationSound {
    audio.preload = "auto";
    let sound = "none";
    return {
        set_sound(name) {
            if (name === sound) {
                return;
            }
            sound = name;
            audio.replaceChildren();
            if (name === "none") {
                return;
            }
            for (const [extension, type] of [
                ["ogg", "audio/ogg"],
                ["mp3", "audio/mpeg"],
            ] as const) {
                const source = document.createElement("source");
                source.src = notification_sound_url(name, extension);
                source.type = type;
                audio.append(source);
            }
            // Load it now, so that the new sound plays, rather than
            // the old one.
            audio.load();
        },
        async play() {
            if (sound === "none") {
                return;
            }
            try {
                await audio.play();
            } catch (error) {
                // Such as when the browser allows sound only after the
                // user has interacted with the page.
                if (!(error instanceof DOMException)) {
                    throw error;
                }
            }
        },
    };
}
