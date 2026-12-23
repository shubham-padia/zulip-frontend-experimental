import {describe, expect, it} from "vitest";

import type {
    Completion,
    ComposeSuggestion,
    ComposeTypeaheadContext,
} from "../../src/compose/compose_typeahead.ts";
import {
    apply_suggestion,
    apply_time,
    get_candidates,
    get_mention_syntax,
    get_slash_commands,
    tokenize_compose_str,
    typed_time,
} from "../../src/compose/compose_typeahead.ts";
import {build_emoji_data} from "../../src/emoji/emoji_data.ts";
import {make_narrow_url_context} from "../../src/state/narrow_url_context.ts";
import type {AppState} from "../../src/state/types.ts";
import {get_stream_link_syntax, get_stream_topic_link_syntax} from "../../src/topic_link_syntax.ts";
import {build_recency} from "../../src/typeahead/people_ranking.ts";
import {make_app_state} from "../fixtures/app_state.ts";
import {server_emoji_data} from "../fixtures/emoji_data.ts";
import {make_channel, make_channel_info} from "../fixtures/example_channel.ts";
import {make_user_group} from "../fixtures/example_group.ts";
import {make_user} from "../fixtures/example_user.ts";

function make_state(fields: Partial<AppState> = {}): AppState {
    const base = make_app_state();
    return make_app_state({
        users: {
            ...base.users,
            20: make_user({user_id: 20, full_name: "Cordelia, Lear's daughter"}),
            21: make_user({user_id: 21, full_name: "Hamlet"}),
            22: make_user({user_id: 22, full_name: "Hamlet"}),
            23: make_user({user_id: 23, full_name: "all"}),
            24: make_user({user_id: 24, full_name: "Welcome Bot", is_bot: true}),
        },
        channels: {
            ...base.channels,
            30: make_channel({stream_id: 30, name: "R&D"}),
            31: make_channel({stream_id: 31, name: "announce", topics_policy: "empty_topic_only"}),
            32: make_channel({stream_id: 32, name: "a*b", topics_policy: "empty_topic_only"}),
        },
        topics: {
            9: [
                {topic: "lunch", max_message_id: 3},
                {topic: "", max_message_id: 2},
                {topic: "launch plan", max_message_id: 1},
            ],
            30: [{topic: "budget", max_message_id: 5}],
        },
        user_groups: {
            40: make_user_group({
                id: 40,
                name: "hamlets",
                members: [21, 22],
                can_mention_group: 41,
            }),
            41: make_user_group({
                id: 41,
                name: "role:everyone",
                is_system_group: true,
                members: [11],
            }),
        },
        ...fields,
    });
}

function make_context(
    fields: Partial<Omit<ComposeTypeaheadContext, "state">> & {state?: AppState} = {},
): ComposeTypeaheadContext {
    const state = fields.state ?? make_state();
    return {
        state,
        emoji_data: build_emoji_data(server_emoji_data, {}),
        frequently_used_emojis: [],
        recency: build_recency(state),
        url_context: make_narrow_url_context(state),
        channel_id: 9,
        topic: "lunch",
        dm_user_ids: undefined,
        shown: false,
        ...fields,
    };
}

function labels(completion: Completion | undefined): string[] | undefined {
    return completion?.items.map((item) => label(item));
}

function label(item: ComposeSuggestion): string {
    switch (item.type) {
        case "emoji":
            return item.emoji.emoji_name;
        case "mention":
            switch (item.item.type) {
                case "user":
                    return item.item.user.full_name;
                case "broadcast":
                    return item.item.name;
                case "user_group":
                    return item.item.group.name;
            }
            return "";
        case "slash":
            return item.command.name;
        case "stream":
            return item.channel.name;
        case "syntax":
            return item.language;
        case "time_jump":
            return "time";
        case "topic_jump":
            return ">";
        case "topic_list":
            return `${item.is_channel_link ? "link:" : ""}${item.topic}${item.is_new_topic ? " (new)" : ""}`;
    }
    return "";
}

// Types text, picks the suggestion with this label, and returns the
// text with "|" at the cursor, or "[...]" around the selection.
function pick(
    text: string,
    choice: string,
    options: {
        context?: ComposeTypeaheadContext;
        escape?: boolean;
        key?: string;
        after?: string;
    } = {},
): string {
    const context = options.context ?? make_context();
    const after = options.after ?? "";
    const completion = get_candidates(text, after, context);
    const item = completion?.items.find((candidate) => label(candidate) === choice);
    if (completion === undefined || item === undefined) {
        throw new Error(`No ${choice} in ${JSON.stringify(labels(completion))}`);
    }
    const result = apply_suggestion(text, after, completion, item, context, options);
    if (result.selection_start === result.selection_end) {
        return `${result.text.slice(0, result.selection_start)}|${result.text.slice(result.selection_start)}`;
    }
    return `${result.text.slice(0, result.selection_start)}[${result.text.slice(result.selection_start, result.selection_end)}]${result.text.slice(result.selection_end)}`;
}

describe("tokenize_compose_str", () => {
    it("finds the token at the end", () => {
        expect(tokenize_compose_str("hi @alic")).toBe("@alic");
        expect(tokenize_compose_str("@alic")).toBe("@alic");
        expect(tokenize_compose_str("(#Veron")).toBe("#Veron");
        expect(tokenize_compose_str("x@alic")).toBe("");
        expect(tokenize_compose_str("/po")).toBe("/po");
        expect(tokenize_compose_str("a /po")).toBe("");
        expect(tokenize_compose_str("```py")).toBe("```py");
        expect(tokenize_compose_str("hi\n```py")).toBe("```py");
        expect(tokenize_compose_str("hi ```py")).toBe("");
        expect(tokenize_compose_str("at <time:2024")).toBe("<time:2024");
        expect(tokenize_compose_str("a < b")).toBe("");
        expect(tokenize_compose_str(`@${"x".repeat(100)}`)).toBe("");
    });
});

describe("syntax helpers", () => {
    const state = make_state();
    const url_context = make_narrow_url_context(state);

    it("links channels and topics", () => {
        const denmark = state.channels[9]!;
        const rd = state.channels[30]!;
        expect(get_stream_link_syntax(denmark, url_context)).toBe("#**Denmark**");
        expect(get_stream_link_syntax(rd, url_context)).toBe(
            "[#R&amp;D](#narrow/channel/30-R.26D)",
        );
        expect(get_stream_topic_link_syntax(denmark, "lunch", "general chat", url_context)).toBe(
            "#**Denmark>lunch**",
        );
        expect(get_stream_topic_link_syntax(denmark, "a>b", "general chat", url_context)).toBe(
            "[#Denmark > a&gt;b](#narrow/channel/9-Denmark/topic/a.3Eb)",
        );
        expect(get_stream_topic_link_syntax(rd, "", "general chat", url_context)).toBe(
            "[#R&amp;D > general chat](#narrow/channel/30-R.26D/topic/)",
        );
    });

    it("writes mentions", () => {
        expect(get_mention_syntax("Iago", 11, false, false)).toBe("@**Iago**");
        expect(get_mention_syntax("Hamlet", 21, true, true)).toBe("@_**Hamlet|21**");
        expect(get_mention_syntax("all", 23, false, false)).toBe("@**all|23**");
        expect(get_mention_syntax("stream", undefined, false, false)).toBe("@**channel**");
        expect(get_mention_syntax("topic", undefined, false, false)).toBe("@**topic**");
    });
});

describe("get_candidates", () => {
    it("needs a token before the cursor, and punctuation after it", () => {
        expect(get_candidates("hello", "", make_context())).toBeUndefined();
        expect(get_candidates("hi _ital", "", make_context())).toBeUndefined();
        expect(get_candidates("@iag", "o", make_context())).toBeUndefined();
        expect(labels(get_candidates("@iag", ", hi", make_context()))).toEqual(["Iago"]);
    });

    it("suggests code block languages", () => {
        expect(get_candidates("```", "", make_context())).toBeUndefined();
        expect(get_candidates("``` ", "", make_context({shown: true}))).toBeUndefined();
        expect(labels(get_candidates("```", "", make_context({shown: true})))?.[0]).toBe("text");
        expect(labels(get_candidates("``` pyth", "", make_context()))?.[0]).toBe("python");
        const state = make_state();
        state.realm.realm_default_code_block_language = "rust";
        expect(labels(get_candidates("~~~r", "", make_context({state})))?.[0]).toBe("rust");
        // A channel's own default wins.
        state.channels[9]!.default_code_block_language = "ruby";
        const context = make_context({state, channel_id: 9});
        expect(labels(get_candidates("~~~r", "", context))?.[0]).toBe("ruby");
    });

    it("suggests emoji, but not for emoticons", () => {
        expect(get_candidates(":P", "", make_context())).toBeUndefined();
        expect(get_candidates(":-p", "", make_context())).toBeUndefined();
        expect(get_candidates(":", "", make_context())).toBeUndefined();
        expect(get_candidates(": ", "", make_context())).toBeUndefined();
        expect(labels(get_candidates(":octo", "", make_context()))).toEqual(["octopus"]);
        expect(labels(get_candidates(":+1", "", make_context()))).toEqual(["+1"]);
        expect(labels(get_candidates(":oct", "", make_context({emoji_data: undefined})))).toEqual(
            [],
        );
    });

    it("suggests at most 50 items, the best first", () => {
        const channels: AppState["channels"] = {};
        for (let id = 100; id < 160; id += 1) {
            channels[id] = make_channel({stream_id: id, name: `room ${id}`});
        }
        channels[200] = make_channel({stream_id: 200, name: "a room"});
        const state = make_state({channels});
        const streams = labels(get_candidates("#room", "", make_context({state})))!;
        expect(streams).toHaveLength(50);
        expect(streams[0]).toBe("room 100");
        expect(labels(get_candidates("#a ro", "", make_context({state})))).toEqual(["a room"]);
    });

    it("suggests channels the user could join, below their own", () => {
        const state = make_state({
            channels: {101: make_channel({stream_id: 101, name: "room b"})},
            unsubscribed_channels: {
                102: make_channel_info({stream_id: 102, name: "room a"}),
                103: make_channel_info({stream_id: 103, name: "room secret", invite_only: true}),
            },
        });
        expect(labels(get_candidates("#room", "", make_context({state})))).toEqual([
            "room b",
            "room a",
        ]);
        state.archived_channels[104] = make_channel_info({
            stream_id: 104,
            name: "room old",
            is_archived: true,
        });
        expect(labels(get_candidates("#room o", "", make_context({state})))).toEqual(["room old"]);
        state.topics[102] = [{topic: "chairs", max_message_id: 5}];
        expect(labels(get_candidates("#**room a>ch", "", make_context({state})))).toEqual([
            "ch (new)",
            "chairs",
        ]);
        // A renamed channel's old name still finds its topics.
        state.channel_ids_by_old_name["room x"] = 102;
        expect(labels(get_candidates("#**room x>chairs", "", make_context({state})))).toEqual([
            "chairs",
        ]);
    });

    it("suggests people, groups and wildcards for mentions", () => {
        expect(labels(get_candidates("@ham", "", make_context()))).toEqual([
            "Hamlet",
            "Hamlet",
            "King Hamlet",
            "hamlets",
        ]);
        expect(labels(get_candidates("@**ham", "", make_context()))).toHaveLength(4);
        expect(labels(get_candidates("@*ham", "", make_context()))).toHaveLength(4);
        expect(get_candidates("@ham*", "", make_context())).toBeUndefined();
        expect(get_candidates("@ ham", "", make_context())).toBeUndefined();
        expect(labels(get_candidates("@to", "", make_context()))).toEqual(["topic"]);
        expect(labels(get_candidates("@to", "", make_context({dm_user_ids: [8]})))).toEqual([]);
        const silent = get_candidates("@_al", "", make_context());
        expect(silent?.completing).toBe("silent_mention");
        expect(labels(silent)).toEqual(["all"]);
    });

    it("offers every group, system groups too, for a silent mention", () => {
        // The user may not mention the group, which only silences it.
        const state = make_state();
        state.user_groups[40]!.can_mention_group = 42;
        expect(labels(get_candidates("@ham", "", make_context({state})))).toEqual([
            "Hamlet",
            "Hamlet",
            "King Hamlet",
        ]);
        expect(labels(get_candidates("@_ham", "", make_context({state})))).toEqual([
            "Hamlet",
            "Hamlet",
            "King Hamlet",
            "hamlets",
        ]);
        expect(labels(get_candidates("@everyone in", "", make_context({state})))).toEqual([]);
        expect(labels(get_candidates("@_everyone in", "", make_context({state})))).toEqual([
            "role:everyone",
        ]);
    });

    it("suggests slash commands at the start", () => {
        expect(labels(get_candidates("/", "", make_context()))).toEqual(["me", "poll", "todo"]);
        expect(labels(get_candidates("/po", "", make_context()))).toEqual(["poll"]);
        expect(get_slash_commands(false).map((command) => command.placeholder)).toEqual([
            "is …",
            "Question",
            "Task list",
        ]);
    });

    it("suggests channels", () => {
        expect(get_candidates("#", "", make_context())).toBeUndefined();
        expect(get_candidates("# d", "", make_context())).toBeUndefined();
        expect(labels(get_candidates("#an", "", make_context()))).toEqual(["announce"]);
        expect(labels(get_candidates("#**ve", "", make_context()))).toEqual(["Verona"]);
    });

    it("jumps into a topic after a channel link and >", () => {
        expect(labels(get_candidates("#**Denmark**>", "", make_context()))).toEqual([">"]);
        expect(labels(get_candidates("#**Denmark** >", "", make_context()))).toEqual([">"]);
        expect(
            labels(get_candidates("[#R&amp;D](#narrow/channel/30-R.26D) >", "", make_context())),
        ).toEqual([">"]);
    });

    it("suggests topics of a channel", () => {
        expect(labels(get_candidates("#**Denmark>", "", make_context()))).toEqual([
            "link:Denmark",
            "lunch",
            "",
            "launch plan",
        ]);
        expect(labels(get_candidates("#**Denmark>la", "", make_context()))).toEqual([
            "la (new)",
            "launch plan",
        ]);
        expect(labels(get_candidates("#**Denmark>gen", "", make_context()))).toEqual([
            "gen (new)",
            "",
        ]);
        expect(labels(get_candidates("#**Denmark>Lunch", "", make_context()))).toEqual(["lunch"]);
        expect(get_candidates("#**Denmark> x", "", make_context())?.items).toEqual([]);
        expect(get_candidates("#**Nowhere>x", "", make_context())?.items).toEqual([]);
        expect(labels(get_candidates("#**Verona>", "", make_context()))).toEqual(["link:Verona"]);
    });

    it("suggests topics of the current channel after #>", () => {
        expect(labels(get_candidates("#>lunch", "", make_context()))).toEqual(["lunch"]);
        expect(get_candidates("#>lu", "", make_context({channel_id: undefined}))?.items).toEqual(
            [],
        );
    });

    it("suggests topics after a fallback link", () => {
        expect(
            labels(get_candidates("[#R&amp;D](#narrow/channel/30-R.26D)>b", "", make_context())),
        ).toEqual(["b (new)", "budget"]);
    });

    it("continues an open typeahead after a complete link", () => {
        expect(get_candidates("#**Denmark**", "", make_context())?.completing).toBe("stream");
        expect(labels(get_candidates("#**Denmark**", "", make_context({shown: true})))?.[0]).toBe(
            "link:Denmark",
        );
        expect(labels(get_candidates("#**Denmark**lu", "", make_context({shown: true})))).toEqual([
            "lu (new)",
            "lunch",
        ]);
        expect(get_candidates("#**Denmark**.", "", make_context({shown: true}))?.items).toEqual([]);
        expect(
            labels(
                get_candidates(
                    "[#R&amp;D](#narrow/channel/30-R.26D)",
                    "",
                    make_context({shown: true}),
                ),
            )?.[0],
        ).toBe("link:R&D");
        expect(
            get_candidates("[#R&amp;D](#narrow/channel/30-R.26D),", "", make_context({shown: true}))
                ?.items,
        ).toEqual([]);
    });

    it("offers only the empty topic in an empty-topic-only channel", () => {
        expect(labels(get_candidates("#**announce>", "", make_context()))).toEqual([""]);
        expect(get_candidates("#**announce**", "", make_context({shown: true}))?.items).toEqual([]);
    });
});

describe("apply_suggestion", () => {
    it("inserts emoji with spaces around them", () => {
        expect(pick(":octo", "octopus")).toBe(":octopus: |");
        expect(pick("hi :octo", "octopus")).toBe("hi :octopus: |");
        expect(pick("hi\n:octo", "octopus")).toBe("hi\n:octopus: |");
        expect(pick("hi(:octo", "octopus")).toBe("hi( :octopus: |");
    });

    it("inserts mentions", () => {
        expect(pick("hi @ia", "Iago")).toBe("hi @**Iago** |");
        expect(pick("hi @**ia", "Iago")).toBe("hi @**Iago** |");
        expect(pick("hi @*ia", "Iago")).toBe("hi @**Iago** |");
        expect(pick("hi @_ia", "Iago")).toBe("hi @_**Iago** |");
        expect(pick("hi @_*ia", "Iago")).toBe("hi @_**Iago** |");
        expect(pick("hi @_**ia", "Iago")).toBe("hi @_**Iago** |");
        expect(pick("@ham", "hamlets")).toBe("@*hamlets* |");
        expect(pick("@ham", "hamlets", {after: " there"})).toBe("@*hamlets* | there");
        expect(pick("@_ham", "hamlets")).toBe("@_*hamlets* |");
        expect(pick("@stre", "stream")).toBe("@**channel** |");
        expect(pick("@Cord", "Cordelia, Lear's daughter")).toBe("@**Cordelia, Lear's daughter** |");
    });

    it("tells users of the same name apart", () => {
        const context = make_context();
        const completion = get_candidates("@Haml", "", context)!;
        const result = apply_suggestion("@Haml", "", completion, completion.items[0]!, context);
        expect(result.text).toMatch(/^@\*\*Hamlet\|2[12]\*\* $/);
    });

    it("makes mentions of the only recipient of a direct message silent", () => {
        const dm = make_context({channel_id: undefined, topic: undefined, dm_user_ids: [8]});
        expect(pick("@King", "King Hamlet", {context: dm})).toBe("@_**King Hamlet** |");
        expect(pick("@Iag", "Iago", {context: dm})).toBe("@**Iago** |");
        const bot_dm = make_context({dm_user_ids: [24]});
        expect(pick("@Welc", "Welcome Bot", {context: bot_dm})).toBe("@**Welcome Bot** |");
    });

    it("suggests the commands for the theme in development", () => {
        const state = make_state();
        state.page_params = {...state.page_params, development_environment: true};
        const context = make_context({state});
        expect(labels(get_candidates("/", "", context))).toEqual([
            "dark",
            "light",
            "me",
            "poll",
            "todo",
        ]);
        expect(labels(get_candidates("/night", "", context))).toEqual(["dark"]);
        expect(pick("/da", "dark", {context})).toBe("/dark |");
    });

    it("inserts slash commands with their placeholder selected", () => {
        expect(pick("/po", "poll")).toBe("/poll [Question]");
        expect(pick("/", "me")).toBe("/me [is …]");
    });

    it("inserts channel links", () => {
        expect(pick("see #den", "Denmark")).toBe("see #**Denmark**|");
        expect(pick("see #**den", "Denmark")).toBe("see #**Denmark**|");
        expect(pick("see #R", "R&D")).toBe("see [#R&amp;D](#narrow/channel/30-R.26D)|");
        expect(pick("#ann", "announce", {key: ">"})).toBe("#**announce>|");
        expect(pick("#a*", "a*b", {key: ">"})).toBe("[#a&#42;b](#narrow/channel/32-a.2Ab)>|");
        expect(pick("#ann", "announce")).toBe("#**announce**|");
        expect(pick("#den", "Denmark", {key: ">"})).toBe("#**Denmark**|");
    });

    it("inserts code block languages and closes the block", () => {
        expect(pick("```pyth", "python")).toBe("```python\n|\n```");
        expect(pick("hi\n~~~ pyth", "python")).toBe("hi\n~~~ python\n|\n~~~");
        expect(pick("```pyth", "python", {after: "\nx"})).toBe("```python|\nx");
        expect(pick("```spoi", "spoiler")).toBe("```spoiler [Header]\n\n```");
    });

    it("turns > after a channel link into a topic link", () => {
        expect(pick("#**Denmark**>", ">")).toBe("#**Denmark>|");
        expect(pick("[#R&amp;D](#narrow/channel/30-R.26D) >", ">")).toBe(
            "[#R&amp;D](#narrow/channel/30-R.26D)>|",
        );
    });

    it("inserts topic and channel links", () => {
        expect(pick("see #**Denmark>lu", "lunch")).toBe("see #**Denmark>lunch** |");
        expect(pick("see #**Denmark>", "link:Denmark")).toBe("see #**Denmark** |");
        expect(pick("#>lu", "lunch")).toBe("#**Denmark>lunch** |");
        expect(pick("[#R&amp;D](#narrow/channel/30-R.26D)>bu", "budget")).toBe(
            "[#R&amp;D > budget](#narrow/channel/30-R.26D/topic/budget) |",
        );
        expect(pick("#**Denmark**lu", "lunch", {context: make_context({shown: true})})).toBe(
            "#**Denmark>lunch** |",
        );
    });

    it("leaves a channel link and the typed text on Escape", () => {
        expect(pick("#**Denmark>new t", "new t (new)", {escape: true})).toBe("#**Denmark** new t|");
    });

    it("uses the topic_jump completion whatever item is picked", () => {
        const context = make_context();
        const completion = get_candidates("#**Denmark**>", "", context)!;
        const result = apply_suggestion(
            "#**Denmark**>",
            "",
            completion,
            {type: "stream", channel: context.state.channels[9]!},
            context,
        );
        expect(result.text).toBe("#**Denmark>");
    });
});

describe("times", () => {
    it("offers the time picker for the start of a time", () => {
        const context = make_context();
        for (const text of ["<time", "at <time:", "<time:2026", "<time:2026-12-22T10:00:00Z>"]) {
            expect(labels(get_candidates(text, "", context))).toEqual(["time"]);
        }
        for (const text of ["<tim", "<timer", "<time:2026> or", "time"]) {
            expect(labels(get_candidates(text, "", context))).toBeUndefined();
        }
    });

    it("starts the picker at a time that was typed", () => {
        expect(typed_time("<time")).toBeUndefined();
        expect(typed_time("<time:soon")).toBeUndefined();
        expect(typed_time("At <time:2026-12-22T10:00:00Z")).toEqual(
            new Date("2026-12-22T10:00:00Z"),
        );
    });

    it("puts the time in place of what was typed", () => {
        const syntax = "<time:2026-12-22T10:00:00Z> ";
        expect(apply_time("At <time:20", "> or so", syntax)).toEqual({
            text: `At ${syntax} or so`,
            selection_start: 31,
            selection_end: 31,
        });
        expect(apply_time("<time", "", syntax).text).toBe(syntax);
    });

    it("leaves the text alone until a time is picked", () => {
        expect(pick("<time", "time")).toBe("<time|");
    });
});
