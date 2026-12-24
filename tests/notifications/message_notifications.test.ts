// @vitest-environment jsdom

import {describe, expect, it} from "vitest";

import {
    message_is_notifiable,
    notification_body,
    notification_key,
    notification_title,
    should_send_audible_notification,
    should_send_desktop_notification,
} from "../../src/notifications/message_notifications.ts";
import type {AppState} from "../../src/state/types.ts";
import type {UserSettings} from "../../src/state/user_settings.ts";
import {make_app_state} from "../fixtures/app_state.ts";
import {make_channel} from "../fixtures/example_channel.ts";
import {make_channel_message, make_direct_message} from "../fixtures/example_message.ts";
import {make_user} from "../fixtures/example_user.ts";
import {make_user_topics} from "../fixtures/example_user_topic.ts";

// Iago (11) is the current user; King Hamlet (8) sends.
function state_with(
    options: {settings?: Partial<UserSettings>; fields?: Partial<AppState>} = {},
): AppState {
    const state = make_app_state(options.fields);
    Object.assign(state.user_settings, options.settings);
    return state;
}

const dm = make_direct_message({id: 1});
const channel_message = make_channel_message({id: 2});

describe("message_is_notifiable", () => {
    it("allows direct messages and channel messages", () => {
        const state = state_with();
        expect(message_is_notifiable(state, dm)).toBe(true);
        expect(message_is_notifiable(state, channel_message)).toBe(true);
    });

    it("excludes the user's own messages and local echoes", () => {
        const state = state_with();
        expect(message_is_notifiable(state, make_direct_message({id: 1, sender_id: 11}))).toBe(
            false,
        );
        expect(
            message_is_notifiable(state, make_channel_message({id: 2, is_local_echo: true})),
        ).toBe(false);
    });

    it("excludes messages from muted users, even mentions", () => {
        const state = state_with({fields: {muted_users: {8: 1_764_000_000}}});
        expect(message_is_notifiable(state, dm)).toBe(false);
        expect(
            message_is_notifiable(
                state,
                make_channel_message({id: 2, is_mentioned: true, is_mentioned_directly: true}),
            ),
        ).toBe(false);
    });

    it("excludes muted topics, unless mentioned directly", () => {
        const state = state_with({fields: {user_topics: make_user_topics({9: {lunch: "muted"}})}});
        expect(message_is_notifiable(state, channel_message)).toBe(false);
        expect(message_is_notifiable(state, make_channel_message({id: 2, topic: "Lunch"}))).toBe(
            false,
        );
        expect(
            message_is_notifiable(
                state,
                make_channel_message({id: 2, is_mentioned: true, is_mentioned_directly: true}),
            ),
        ).toBe(true);
        // A wildcard mention does not override muting.
        expect(
            message_is_notifiable(
                state,
                make_channel_message({
                    id: 2,
                    is_mentioned: true,
                    is_stream_wildcard_mentioned: true,
                }),
            ),
        ).toBe(false);
    });

    describe("in a muted channel", () => {
        const muted = (fields: Partial<AppState["channels"][number]> = {}): AppState =>
            state_with({
                fields: {
                    channels: {
                        9: make_channel({stream_id: 9, name: "Denmark", is_muted: true, ...fields}),
                    },
                },
            });
        const wildcard = make_channel_message({
            id: 2,
            is_mentioned: true,
            is_stream_wildcard_mentioned: true,
        });

        it("excludes messages", () => {
            expect(message_is_notifiable(muted(), channel_message)).toBe(false);
        });

        it("allows unmuted and followed topics", () => {
            const state = muted();
            state.user_topics = make_user_topics({9: {lunch: "unmuted"}});
            expect(message_is_notifiable(state, channel_message)).toBe(true);
            state.user_topics = make_user_topics({9: {lunch: "followed"}});
            expect(message_is_notifiable(state, channel_message)).toBe(true);
        });

        it("allows direct mentions", () => {
            expect(
                message_is_notifiable(
                    muted(),
                    make_channel_message({id: 2, is_mentioned: true, is_mentioned_directly: true}),
                ),
            ).toBe(true);
        });

        it("allows wildcard mentions only if the channel asks for them", () => {
            expect(message_is_notifiable(muted(), wildcard)).toBe(false);
            expect(message_is_notifiable(muted({wildcard_mentions_notify: false}), wildcard)).toBe(
                false,
            );
            expect(message_is_notifiable(muted({wildcard_mentions_notify: true}), wildcard)).toBe(
                true,
            );
        });
    });
});

// The desktop and audible rules are the same, with their own
// settings.
const kinds = [
    {
        name: "desktop",
        should_send: should_send_desktop_notification,
        channel: "desktop_notifications",
        all_channels: "enable_stream_desktop_notifications",
        followed: "enable_followed_topic_desktop_notifications",
        enabled: "enable_desktop_notifications",
    },
    {
        name: "audible",
        should_send: should_send_audible_notification,
        channel: "audible_notifications",
        all_channels: "enable_stream_audible_notifications",
        followed: "enable_followed_topic_audible_notifications",
        enabled: "enable_sounds",
    },
] as const;

for (const kind of kinds) {
    describe(`should_send ${kind.name} notification`, () => {
        it("sends for direct messages if enabled", () => {
            expect(kind.should_send(state_with(), dm)).toBe(true);
            expect(kind.should_send(state_with({settings: {[kind.enabled]: false}}), dm)).toBe(
                false,
            );
        });

        it("does not send for plain channel messages by default", () => {
            expect(kind.should_send(state_with(), channel_message)).toBe(false);
        });

        it("sends for every message of a channel that asks for it", () => {
            const state = state_with({settings: {[kind.enabled]: false}});
            state.channels[9]![kind.channel] = true;
            expect(kind.should_send(state, channel_message)).toBe(true);
        });

        it("follows the setting for all channels unless the channel overrides it", () => {
            const state = state_with({settings: {[kind.all_channels]: true}});
            expect(kind.should_send(state, channel_message)).toBe(true);
            state.channels[9]![kind.channel] = false;
            expect(kind.should_send(state, channel_message)).toBe(false);
        });

        it("ignores channels the user is not subscribed to", () => {
            const state = state_with({settings: {[kind.all_channels]: true}});
            expect(kind.should_send(state, make_channel_message({id: 2, stream_id: 99}))).toBe(
                false,
            );
        });

        it("sends for followed topics if their setting is on", () => {
            const state = state_with({
                settings: {[kind.enabled]: false},
                fields: {user_topics: make_user_topics({9: {lunch: "followed"}})},
            });
            expect(kind.should_send(state, channel_message)).toBe(true);
            state.user_settings[kind.followed] = false;
            expect(kind.should_send(state, channel_message)).toBe(false);
        });

        it("sends for direct and group mentions, and alert words, if enabled", () => {
            const mention = make_channel_message({
                id: 2,
                is_mentioned: true,
                is_mentioned_directly: true,
            });
            const alert = make_channel_message({id: 3, has_alert_word: true});
            expect(kind.should_send(state_with(), mention)).toBe(true);
            expect(kind.should_send(state_with(), alert)).toBe(true);
            const disabled = state_with({settings: {[kind.enabled]: false}});
            expect(kind.should_send(disabled, mention)).toBe(false);
            expect(kind.should_send(disabled, alert)).toBe(false);
        });

        describe("wildcard mentions", () => {
            const wildcard = make_channel_message({
                id: 2,
                is_mentioned: true,
                is_topic_wildcard_mentioned: true,
            });

            it("follow wildcard_mentions_notify", () => {
                expect(kind.should_send(state_with(), wildcard)).toBe(true);
                const off = state_with({settings: {wildcard_mentions_notify: false}});
                expect(kind.should_send(off, wildcard)).toBe(false);
                off.channels[9]!.wildcard_mentions_notify = true;
                expect(kind.should_send(off, wildcard)).toBe(true);
                const on = state_with();
                on.channels[9]!.wildcard_mentions_notify = false;
                expect(kind.should_send(on, wildcard)).toBe(false);
            });

            it("follow the followed topic setting in followed topics", () => {
                const state = state_with({
                    settings: {wildcard_mentions_notify: false, [kind.followed]: false},
                    fields: {user_topics: make_user_topics({9: {lunch: "followed"}})},
                });
                expect(kind.should_send(state, wildcard)).toBe(true);
                state.user_settings.enable_followed_topic_wildcard_mentions_notify = false;
                expect(kind.should_send(state, wildcard)).toBe(false);
            });

            it("need the setting for personal mentions", () => {
                const state = state_with({settings: {[kind.enabled]: false}});
                expect(kind.should_send(state, wildcard)).toBe(false);
            });
        });
    });
}

describe("should_send_audible_notification", () => {
    it("never sends with the sound none", () => {
        const state = state_with({settings: {notification_sound: "none"}});
        state.channels[9]!.audible_notifications = true;
        expect(should_send_audible_notification(state, dm)).toBe(false);
        expect(should_send_audible_notification(state, channel_message)).toBe(false);
    });
});

describe("notification_key", () => {
    it("is one for each direct message conversation", () => {
        const state = state_with();
        expect(notification_key(state, make_direct_message({id: 1, recipient_ids: [8, 11]}))).toBe(
            "dm:8",
        );
        expect(
            notification_key(
                state,
                make_direct_message({id: 1, sender_id: 12, recipient_ids: [8, 11, 12]}),
            ),
        ).toBe("dm:8,12");
    });

    it("is one for each sender in a topic", () => {
        expect(notification_key(state_with(), channel_message)).toBe("channel:8:9:lunch");
    });
});

describe("notification_title", () => {
    it("names the sender and the topic of a channel message", () => {
        const state = state_with();
        expect(notification_title(state, channel_message, 1)).toBe(
            "King Hamlet (#Denmark > lunch)",
        );
        expect(notification_title(state, make_channel_message({id: 2, topic: ""}), 1)).toBe(
            "King Hamlet (#Denmark > general chat)",
        );
    });

    it("counts the messages it replaces", () => {
        expect(notification_title(state_with(), dm, 3)).toBe(
            "3 messages from King Hamlet (to you)",
        );
    });

    it("names the other participants of a group", () => {
        const state = state_with({
            fields: {
                users: {
                    ...make_app_state().users,
                    13: make_user({user_id: 13, full_name: "Cordelia"}),
                    14: make_user({user_id: 14, full_name: "Desdemona, with a very long name"}),
                },
            },
        });
        expect(
            notification_title(state, make_direct_message({id: 1, recipient_ids: [8, 11, 13]}), 1),
        ).toBe("King Hamlet (to you and Cordelia)");
        // Too long to list, so counted.
        expect(
            notification_title(
                state,
                make_direct_message({id: 1, recipient_ids: [8, 11, 13, 14]}),
                1,
            ),
        ).toBe("King Hamlet (to you and 2 more)");
    });
});

describe("notification_body", () => {
    const body = (content: string, fields: Partial<UserSettings> = {}): string =>
        notification_body(state_with({settings: fields}), make_channel_message({id: 2, content}));

    it("is the message's text", () => {
        expect(body("<p>Hello <strong>there</strong></p>")).toBe("Hello there");
    });

    it("shows emoji as Unicode, and custom emoji by name", () => {
        expect(
            body(
                '<p><span aria-label="thumbs up" class="emoji emoji-1f44d" role="img" title="thumbs up">:thumbs_up:</span> <img alt=":zulip:" class="emoji" src="/x.png"></p>',
            ),
        ).toBe("👍 :zulip:");
    });

    it("shows math as LaTeX", () => {
        expect(
            body(
                '<p><span class="katex"><span class="katex-mathml"><math><semantics><mi>x</mi><annotation encoding="application/x-tex">x^2</annotation></semantics></math></span></span></p>',
            ),
        ).toBe("$$x^2$$");
    });

    it("collapses quotes, unless there is nothing else", () => {
        expect(
            body(
                '<p><span class="user-mention">@Iago</span> <a href="#narrow/channel/9-Denmark/topic/lunch/near/5">said</a>:</p><blockquote><p>old</p></blockquote><blockquote><p>older</p></blockquote><p>new</p>',
            ),
        ).toBe("[…]new");
        expect(body("<blockquote><p>old</p></blockquote>")).toBe("old");
    });

    it("hides spoilers", () => {
        expect(
            body(
                '<div class="spoiler-block"><div class="spoiler-header"><p>Plot</p></div><div class="spoiler-content"><p>secret</p></div></div>',
            ),
        ).toBe("Plot (…)");
        expect(
            body(
                '<div class="spoiler-block"><div class="spoiler-header"></div><div class="spoiler-content"><p>secret</p></div></div>',
            ),
        ).toBe("(…)");
    });

    it("names an attached file without text", () => {
        expect(body('<p><a href="/user_uploads/2/ab/file.pdf"></a></p>')).toBe("(attached file)");
        expect(
            body('<div class="message_inline_image"><a href="https://x.test/a.png"></a></div>'),
        ).toBe("(attached file)");
    });

    it("names the sender of a /me message", () => {
        expect(
            notification_body(
                state_with(),
                make_channel_message({id: 2, content: "<p>/me waves</p>", is_me_message: true}),
            ),
        ).toBe("King Hamlet waves");
    });

    it("hides direct message content unless the setting shows it", () => {
        const content = make_direct_message({id: 1, content: "<p>secret</p>"});
        expect(notification_body(state_with(), content)).toBe("secret");
        expect(
            notification_body(
                state_with({settings: {pm_content_in_desktop_notifications: false}}),
                content,
            ),
        ).toBe("New direct message from King Hamlet");
    });
});
