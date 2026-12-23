// @vitest-environment jsdom

import {describe, expect, it, vi} from "vitest";

import {create_notification_sound} from "../../src/notifications/notification_sound.ts";

function make_audio(play: () => Promise<void>): {
    audio: HTMLAudioElement;
    play: ReturnType<typeof vi.fn>;
    load: ReturnType<typeof vi.fn>;
} {
    const audio = document.createElement("audio");
    const play_mock = vi.fn(play);
    const load_mock = vi.fn();
    audio.play = play_mock;
    audio.load = load_mock;
    return {audio, play: play_mock, load: load_mock};
}

const resolves = async (): Promise<void> => {
    await Promise.resolve();
};

describe("create_notification_sound", () => {
    it("loads the server's sound files and plays them", async () => {
        const {audio, play, load} = make_audio(resolves);
        const sound = create_notification_sound(audio);
        sound.set_sound("ding");
        const sources = [...audio.querySelectorAll("source")].map((source) => [
            source.getAttribute("src"),
            source.type,
        ]);
        expect(sources).toEqual([
            ["/static/audio/notification_sounds/ding.ogg", "audio/ogg"],
            ["/static/audio/notification_sounds/ding.mp3", "audio/mpeg"],
        ]);
        expect(load).toHaveBeenCalledTimes(1);
        // The same sound again needs no new load.
        sound.set_sound("ding");
        expect(load).toHaveBeenCalledTimes(1);
        await sound.play();
        expect(play).toHaveBeenCalledTimes(1);
    });

    it("plays nothing for none", async () => {
        const {audio, play} = make_audio(resolves);
        const sound = create_notification_sound(audio);
        await sound.play();
        sound.set_sound("ding");
        sound.set_sound("none");
        expect(audio.querySelectorAll("source")).toHaveLength(0);
        await sound.play();
        expect(play).not.toHaveBeenCalled();
    });

    it("ignores a browser that refuses to play", async () => {
        const {audio} = make_audio(async () => {
            await Promise.resolve();
            throw new DOMException("No", "NotAllowedError");
        });
        const sound = create_notification_sound(audio);
        sound.set_sound("zulip");
        await expect(sound.play()).resolves.toBeUndefined();
    });

    it("rethrows other errors", async () => {
        const {audio} = make_audio(async () => {
            await Promise.resolve();
            throw new RangeError("odd");
        });
        const sound = create_notification_sound(audio);
        sound.set_sound("zulip");
        await expect(sound.play()).rejects.toThrow(RangeError);
    });
});
