import {flush} from "solid-js";
import {afterEach, beforeEach, describe, expect, it, vi} from "vitest";

import {ComposeBox} from "../../src/compose/compose_box.tsx";
import {
    forward_messages,
    get_unused_fence,
    quote_content,
    quote_messages,
    reply_mentioning,
    reply_options,
    sender_mention,
} from "../../src/compose/compose_reply.ts";
import {compose_controller} from "../../src/compose/compose_state.ts";
import type {Narrow} from "../../src/narrow_url.ts";
import type {Message} from "../../src/state/types.ts";
import {make_app_state} from "../fixtures/app_state.ts";
import {make_channel_message, make_direct_message} from "../fixtures/example_message.ts";
import {stub_popover_api} from "../fixtures/popover.ts";
import {render_with_app} from "../fixtures/render_with_app.tsx";

const channel_message = make_channel_message({id: 30, sender_id: 8, stream_id: 9, topic: "lunch"});

beforeEach(() => {
    Element.prototype.scrollIntoView = vi.fn();
    stub_popover_api();
    Object.defineProperty(document, "execCommand", {
        value: vi.fn(() => false),
        configurable: true,
    });
});

afterEach(() => {
    document.body.replaceChildren();
    localStorage.clear();
});

describe("get_unused_fence", () => {
    it("is longer than every fence the content starts a line with", () => {
        expect(get_unused_fence("no code")).toBe("```");
        expect(get_unused_fence("```py\nx\n```")).toBe("````");
        expect(get_unused_fence("text\n   `````\nmore")).toBe("``````");
        // Not a fence: indented four spaces, or not at a line start.
        expect(get_unused_fence("    ````\na ````")).toBe("```");
        expect(get_unused_fence("a\r````")).toBe("`````");
        expect(get_unused_fence("\u{2}````")).toBe("`````");
    });
});

describe("quote_content", () => {
    it("names the sender, links the message and fences the quote", () => {
        const state = make_app_state();
        expect(
            quote_content([{message: channel_message, raw_content: "Hello **there**"}], state),
        ).toBe(
            "@_**King Hamlet|8** [said](http://localhost:9991/#narrow/channel/9-Denmark/topic/lunch/near/30):\n" +
                "```quote\nHello **there**\n```",
        );
        expect(
            quote_content(
                [
                    {
                        message: make_direct_message({id: 31, recipient_ids: [8, 11]}),
                        raw_content: "```\ncode\n```",
                    },
                ],
                state,
            ),
        ).toBe(
            "@_**King Hamlet|8** [said](http://localhost:9991/#narrow/dm/8,11-dm/near/31):\n" +
                "````quote\n```\ncode\n```\n````",
        );
    });

    it("says of several messages where they are from, and then only what differs", () => {
        const state = make_app_state();
        const text = quote_content(
            [
                {message: channel_message, raw_content: "One"},
                {message: {...channel_message, id: 31}, raw_content: "Two"},
                {
                    message: {
                        ...channel_message,
                        id: 32,
                        sender_id: 12,
                        sender_full_name: "Othello",
                    },
                    raw_content: "Three",
                },
                {
                    message: make_direct_message({
                        id: 33,
                        sender_id: 8,
                        recipient_ids: [8, 11, 12],
                    }),
                    raw_content: "Four",
                },
            ],
            state,
        );
        expect(text.replaceAll(/\(http[^)]*\)/g, "(link)")).toBe(
            [
                "@_**King Hamlet|8** [said](link) in #**Denmark>lunch**:\n```quote\nOne\n```",
                "```quote\nTwo\n```",
                "@_**Othello, the Moor of Venice|12** [said](link):\n```quote\nThree\n```",
                "@_**King Hamlet|8** [said](link) to @_**Iago** and @_**Othello, the Moor of Venice**:\n```quote\nFour\n```",
            ].join("\n\n"),
        );
    });

    it("says where messages of an archived channel are from", () => {
        const {9: denmark, ...channels} = make_app_state().channels;
        const state = make_app_state({
            channels,
            archived_channels: {9: {...denmark!, is_archived: true}},
        });
        const text = quote_content(
            [
                {message: channel_message, raw_content: "One"},
                {message: {...channel_message, id: 31}, raw_content: "Two"},
                {
                    message: make_direct_message({id: 32, sender_id: 8, recipient_ids: [8, 11]}),
                    raw_content: "Three",
                },
            ],
            state,
        );
        expect(text).toContain(" in #**Denmark>lunch**:\n");
    });
});

describe("reply_options", () => {
    it("replies to a channel message's topic", () => {
        expect(
            reply_options(
                make_channel_message({id: 1, stream_id: 10, topic: "plays"}),
                "conversation",
                11,
            ),
        ).toEqual({
            message_type: "channel",
            trigger: "message_reply",
            channel_id: 10,
            topic: "plays",
        });
    });

    it("replies to a direct message's other participants", () => {
        const group = make_direct_message({id: 2, recipient_ids: [8, 11, 12]});
        expect(reply_options(group, "conversation", 11)).toEqual({
            message_type: "dm",
            trigger: "message_reply",
            user_ids: [8, 12],
        });
        const with_self = make_direct_message({id: 3, recipient_ids: [11]});
        expect(reply_options(with_self, "conversation", 11)).toMatchObject({user_ids: [11]});
    });

    it("replies to the sender alone for R", () => {
        const group = make_direct_message({id: 2, sender_id: 12, recipient_ids: [8, 11, 12]});
        expect(reply_options(group, "personal", 11)).toEqual({
            message_type: "dm",
            trigger: "message_reply",
            user_ids: [12],
        });
        expect(
            reply_options(make_channel_message({id: 1, sender_id: 8}), "personal", 11),
        ).toMatchObject({
            user_ids: [8],
        });
    });
});

describe("quote_messages", () => {
    function mount(narrow: Narrow): ReturnType<typeof render_with_app> {
        return render_with_app(() => <ComposeBox narrow={narrow} />, {
            state: make_app_state({messages: {30: channel_message}}),
        });
    }

    function textarea(container: HTMLElement): HTMLTextAreaElement {
        return container.querySelector<HTMLTextAreaElement>(".compose-textarea")!;
    }

    it("opens the box as a reply and replaces the placeholder with the quote", async () => {
        const app = mount({kind: "channel", channel_id: 10});
        const compose = compose_controller(app.state);
        const raw_contents = Promise.withResolvers<Map<number, string>>();
        const quoting = quote_messages({
            messages: [channel_message],
            state: app.state,
            compose,
            get_raw_contents: async () => raw_contents.promise,
        });
        flush();
        expect(compose.snapshot().recipient).toEqual({
            kind: "channel",
            channel_id: 9,
            topic: "lunch",
        });
        expect(textarea(app.container).value).toBe("[Quoting…]\n\n");
        expect(document.activeElement).toBe(textarea(app.container));
        raw_contents.resolve(new Map([[30, "Hello"]]));
        await quoting;
        flush();
        expect(textarea(app.container).value).toBe(
            "@_**King Hamlet|8** [said](http://localhost:9991/#narrow/channel/9-Denmark/topic/lunch/near/30):\n" +
                "```quote\nHello\n```\n\n",
        );
        expect(compose.snapshot().content).toBe(textarea(app.container).value);
        app.dispose();
    });

    it("keeps the end of a quote taller than the box in view", async () => {
        const app = mount({kind: "channel", channel_id: 10});
        const raw_contents = Promise.withResolvers<Map<number, string>>();
        const quoting = quote_messages({
            messages: [channel_message],
            state: app.state,
            compose: compose_controller(app.state),
            get_raw_contents: async () => raw_contents.promise,
        });
        flush();
        const field = textarea(app.container);
        Object.defineProperty(field, "scrollHeight", {value: 900});
        raw_contents.resolve(new Map([[30, "Hello"]]));
        await quoting;
        expect(field.scrollTop).toBe(900);
        app.dispose();
    });

    it("quotes into a box with text at the cursor, keeping its recipient", async () => {
        const app = mount({kind: "topic", channel_id: 10, topic: "plays"});
        const compose = compose_controller(app.state);
        app.container.querySelector<HTMLButtonElement>(".compose-reply-button")!.click();
        flush();
        const field = textarea(app.container);
        field.value = "Before after";
        field.dispatchEvent(new InputEvent("input", {bubbles: true}));
        flush();
        field.setSelectionRange(6, 6);
        await quote_messages({
            messages: [channel_message],
            state: app.state,
            compose,
            async get_raw_contents() {
                await Promise.resolve();
                return new Map([[30, "Hi"]]);
            },
        });
        flush();
        expect(compose.snapshot().recipient).toMatchObject({channel_id: 10, topic: "plays"});
        expect(field.value).toMatch(
            /^Before\n\n@_\*\*King Hamlet\|8\*\* .*\n```quote\nHi\n```\n\n after$/,
        );
        app.dispose();
    });

    it("quotes the given part of the message without fetching it", async () => {
        const app = mount({kind: "channel", channel_id: 10});
        const compose = compose_controller(app.state);
        const get_raw_contents = vi.fn(async (): Promise<Map<number, string>> => {
            await Promise.resolve();
            return new Map([[30, "Whole message"]]);
        });
        await quote_messages({
            messages: [channel_message],
            state: app.state,
            compose,
            get_raw_contents,
            quote_markdown: "**part**",
        });
        flush();
        expect(get_raw_contents).not.toHaveBeenCalled();
        expect(textarea(app.container).value).toMatch(/\n```quote\n\*\*part\*\*\n```\n\n$/);
        app.dispose();
    });

    it("quotes the rendered message when its Markdown cannot be fetched", async () => {
        const app = mount({kind: "channel", channel_id: 10});
        const compose = compose_controller(app.state);
        await quote_messages({
            messages: [{...channel_message, content: "<p>Hello <strong>there</strong></p>"}],
            state: app.state,
            compose,
            async get_raw_contents() {
                await Promise.resolve();
                throw new Error("offline");
            },
        });
        flush();
        expect(textarea(app.container).value).toMatch(/\n```quote\nHello \*\*there\*\*\n```\n\n$/);
        app.dispose();
    });

    it("quotes the rendered message when its Markdown takes long, as Zulip", async () => {
        const app = mount({kind: "channel", channel_id: 10});
        vi.useFakeTimers({toFake: ["setTimeout", "clearTimeout"]});
        const quoting = quote_messages({
            messages: [{...channel_message, content: "<p>Hello</p>"}],
            state: app.state,
            compose: compose_controller(app.state),
            get_raw_contents: async () =>
                await Promise.withResolvers<Map<number, string>>().promise,
        });
        await vi.advanceTimersByTimeAsync(1000);
        await quoting;
        vi.useRealTimers();
        flush();
        expect(textarea(app.container).value).toMatch(/\n```quote\nHello\n```\n\n$/);
        app.dispose();
    });

    it("leaves the recipient that several messages do not share to the user", async () => {
        const app = mount({kind: "combined_feed"});
        const compose = compose_controller(app.state);
        const other_topic = make_channel_message({id: 31, stream_id: 9, topic: "dinner"});
        const direct = make_direct_message({id: 32, recipient_ids: [8, 11]});
        const other_direct = make_direct_message({id: 33, recipient_ids: [8, 11, 12]});
        const quote = async (first: Message, second: Message): Promise<void> => {
            await quote_messages({
                messages: [first, second],
                state: app.state,
                compose,
                async get_raw_contents(message_ids) {
                    await Promise.resolve();
                    return new Map(message_ids.map((id) => [id, `Message ${id}`]));
                },
            });
            flush();
        };
        await quote(channel_message, {...channel_message, id: 34});
        expect(compose.snapshot().recipient).toMatchObject({channel_id: 9, topic: "lunch"});
        expect(document.activeElement).toBe(textarea(app.container));
        expect(textarea(app.container).value).toContain("Message 34");

        await quote(channel_message, other_topic);
        expect(compose.snapshot().recipient).toMatchObject({channel_id: 9, topic: "lunch"});
        expect(document.activeElement).toBe(app.container.querySelector(".topic-input"));

        await quote(direct, other_direct);
        expect(compose.snapshot().recipient).toEqual({kind: "dm", user_ids: []});
        expect(document.activeElement).toBe(app.container.querySelector(".dm-recipient-input"));

        await quote(channel_message, direct);
        expect(compose.snapshot().recipient).toEqual({
            kind: "channel",
            channel_id: undefined,
            topic: "",
        });
        app.dispose();
    });

    it("does nothing without a compose box", async () => {
        const state = make_app_state();
        const compose = compose_controller(state);
        await quote_messages({
            messages: [channel_message],
            state,
            compose,
            async get_raw_contents() {
                await Promise.resolve();
                return new Map([[30, "Hi"]]);
            },
        });
        expect(compose.snapshot().open).toBe(false);
    });
});

describe("reply_mentioning", () => {
    function textarea(container: HTMLElement): HTMLTextAreaElement {
        return container.querySelector<HTMLTextAreaElement>(".compose-textarea")!;
    }

    it("opens the box as a reply with the mention, or adds it at the cursor", () => {
        const app = render_with_app(
            () => <ComposeBox narrow={{kind: "channel", channel_id: 10}} />,
            {
                state: make_app_state({messages: {30: channel_message}}),
            },
        );
        const compose = compose_controller(app.state);
        reply_mentioning({
            message: channel_message,
            mention: "@**King Hamlet**",
            state: app.state,
            compose,
        });
        flush();
        expect(compose.snapshot().recipient).toEqual({
            kind: "channel",
            channel_id: 9,
            topic: "lunch",
        });
        const field = textarea(app.container);
        expect(field.value).toBe("@**King Hamlet** ");
        expect(document.activeElement).toBe(field);

        field.value = "Hi and";
        field.dispatchEvent(new InputEvent("input", {bubbles: true}));
        flush();
        field.setSelectionRange(2, 2);
        reply_mentioning({
            message: make_channel_message({id: 31, stream_id: 10, topic: "other"}),
            mention: "@**Othello**",
            state: app.state,
            compose,
        });
        flush();
        expect(field.value).toBe("Hi @**Othello** and");
        expect(compose.snapshot().recipient).toMatchObject({channel_id: 9, topic: "lunch"});
        app.dispose();
    });

    it("does nothing without a compose box", () => {
        const state = make_app_state();
        const compose = compose_controller(state);
        expect(compose.request({kind: "insert_inline", text: "@**King Hamlet**"})).toBe(false);
        reply_mentioning({message: channel_message, mention: "@**King Hamlet**", state, compose});
        expect(compose.snapshot().open).toBe(false);
    });
});

describe("forward_messages", () => {
    function mount(narrow: Narrow): ReturnType<typeof render_with_app> {
        return render_with_app(() => <ComposeBox narrow={narrow} />, {
            state: make_app_state({messages: {30: channel_message}}),
        });
    }

    function textarea(container: HTMLElement): HTMLTextAreaElement {
        return container.querySelector<HTMLTextAreaElement>(".compose-textarea")!;
    }

    it("starts a new message quoting a channel message, to choose the channel", async () => {
        const app = mount({kind: "topic", channel_id: 10, topic: "plays"});
        const compose = compose_controller(app.state);
        app.container.querySelector<HTMLButtonElement>(".compose-reply-button")!.click();
        flush();
        const field = textarea(app.container);
        field.value = "Unsent text";
        field.dispatchEvent(new InputEvent("input", {bubbles: true}));
        flush();
        const raw_contents = Promise.withResolvers<Map<number, string>>();
        const forwarding = forward_messages({
            messages: [channel_message],
            state: app.state,
            compose,
            get_raw_contents: async () => raw_contents.promise,
        });
        flush();
        expect(compose.snapshot().recipient).toEqual({
            kind: "channel",
            channel_id: 9,
            topic: "lunch",
        });
        expect(textarea(app.container).value).toBe("[Quoting…]");
        // As the web app, the channel picker opens to choose one.
        expect(
            app.container.querySelector(".channel-picker-button")!.getAttribute("aria-expanded"),
        ).toBe("true");
        expect(
            document.querySelector(".channel-picker-popover")!.contains(document.activeElement),
        ).toBe(true);
        raw_contents.resolve(new Map([[30, "Hello"]]));
        await forwarding;
        flush();
        expect(textarea(app.container).value).toBe(
            "@_**King Hamlet|8** [said](http://localhost:9991/#narrow/channel/9-Denmark/topic/lunch/near/30) in #**Denmark>lunch**:\n" +
                "```quote\nHello\n```",
        );
        app.dispose();
    });

    it("forwards a direct message to no one yet", async () => {
        const app = mount({kind: "channel", channel_id: 10});
        const compose = compose_controller(app.state);
        await forward_messages({
            messages: [make_direct_message({id: 31, recipient_ids: [8, 11]})],
            state: app.state,
            compose,
            async get_raw_contents() {
                await Promise.resolve();
                return new Map([[31, "Secret"]]);
            },
        });
        flush();
        expect(compose.snapshot().recipient).toEqual({kind: "dm", user_ids: []});
        expect(document.activeElement).toBe(app.container.querySelector(".dm-recipient-input"));
        expect(textarea(app.container).value).toMatch(
            /near\/31\) to @_\*\*Iago\*\*:\n```quote\nSecret\n```$/,
        );
        app.dispose();
    });
});

describe("sender_mention", () => {
    it("mentions the sender by the name they sent with, with an id for a shared name", () => {
        const state = make_app_state();
        const message = make_channel_message({id: 1, sender_id: 8, sender_full_name: "Hamlet"});
        expect(sender_mention(message, state)).toBe("@**Hamlet**");
        expect(sender_mention({...message, sender_full_name: "King Hamlet"}, state)).toBe(
            "@**King Hamlet**",
        );
        const namesake = {...state.users[8]!, user_id: 30};
        const shared = make_app_state({users: {...state.users, 30: namesake}});
        expect(sender_mention({...message, sender_full_name: "King Hamlet"}, shared)).toBe(
            "@**King Hamlet|8**",
        );
    });
});
