import {describe, expect, it} from "vitest";

import {load_linkifier_engine} from "../../src/markdown/linkifier_regex.ts";
import type {LocalEcho} from "../../src/markdown/local_echo.ts";
import {plain_text_local_echo, render_local_echo} from "../../src/markdown/local_echo.ts";
import {postprocess_content} from "../../src/rendered_markdown/postprocess_content.ts";
import type {AppState, UserGroup} from "../../src/state/types.ts";
import {
    make_app_state,
    make_channel,
    make_channel_info,
    make_user,
    make_user_group,
} from "../fixtures/app_state.ts";
import {make_realm_emoji, server_emoji_data} from "../fixtures/emoji_data.ts";

function make_group(fields: Partial<UserGroup> & Pick<UserGroup, "id" | "name">): UserGroup {
    return {
        ...make_user_group({id: fields.id}),
        description: "",
        members: [],
        direct_subgroup_ids: [],
        is_system_group: false,
        can_mention_group: {direct_members: [11], direct_subgroups: []},
        can_manage_group: {direct_members: [], direct_subgroups: []},
        can_add_members_group: {direct_members: [], direct_subgroups: []},
        can_remove_members_group: {direct_members: [], direct_subgroups: []},
        can_join_group: {direct_members: [], direct_subgroups: []},
        can_leave_group: {direct_members: [], direct_subgroups: []},
        deactivated: false,
        ...fields,
    };
}

function make_state(fields: Partial<AppState> = {}): AppState {
    const state = make_app_state(fields);
    state.users[13] = make_user({user_id: 13, full_name: "Mark Twin"});
    state.users[14] = make_user({user_id: 14, full_name: "Mark Twin"});
    state.channels[15] = make_channel({
        stream_id: 15,
        name: "announce",
        topics_policy: "empty_topic_only",
    });
    state.user_groups = {
        20: make_group({id: 20, name: "backend", members: [11]}),
        21: make_group({id: 21, name: "frontend", members: [8]}),
        22: make_group({
            id: 22,
            name: "admins",
            can_mention_group: {direct_members: [], direct_subgroups: []},
        }),
        23: make_group({id: 23, name: "old team", deactivated: true}),
    };
    state.realm_emoji = {
        "1": make_realm_emoji({id: "1", name: "parrot"}),
        "2": make_realm_emoji({id: "2", name: "octopus", deactivated: true}),
    };
    return state;
}

function render(content: string, state: AppState = make_state()): LocalEcho | undefined {
    return render_local_echo(content, state, server_emoji_data);
}

function content_of(content: string, state?: AppState): string | undefined {
    return render(content, state)?.content;
}

const not_mentioned = {
    is_me_message: false,
    is_mentioned: false,
    is_stream_wildcard_mentioned: false,
    is_topic_wildcard_mentioned: false,
};

describe("render_local_echo", () => {
    it("renders Markdown as the server does", () => {
        expect(render("**bold** and *italic*\nnext line")).toEqual({
            ...not_mentioned,
            content: "<p><strong>bold</strong> and <em>italic</em><br>\nnext line</p>",
        });
    });

    it("marks a /me message", () => {
        expect(render("/me waves")).toEqual({
            ...not_mentioned,
            content: "<p>/me waves</p>",
            is_me_message: true,
        });
    });

    it("leaves slash commands, previews and @topic to the server", () => {
        expect(render("/poll Lunch?")).toBeUndefined();
        expect(render("see https://example.com/cat.png")).toBeUndefined();
        expect(render("hi @**topic**")).toBeUndefined();
    });

    it("renders user mentions and sets the mention flags", () => {
        expect(render("hi @**King Hamlet**")).toEqual({
            ...not_mentioned,
            content: '<p>hi <span class="user-mention" data-user-id="8">@King Hamlet</span></p>',
        });
        expect(render("hi @**iago**")).toEqual({
            ...not_mentioned,
            content: '<p>hi <span class="user-mention" data-user-id="11">@Iago</span></p>',
            is_mentioned: true,
        });
        expect(content_of("hi @_**Iago**")).toBe(
            '<p>hi <span class="user-mention silent" data-user-id="11">Iago</span></p>',
        );
    });

    it("tells apart users with the same name by id", () => {
        expect(content_of("@**Mark Twin**")).toBe("<p>@**Mark Twin**</p>");
        expect(content_of("@**Mark Twin|14**")).toBe(
            '<p><span class="user-mention" data-user-id="14">@Mark Twin</span></p>',
        );
        expect(content_of("@**|8**")).toBe(
            '<p><span class="user-mention" data-user-id="8">@King Hamlet</span></p>',
        );
    });

    it("leaves mentions of users the client does not know to the server", () => {
        expect(render("@**Nobody Here**")).toBeUndefined();
        expect(render("@**|99**")).toBeUndefined();
        expect(render("@**Iago|8**")).toBeUndefined();
    });

    it("renders wildcard mentions", () => {
        expect(render("@**all**")).toEqual({
            content:
                '<p><span class="user-mention channel-wildcard-mention" data-user-id="*">@all</span></p>',
            is_me_message: false,
            is_mentioned: true,
            is_stream_wildcard_mentioned: true,
            is_topic_wildcard_mentioned: false,
        });
        expect(render("@_**channel** @_**topic**")).toEqual({
            ...not_mentioned,
            content:
                '<p><span class="user-mention channel-wildcard-mention silent" data-user-id="*">channel</span> <span class="topic-mention silent">topic</span></p>',
        });
    });

    it("renders user group mentions the user may make", () => {
        expect(render("@*backend*")).toEqual({
            ...not_mentioned,
            content:
                '<p><span class="user-group-mention" data-user-group-id="20">@backend</span></p>',
            is_mentioned: true,
        });
        expect(render("@*frontend* @_*Backend*")).toEqual({
            ...not_mentioned,
            content:
                '<p><span class="user-group-mention" data-user-group-id="21">@frontend</span> <span class="user-group-mention silent" data-user-group-id="20">backend</span></p>',
        });
        expect(content_of("@*nonexistent*")).toBe("<p>@*nonexistent*</p>");
        expect(render("@*admins*")).toBeUndefined();
        // A silent mention needs no permission.
        expect(content_of("@_*admins*")).toBe(
            '<p><span class="user-group-mention silent" data-user-group-id="22">admins</span></p>',
        );
        expect(render("@*old team*")).toBeUndefined();
    });

    it("silences mentions in quotes, and clears the flags", () => {
        expect(
            render("@**Iago** @*backend* @**all**\n> @**Iago** @*backend* @**everyone**"),
        ).toEqual({
            ...not_mentioned,
            content:
                '<p><span class="user-mention" data-user-id="11">@Iago</span> <span class="user-group-mention" data-user-group-id="20">@backend</span> <span class="user-mention channel-wildcard-mention" data-user-id="*">@all</span></p>\n<blockquote>\n<p><span class="user-mention silent" data-user-id="11">Iago</span> <span class="user-group-mention silent" data-user-group-id="20">backend</span> <span class="user-mention channel-wildcard-mention silent" data-user-id="*">everyone</span></p>\n</blockquote>',
        });
    });

    it("links channels, topics and messages", () => {
        expect(content_of("#**denmark**")).toBe(
            '<p><a class="stream" data-stream-id="9" href="/#narrow/channel/9-Denmark">#Denmark</a></p>',
        );
        expect(content_of("#**Denmark>lunch time**")).toBe(
            '<p><a class="stream-topic" data-stream-id="9" href="#narrow/channel/9-Denmark/topic/lunch.20time">#Denmark &gt; lunch time</a></p>',
        );
        expect(content_of("#**Denmark>**")).toBe(
            '<p><a class="stream-topic" data-stream-id="9" href="#narrow/channel/9-Denmark/topic/">#Denmark &gt; <span class="empty-topic-display">general chat</span></a></p>',
        );
        expect(content_of("#**Denmark>lunch@42**")).toBe(
            '<p><a class="message-link" href="#narrow/channel/9-Denmark/topic/lunch/near/42">#Denmark &gt; lunch @ 💬</a></p>',
        );
        expect(content_of("#**Denmark>@42**")).toBe(
            '<p><a class="message-link" href="#narrow/channel/9-Denmark/topic//near/42">#Denmark &gt; <span class="empty-topic-display">general chat</span> @ 💬</a></p>',
        );
    });

    it("links no topic other than the empty one in a channel that has only it", () => {
        expect(content_of("#**announce>news** #**announce>news@42**")).toBe(
            "<p>#**announce&gt;news** #**announce&gt;news@42**</p>",
        );
    });

    it("links channels the user is not subscribed to", () => {
        const state = make_state({
            unsubscribed_channels: {
                20: make_channel_info({
                    stream_id: 20,
                    name: "Rome",
                    topics_policy: "empty_topic_only",
                }),
            },
        });
        expect(content_of("#**Rome** #**Rome>news**", state)).toBe(
            '<p><a class="stream" data-stream-id="20" href="/#narrow/channel/20-Rome">#Rome</a> #**Rome&gt;news**</p>',
        );
    });

    it("leaves links to channels the client does not know to the server", () => {
        expect(render("#**secret**")).toBeUndefined();
        expect(render("#**secret>topic**")).toBeUndefined();
        expect(render("#**secret>topic@42**")).toBeUndefined();
    });

    it("renders emoji", () => {
        expect(content_of(":octopus: :parrot: :zulip: 😀 ↔ :unknown:")).toBe(
            '<p><span aria-label="octopus" class="emoji emoji-1f419" role="img" title="octopus">:octopus:</span> <img alt=":parrot:" class="emoji" src="/user_avatars/2/emoji/images/1.png" title="parrot"> <img alt=":zulip:" class="emoji" src="/static/generated/emoji/images/emoji/unicode/zulip.png" title="zulip"> <span aria-label="grinning" class="emoji emoji-1f600" role="img" title="grinning">:grinning:</span> ↔ :unknown:</p>',
        );
    });

    it("leaves emoji to the server until the emoji data loads", () => {
        expect(render_local_echo(":parrot: ↔", make_state(), undefined)?.content).toBe(
            '<p><img alt=":parrot:" class="emoji" src="/user_avatars/2/emoji/images/1.png" title="parrot"> ↔</p>',
        );
        expect(render_local_echo(":smile:", make_state(), undefined)).toBeUndefined();
        expect(render_local_echo("😀", make_state(), undefined)).toBeUndefined();
    });

    it("translates emoticons if the user's setting says so", () => {
        const state = make_state();
        expect(content_of("hi :)", state)).toBe("<p>hi :)</p>");
        state.user_settings.translate_emoticons = true;
        expect(content_of("hi :)", state)).toBe(
            '<p>hi <span aria-label="slight smile" class="emoji emoji-1f642" role="img" title="slight smile">:slight_smile:</span></p>',
        );
    });

    it("renders ISO 8601 times, reading a time without a zone as UTC", () => {
        expect(content_of("<time:2026-12-01T10:30>")).toBe(
            '<p><time datetime="2026-12-01T10:30:00Z">2026-12-01T10:30</time></p>',
        );
        expect(content_of("<time:2026-12-01T10:30:00+05:30>")).toBe(
            '<p><time datetime="2026-12-01T05:00:00Z">2026-12-01T10:30:00+05:30</time></p>',
        );
        expect(render("<time:tomorrow>")).toBeUndefined();
        expect(render("<time:1960-01-01>")).toBeUndefined();
    });

    it("renders code blocks, quotes and spoilers", () => {
        expect(content_of("```python\nx = 1  \n```")).toBe(
            '<div class="codehilite" data-code-language="Python"><pre><span></span><code>x = 1\n</code></pre></div>',
        );
        expect(content_of("```quote\n**hi**\n```")).toBe(
            "<blockquote>\n<p><strong>hi</strong></p>\n</blockquote>",
        );
        expect(content_of("```spoiler Title\nsecret\n```")).toBe(
            '<div class="spoiler-block"><div class="spoiler-header">\n<p>Title</p>\n</div><div class="spoiler-content" aria-hidden="true">\n<p>secret</p>\n</div></div>',
        );
        expect(content_of("~~~quote\n```\nunclosed")).toBe(
            '<blockquote>\n<div class="codehilite"><pre><span></span><code>unclosed\n</code></pre></div>\n</blockquote>',
        );
        expect(render("```math\nx^2\n```")).toBeUndefined();
        expect(render("$$x^2$$")).toBeUndefined();
    });

    it("links what the organization's linkifiers match", async () => {
        const state = make_state({
            realm_linkifiers: [
                {
                    id: 1,
                    pattern: "#(?P<id>[0-9]{2,8})",
                    url_template: "https://trac.example.com/ticket/{id}",
                },
                {
                    id: 2,
                    pattern: String.raw`(?P<name>\pL+)\_\_(?P<tag><?\w+>?)`,
                    url_template: "https://example.com/{name}{?tag}",
                },
            ],
        });
        const link = (url: string, text: string): string =>
            `<a href="${url}" title="${url}">${text}</a>`;
        // The server links the text until the engine has loaded.
        expect(render("This is #1234", state)).toBeUndefined();
        await load_linkifier_engine();

        const ticket = (id: number): string =>
            link(`https://trac.example.com/ticket/${id}`, `#${id}`);

        expect(content_of("This is #1234 with text", state)).toBe(
            `<p>This is ${ticket(1234)} with text</p>`,
        );
        expect(content_of("**Two:** #12 and (#34).", state)).toBe(
            `<p><strong>Two:</strong> ${ticket(12)} and (${ticket(34)}).</p>`,
        );
        expect(content_of("#1234is not one, nor `#1234`.", state)).toBe(
            "<p>#1234is not one, nor <code>#1234</code>.</p>",
        );
        expect(content_of("see <été__<b>", state)).toBe(
            `<p>see &lt;${link(
                "https://example.com/%C3%A9t%C3%A9?tag=%3Cb%3E",
                "été__&lt;b&gt;",
            )}</p>`,
        );
    });

    it("leaves every message to the server with a linkifier it cannot read", () => {
        const state = make_state({
            realm_linkifiers: [{id: 1, pattern: "a(?=b)c", url_template: "/"}],
        });
        expect(render("hello", state)).toBeUndefined();
    });
});

describe("a local echo's content", () => {
    it("is prepared for display as the server's is", () => {
        const echo = render("@**King Hamlet** :octopus: <time:2026-12-01T10:30Z>");
        const {fragment} = postprocess_content(echo!.content, {
            current_user_id: 11,
            is_stream_wildcard_mentioned: false,
            is_topic_wildcard_mentioned: false,
            user_full_name: () => "Prince Hamlet",
            show_guest_indicator: () => false,
            user_group: () => undefined,
            channel: () => undefined,
            channel_color: () => undefined,
            empty_topic_display_name: "general chat",
            emojiset: "google",
            twenty_four_hour_time: true,
            image_previews: {
                formats: undefined,
                animate: "on_hover",
                is_mobile: false,
                size_em: 10,
            },
        });
        const root = document.createElement("div");
        root.append(fragment);
        expect(root.querySelector(".user-mention")?.textContent).toBe("@Prince Hamlet");
        expect(root.querySelector("img.emoji")?.getAttribute("src")).toBe(
            "/static/generated/emoji/images-google-64/1f419.png",
        );
        expect(root.querySelector(".timestamp-content-wrapper")).not.toBeNull();
    });
});

describe("plain_text_local_echo", () => {
    it("shows the escaped text with its line breaks", () => {
        expect(plain_text_local_echo("<b>hi</b>\n**there**")).toEqual({
            ...not_mentioned,
            content: "<p>&lt;b&gt;hi&lt;/b&gt;<br>\n**there**</p>",
        });
    });
});
