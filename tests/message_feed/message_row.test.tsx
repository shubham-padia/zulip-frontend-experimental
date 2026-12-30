import type {JSX} from "@solidjs/web";
import {flush} from "solid-js";
import {afterEach, describe, expect, it, vi} from "vitest";

import {
    MessageRow,
    avatar_url,
    status_message_content,
} from "../../src/message_feed/message_row.tsx";
import {format_message_time} from "../../src/message_feed/time_format.ts";
import {close_popover, open_popover} from "../../src/popovers/popover_state.ts";
import {use_app} from "../../src/state/app_context.ts";
import type {ChannelMessage, Message} from "../../src/state/types.ts";
import {make_app_state} from "../fixtures/app_state.ts";
import {text_with_emoji} from "../fixtures/emoji_text.ts";
import {make_channel_message} from "../fixtures/example_message.ts";
import {make_user} from "../fixtures/example_user.ts";
import {render_with_app} from "../fixtures/render_with_app.tsx";

afterEach(() => {
    document.body.replaceChildren();
});

function render_row(
    message: Message,
    include_sender = true,
    twenty_four_hour_time = false,
): ReturnType<typeof render_with_app> {
    function Row(): JSX.Element {
        const {state} = use_app();
        return <MessageRow message={state.messages[message.id]!} include_sender={include_sender} />;
    }
    return render_with_app(() => <Row />, {
        state: {
            ...make_app_state(),
            messages: {[message.id]: message},
            user_settings: {
                ...make_app_state().user_settings,
                twenty_four_hour_time,
            },
        },
    });
}

describe("avatar_url", () => {
    it("prefers the message's, then the sender's, then the server's fallback", () => {
        const message = make_channel_message({id: 1, sender_id: 8});
        const sender = make_user({user_id: 8, avatar_url: "/user_avatars/2/hamlet.png"});
        expect(avatar_url({...message, avatar_url: "/a.png"}, sender)).toBe("/a.png");
        expect(avatar_url(message, sender)).toBe("/user_avatars/2/hamlet.png");
        expect(avatar_url(message, undefined)).toBe("/avatar/8");
    });
});

it("shows the sender, time and content on the first message of a run", () => {
    const message = make_channel_message({id: 1, content: "<p>Hello</p>"});
    const app = render_row(message);
    const row = app.container.querySelector(".message-row")!;
    expect(row.classList.contains("message-row-includes-sender")).toBe(true);
    expect(row.querySelector(".message-avatar")!.getAttribute("src")).toBe("/avatar/8");
    expect(row.querySelector(".message-sender-name")!.textContent).toBe("King Hamlet");
    expect(row.querySelector(".message-time")!.textContent).toBe(
        format_message_time(message.timestamp, false),
    );
    expect(row.querySelector(".message-body")!.textContent).toBe("Hello");
    expect(row.querySelector(".message-edited-notice")).toBeNull();
    app.dispose();
});

it("shows the time in 24-hour time when the user prefers it", () => {
    const timestamp = new Date(2026, 6, 27, 13, 5).getTime() / 1000;
    const app = render_row(make_channel_message({id: 1, timestamp}), true, true);
    const time = app.container.querySelector(".message-time")!;
    expect(time.textContent).toBe("13:05");
    expect(time.getAttribute("data-tooltip")).toMatch(/^7\/27\/2026 at 13:05:00 /);
    app.dispose();
});

it("links the time to the message, with its tooltip, except while it is sent", () => {
    const app = render_row(make_channel_message({id: 30}));
    const time = (): Element => app.container.querySelector(".message-time")!;
    expect(time().tagName).toBe("A");
    expect(time().getAttribute("href")).toMatch(/^#narrow\/channel\/.+\/topic\/.+\/near\/30$/);
    expect(time().querySelector("time")!.getAttribute("datetime")).not.toBeNull();
    app.update((draft) => {
        draft.messages[30]!.is_local_echo = true;
    });
    expect(time().hasAttribute("href")).toBe(false);
    expect(time().hasAttribute("data-tooltip")).toBe(false);
    app.dispose();
});

it("opens the sender's card from the keyboard", () => {
    const app = render_row(make_channel_message({id: 1, sender_id: 8}));
    const name = app.container.querySelector<HTMLElement>(".message-sender-name")!;
    expect(name.getAttribute("role")).toBe("button");
    expect(name.tabIndex).toBe(0);
    name.dispatchEvent(new KeyboardEvent("keydown", {key: "Enter", bubbles: true}));
    flush();
    expect(open_popover()).toMatchObject({kind: "user_card", user_id: 8, message_id: 1});
    close_popover();
    app.dispose();
});

it("uses the message's sender name for a sender it does not know", () => {
    const app = render_row(make_channel_message({id: 1, sender_id: 99, sender_full_name: "Ghost"}));
    expect(app.container.querySelector(".message-sender-name")!.textContent).toBe("Ghost");
    app.dispose();
});

it("shows the sender's status emoji after the name, live, but not on a /me message", () => {
    const app = render_row(make_channel_message({id: 1}));
    expect(app.container.querySelector(".user-status-emoji")).toBeNull();
    app.update((draft) => {
        draft.user_status_emoji[8] = {
            emoji_name: "palm_tree",
            emoji_code: "1f334",
            reaction_type: "unicode_emoji",
        };
    });
    const emoji = app.container.querySelector(":scope .message-sender .user-status-emoji")!;
    expect(text_with_emoji(emoji)).toBe("🌴");
    expect(emoji.getAttribute("data-tooltip")).toBe(":palm_tree:");
    app.update((draft) => {
        draft.messages[1]!.content = "<p>/me waves</p>";
        draft.messages[1]!.is_me_message = true;
    });
    expect(app.container.querySelector(".user-status-emoji")).toBeNull();
    app.dispose();
});

it("marks a guest sender where the organization asks for it, live", () => {
    const app = render_row(make_channel_message({id: 1}));
    const label = (): string | undefined =>
        app.container.querySelector(":scope .message-sender .person-label")?.textContent;
    expect(label()).toBeUndefined();
    app.update((draft) => {
        draft.users[8]!.is_guest = true;
    });
    expect(label()).toBe("Guest");
    app.update((draft) => {
        draft.realm.realm_enable_guest_user_indicator = false;
    });
    expect(label()).toBeUndefined();
    app.dispose();
});

it("labels a bot sender, but not a muted one", () => {
    const app = render_row(make_channel_message({id: 1}));
    const label = (): string | undefined =>
        app.container.querySelector(":scope .message-sender .person-label")?.textContent;
    expect(label()).toBeUndefined();
    app.update((draft) => {
        draft.users[8]!.is_bot = true;
    });
    expect(label()).toBe("Bot");
    app.update((draft) => {
        draft.muted_users[8] = 1_764_000_000;
    });
    expect(label()).toBeUndefined();
    app.dispose();
});

it("fades a deactivated sender's avatar, live", () => {
    const app = render_row(make_channel_message({id: 1}));
    const avatar = (): Element => app.container.querySelector(".message-avatar")!;
    expect(avatar().classList.contains("message-avatar-deactivated")).toBe(false);
    app.update((draft) => {
        draft.users[8]!.is_active = false;
    });
    expect(avatar().classList.contains("message-avatar-deactivated")).toBe(true);
    const badge = app.container.querySelector(".message-avatar-deactivated-badge")!;
    expect(badge.getAttribute("aria-label")).toBe("This user has been deactivated.");
    expect(badge.querySelector("svg.zulip-icon-deactivated-circle")).not.toBeNull();
    app.update((draft) => {
        draft.users[8]!.is_active = true;
    });
    expect(app.container.querySelector(".message-avatar-deactivated-badge")).toBeNull();
    app.dispose();
});

it("leaves out the sender on later messages of a run", () => {
    const app = render_row(make_channel_message({id: 1}), false);
    const row = app.container.querySelector(".message-row")!;
    expect(row.classList.contains("message-row-includes-sender")).toBe(false);
    expect(row.querySelector(".message-avatar")).toBeNull();
    const time = row.querySelector(":scope .message-left-column .message-time")!;
    expect(time.textContent).toMatch(/^\d{1,2}:\d{2}$/);
    expect(time.getAttribute("aria-label")).toMatch(/^\d{1,2}:\d{2}\s[AP]M$/);
    app.dispose();
});

it("marks edited messages, beside the sender or in the left column", () => {
    const edited = make_channel_message({id: 1, last_edit_timestamp: 1_764_500_100});
    const with_sender = render_row(edited);
    expect(
        with_sender.container
            .querySelector(".message-sender")!
            .querySelector(".message-edited-notice")!.textContent,
    ).toBe("Edited");
    with_sender.dispose();

    const without_sender = render_row(edited, false);
    expect(
        without_sender.container
            .querySelector(".message-left-column")!
            .querySelector(".message-edited-notice"),
    ).not.toBeNull();
    without_sender.dispose();
});

it("marks moved messages, and opens the history where allowed", () => {
    const moved = render_row(make_channel_message({id: 1, last_moved_timestamp: 1_764_500_100}));
    const notice = moved.container
        .querySelector(".message-sender")!
        .querySelector(".message-edited-notice")!;
    expect(notice.textContent).toBe("Moved");
    expect(notice.tagName).toBe("BUTTON");
    moved.update((draft) => {
        draft.realm.realm_message_edit_history_visibility_policy = "none";
    });
    expect(moved.container.querySelector(".message-edited-notice")!.tagName).toBe("SPAN");
    moved.dispose();
});

it("fades a message in after an edit, and not when it first shows", () => {
    const app = render_row(make_channel_message({id: 1, last_edit_timestamp: 1_764_500_100}));
    const row = app.container.querySelector(".message-row")!;
    expect(row.classList.contains("message-row-just-edited")).toBe(false);
    app.update((state) => {
        state.messages[1]!.last_edit_timestamp = 1_764_500_200;
    });
    expect(row.classList.contains("message-row-just-edited")).toBe(true);

    function end_animation(name: string): void {
        const event = new Event("animationend", {bubbles: true});
        Object.defineProperty(event, "animationName", {value: name});
        row.querySelector(".message-body")!.dispatchEvent(event);
        flush();
    }
    end_animation("reaction-pop");
    expect(row.classList.contains("message-row-just-edited")).toBe(true);
    end_animation("message-just-edited");
    expect(row.classList.contains("message-row-just-edited")).toBe(false);
    app.dispose();
});

it("shows a local echo as pending until the server confirms it", () => {
    const app = render_row(make_channel_message({id: 1.01, is_local_echo: true}));
    const row = app.container.querySelector(".message-row")!;
    expect(row.classList.contains("message-row-sending")).toBe(true);
    app.update((state) => {
        state.messages[1.01]!.is_local_echo = false;
    });
    expect(row.classList.contains("message-row-sending")).toBe(false);
    app.dispose();
});

it("says that a message is being sent, unless it is sent at once", () => {
    vi.useFakeTimers();
    const app = render_row(make_channel_message({id: 1.01, is_local_echo: true}));
    const row = app.container.querySelector(".message-row")!;
    vi.advanceTimersByTime(999);
    flush();
    expect(row.querySelector(".message-sending-notice")).toBeNull();
    vi.advanceTimersByTime(1);
    flush();
    const notice = row.querySelector(".message-sending-notice")!;
    expect(notice.textContent).toBe("Sending…");
    expect(notice.getAttribute("data-tooltip")).toBe(
        "This message will remain saved in your drafts until it is successfully sent.",
    );
    app.update((state) => {
        state.messages[1.01]!.failed_request = true;
    });
    expect(row.querySelector(".message-sending-notice")).toBeNull();
    app.dispose();

    const without_sender = render_row(make_channel_message({id: 1.01, is_local_echo: true}), false);
    vi.advanceTimersByTime(1000);
    flush();
    const spinner = without_sender.container.querySelector(
        ":scope .message-left-column .message-sending-notice",
    )!;
    expect(spinner.textContent).toBe("");
    expect(spinner.getAttribute("aria-label")).toBe("Sending…");
    without_sender.dispose();
    vi.useRealTimers();
});

it("marks unread messages until they are read", () => {
    const app = render_row(make_channel_message({id: 1}));
    const row = app.container.querySelector(".message-row")!;
    expect(row.classList.contains("message-row-unread")).toBe(false);
    app.update((state) => {
        state.unread_message_ids[1] = true;
    });
    expect(row.classList.contains("message-row-unread")).toBe(true);
    app.update((state) => {
        Reflect.deleteProperty(state.unread_message_ids, 1);
    });
    expect(row.classList.contains("message-row-unread")).toBe(false);
    app.dispose();
});

it("offers to retry or dismiss a message that failed to send", async () => {
    const app = render_row(
        make_channel_message({id: 1.01, is_local_echo: true, failed_request: true}),
    );
    const row = app.container.querySelector(".message-row")!;
    expect(row.classList.contains("message-row-failed")).toBe(true);
    const retry = row.querySelector<HTMLButtonElement>(".message-retry-button")!;
    expect(retry.textContent).toBe("Retry");
    retry.click();
    const dismiss = row.querySelector<HTMLButtonElement>(".message-dismiss-button")!;
    expect(dismiss.dataset["tooltipNote"]).toBe("This content remains saved in your drafts.");
    dismiss.click();
    expect(app.actions.calls).toEqual([
        ["resend_message", 1.01],
        ["dismiss_failed_message", 1.01],
    ]);
    app.update((state) => {
        state.messages[1.01]!.failed_request = false;
    });
    expect(row.querySelector(".message-failed-controls")).toBeNull();
    app.dispose();
    await Promise.resolve();
});

it("stays quiet when a retry fails again", async () => {
    const app = render_with_app(
        () => (
            <MessageRow
                message={make_channel_message({id: 2.01, failed_request: true})}
                include_sender
            />
        ),
        {
            actions: {
                async resend_message() {
                    await Promise.resolve();
                    throw new Error("offline");
                },
            },
        },
    );
    app.container.querySelector<HTMLButtonElement>(".message-retry-button")!.click();
    await new Promise((resolve) => {
        setTimeout(resolve, 0);
    });
    expect(app.container.querySelector(".message-failed-controls")).not.toBeNull();
    app.dispose();
});

describe("status_message_content", () => {
    it("removes /me and the first paragraph's tags", () => {
        expect(status_message_content("<p>/me is <em>happy</em></p>\n<p>More</p>")).toBe(
            "is <em>happy</em>\n<p>More</p>",
        );
    });

    it("leaves other content alone", () => {
        expect(status_message_content("<p>Hello</p>")).toBeUndefined();
        expect(status_message_content("<p>/me broken")).toBeUndefined();
    });
});

it("shows a /me message as a status after the sender's name", () => {
    const message = make_channel_message({
        id: 1,
        content: "<p>/me waves</p>",
        is_me_message: true,
        last_edit_timestamp: 1_764_500_100,
    });
    const app = render_row(message);
    const row = app.container.querySelector(".message-row")!;
    expect(row.classList.contains("message-row-status")).toBe(true);
    expect(row.querySelector(".message-sender")!.textContent).toBe("King HamletwavesEdited");
    expect(row.querySelector(":scope > .message-time")!.textContent).toBe(
        format_message_time(message.timestamp, false),
    );
    expect(row.querySelector(".message-body")!.textContent).toBe("");
    app.dispose();
});

describe("reactions first", () => {
    const thumbs_up = {
        emoji_name: "+1",
        emoji_code: "1f44d",
        reaction_type: "unicode_emoji",
        user_id: 8,
    } as const;
    const tada = {...thumbs_up, emoji_name: "tada", emoji_code: "1f389"} as const;

    function render_reactions_first(
        message: Partial<ChannelMessage>,
        emojiset = "google",
    ): ReturnType<typeof render_with_app> {
        function Row(): JSX.Element {
            const {state} = use_app();
            return <MessageRow message={state.messages[1]!} include_sender reactions_first />;
        }
        const state = make_app_state();
        return render_with_app(() => <Row />, {
            state: {
                ...state,
                messages: {1: {...make_channel_message({id: 1, sender_id: 11}), ...message}},
                user_settings: {...state.user_settings, emojiset},
            },
        });
    }

    it("shows the emoji and who reacted in place of the sender", () => {
        const app = render_reactions_first({reactions: [thumbs_up]});
        const row = app.container.querySelector(".message-row")!;
        expect(row.querySelector(".message-avatar")).toBeNull();
        expect(row.querySelector(".message-sender")!.textContent).toBe(
            "King Hamlet reacted to your message",
        );
        const emoji = row.querySelectorAll(".reactions-lead-emoji-item");
        expect([...emoji].map((element) => element.getAttribute("aria-label"))).toEqual([
            "King Hamlet reacted with :+1:",
        ]);
        expect(row.querySelector(":scope > .message-time")).not.toBeNull();
        expect(row.querySelector(".message-reaction")).toBeNull();
        app.dispose();
    });

    it("keeps the pills of several emoji, and follows changes", () => {
        const app = render_reactions_first({
            reactions: [thumbs_up, tada, {...tada, emoji_name: "heart", emoji_code: "2764"}],
        });
        const count = (selector: string): number => app.container.querySelectorAll(selector).length;
        expect(count(".reactions-lead-emoji-item")).toBe(2);
        expect(count(".message-reaction")).toBe(3);
        app.update((draft) => {
            draft.messages[1]!.reactions = [];
        });
        expect(count(".reactions-lead-emoji-item")).toBe(0);
        expect(count(".message-avatar")).toBe(1);
        app.dispose();
    });

    it("leaves /me messages and emoji as text alone", () => {
        const status = render_reactions_first({
            reactions: [thumbs_up],
            is_me_message: true,
            content: "<p>/me waves</p>",
        });
        expect(status.container.querySelector(".message-row-status")).not.toBeNull();
        expect(status.container.querySelector(".message-sender-name")).not.toBeNull();
        status.dispose();

        const as_text = render_reactions_first({reactions: [thumbs_up]}, "text");
        expect(as_text.container.querySelector(".message-sender-name")).not.toBeNull();
        expect(as_text.container.querySelector(".message-reaction")).not.toBeNull();
        as_text.dispose();
    });
});
