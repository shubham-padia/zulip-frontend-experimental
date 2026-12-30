import {flush} from "solid-js";
import {afterEach, beforeEach, describe, expect, it, vi} from "vitest";

import {ReaderTimes} from "../../src/scheduled_messages/reader_times.tsx";
import {message_readers, reader_time} from "../../src/scheduled_messages/reader_times_data.ts";
import {SendLaterPages} from "../../src/scheduled_messages/schedule_options.tsx";
import {narrow_key} from "../../src/state/narrow_key.ts";
import type {AppState} from "../../src/state/types.ts";
import {make_app_state} from "../fixtures/app_state.ts";
import {type_time} from "../fixtures/date_time_picker.ts";
import {make_channel_message} from "../fixtures/example_message.ts";
import {make_user} from "../fixtures/example_user.ts";
import type {RenderedApp} from "../fixtures/render_with_app.tsx";
import {render_with_app} from "../fixtures/render_with_app.tsx";

let rendered: RenderedApp | undefined;

beforeEach(() => {
    vi.stubEnv("TZ", "UTC");
});

afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
    rendered?.dispose();
    rendered = undefined;
});

const priya = make_user({user_id: 20, full_name: "Priya", timezone: "Asia/Kolkata"});
const maya = make_user({user_id: 21, full_name: "Maya", timezone: "America/New_York"});
const no_zone = make_user({user_id: 22, full_name: "No zone"});
const bot = make_user({user_id: 23, full_name: "Bot", timezone: "UTC", is_bot: true});

function make_state(): AppState {
    const state = make_app_state();
    for (const user of [priya, maya, no_zone, bot]) {
        state.users[user.user_id] = user;
    }
    return state;
}

const names = (users: {full_name: string}[]): string[] => users.map((user) => user.full_name);

describe("message_readers", () => {
    it("has the others of a direct message whose time zones are known", () => {
        const state = make_state();
        const user_ids = [state.current_user_id, 20, 21, 22, 23];
        expect(names(message_readers({kind: "dm", user_ids}, state)).toSorted()).toEqual([
            "Maya",
            "Priya",
        ]);
    });

    it("has those who last wrote in a topic, the latest first", () => {
        const state = make_state();
        const recipient = {kind: "channel", channel_id: 9, topic: "lunch"} as const;
        expect(message_readers(recipient, state)).toEqual([]);
        for (const [index, sender_id] of [20, 21, 20, state.current_user_id].entries()) {
            state.messages[index + 1] = make_channel_message({id: index + 1, sender_id});
        }
        state.narrows[narrow_key({kind: "topic", channel_id: 9, topic: "lunch"})] = {
            message_ids: [1, 2, 3, 4],
            found_oldest: true,
            found_newest: true,
            loading: false,
            failed: false,
        };
        expect(names(message_readers(recipient, state))).toEqual(["Priya", "Maya"]);
        expect(message_readers({...recipient, channel_id: undefined}, state)).toEqual([]);
    });
});

describe("reader_time", () => {
    const at = (hour: number): Date => new Date(Date.UTC(2026, 11, 1, hour));

    it("says when it is late, and names another day", () => {
        expect(reader_time("Asia/Kolkata", at(9), true)).toEqual({text: "14:30", period: "day"});
        expect(reader_time("Asia/Kolkata", at(16), true)).toEqual({
            text: "21:30",
            period: "late_evening",
        });
        expect(reader_time("Asia/Kolkata", at(20), true)).toEqual({
            text: "Wed 01:30",
            period: "night",
        });
    });

    it("gives nothing for a time zone that the browser doesn't know", () => {
        expect(reader_time("Mars/Olympus", at(9), true)).toBeUndefined();
    });
});

describe("ReaderTimes", () => {
    it("shows each reader's time", () => {
        const time = new Date(Date.UTC(2026, 11, 1, 16, 0));
        rendered = render_with_app(
            () => <ReaderTimes recipient={{kind: "dm", user_ids: [20, 21]}} time={time} />,
            {state: make_state()},
        );
        flush();
        const rows = [...rendered.container.querySelectorAll("li")].map((row) =>
            [...row.querySelectorAll("span[class*=reader-times]")]
                .filter((part) => !part.classList.contains("reader-times-picture"))
                .map((part) => part.textContent.replaceAll("\u{202F}", " ")),
        );
        expect(rows).toEqual([
            ["Priya", "Late evening", "9:30 PM"],
            ["Maya", "11:00 AM"],
        ]);
    });

    it("follows the time in the form to choose one", () => {
        vi.useFakeTimers({toFake: ["Date"]});
        vi.setSystemTime(new Date(2027, 5, 1, 8));
        rendered = render_with_app(
            () => (
                <SendLaterPages
                    heading="Schedule message"
                    twenty_four_hour_time={false}
                    submit_label_at={(time) => time}
                    on_choose={vi.fn()}
                    reader_times={(time) => (
                        <ReaderTimes recipient={{kind: "dm", user_ids: [20]}} time={time()} />
                    )}
                />
            ),
            {state: make_state()},
        );
        const {container} = rendered;
        container.querySelector<HTMLElement>('[data-send-later-option="custom"]')!.click();
        flush();
        const shown_time = (): string | undefined =>
            container.querySelector("li")?.lastElementChild?.textContent.replace("\u{202F}", " ");
        expect(shown_time()).toMatch(/2:30 PM$/);
        type_time("10:00 AM");
        expect(shown_time()).toMatch(/3:30 PM$/);
    });

    it("takes no room without readers", () => {
        rendered = render_with_app(
            () => <ReaderTimes recipient={{kind: "dm", user_ids: [22]}} time={new Date()} />,
            {state: make_state()},
        );
        expect(rendered.container.querySelector("ul")).toBeNull();
    });
});
