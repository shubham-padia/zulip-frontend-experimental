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
    get_slash_commands,
    tokenize_compose_str,
    typed_time,
} from "../../src/compose/compose_typeahead.ts";
import {build_emoji_data} from "../../src/emoji/emoji_data.ts";
import {make_narrow_url_context} from "../../src/state/narrow_url_context.ts";
import type {AppState} from "../../src/state/types.ts";
import {build_recency} from "../../src/typeahead/people_ranking.ts";
import {make_app_state} from "../fixtures/app_state.ts";
import {server_emoji_data} from "../fixtures/emoji_data.ts";
import {make_channel, make_channel_info} from "../fixtures/example_channel.ts";
import {make_user_group} from "../fixtures/example_group.ts";
import {make_channel_message} from "../fixtures/example_message.ts";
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

    describe("in sections", () => {
        function sections(text: string, context: ComposeTypeaheadContext): string[] {
            return (get_candidates(text, "", context)?.items ?? []).map((item) =>
                "section" in item ? `${item.section}: ${label(item)}` : label(item),
            );
        }

        function make_people_state(fields: Partial<AppState> = {}): AppState {
            return make_app_state({
                users: {
                    50: make_user({user_id: 50, full_name: "Maya"}),
                    51: make_user({user_id: 51, full_name: "Kenji Matsuda"}),
                    52: make_user({user_id: 52, full_name: "Mark"}),
                    53: make_user({user_id: 53, full_name: "Marta"}),
                    54: make_user({user_id: 54, full_name: "Thomas"}),
                    55: make_user({user_id: 55, full_name: "Mail Bot", is_bot: true}),
                },
                user_groups: {
                    40: make_user_group({
                        id: 40,
                        name: "marketing",
                        members: [51],
                        can_mention_group: 40,
                    }),
                },
                current_user_id: 51,
                messages: {
                    1: make_channel_message({id: 1, stream_id: 9, topic: "lunch", sender_id: 51}),
                    2: make_channel_message({id: 2, stream_id: 9, topic: "lunch", sender_id: 55}),
                    3: make_channel_message({id: 3, stream_id: 9, topic: "other", sender_id: 52}),
                },
                channel_subscribers: {
                    9: {status: "loaded", subscribed: {51: true, 52: true, 53: true}},
                },
                ...fields,
            });
        }

        it("puts the people of the topic first, then the others, groups and bots", () => {
            const context = make_context({state: make_people_state()});
            expect(sections("@ma", context)).toEqual([
                "topic: Kenji Matsuda",
                "subscribers: Mark",
                "subscribers: Marta",
                "not_subscribed: Maya",
                "groups: marketing",
                "bots: Mail Bot",
                "other_matches: Thomas",
            ]);
        });

        it("does not guess who is in a channel before its subscribers load", () => {
            for (const channel_subscribers of [
                {},
                {9: {status: "loading" as const, subscribed: {52: true}}},
            ]) {
                const context = make_context({state: make_people_state({channel_subscribers})});
                expect(sections("@mar", context)).toEqual([
                    "people: Mark",
                    "people: Marta",
                    "groups: marketing",
                ]);
            }
        });

        it("puts the recipients of a direct message first", () => {
            const context = make_context({
                state: make_people_state(),
                channel_id: undefined,
                topic: undefined,
                dm_user_ids: [53],
            });
            expect(sections("@_mar", context)).toEqual([
                "conversation: Marta",
                "people: Mark",
                "groups: marketing",
            ]);
        });

        it("never leaves out the people of the topic", () => {
            const state = make_people_state();
            for (let user_id = 100; user_id < 160; user_id += 1) {
                state.users[user_id] = make_user({user_id, full_name: `Ma ${user_id}`});
                state.channel_subscribers[9]!.subscribed[user_id] = true;
            }
            // His name has the letters only within a word.
            state.messages[4] = make_channel_message({
                id: 4,
                stream_id: 9,
                topic: "lunch",
                sender_id: 54,
            });
            const suggested = sections("@ma", make_context({state}));
            expect(suggested).toHaveLength(50);
            expect(suggested[0]).toBe("topic: Kenji Matsuda");
            expect(suggested.at(-1)).toBe("other_matches: Thomas");
        });

        it("starts with whoever has exactly the name that was typed", () => {
            const state = make_people_state();
            state.users[60] = make_user({user_id: 60, full_name: "Allen"});
            state.users[61] = make_user({user_id: 61, full_name: "Anna Mark"});
            state.messages[4] = make_channel_message({
                id: 4,
                stream_id: 9,
                topic: "lunch",
                sender_id: 61,
            });
            const in_channel = make_context({state});
            expect(sections("@mark", in_channel).slice(0, 2)).toEqual([
                "exact: Mark",
                "topic: Anna Mark",
            ]);
            expect(sections("@mar", in_channel)[0]).toBe("topic: Anna Mark");
            const in_dm = make_context({
                state,
                channel_id: undefined,
                topic: undefined,
                dm_user_ids: [],
            });
            expect(sections("@all", in_dm)).toEqual(["exact: all", "people: Allen"]);
            // As in Zulip, Allen comes first where he is in the channel.
            state.channel_subscribers[9]!.subscribed[60] = true;
            expect(sections("@all", in_channel)).toEqual(["subscribers: Allen", "groups: all"]);
            expect(sections("@al", in_dm)).toEqual(["people: Allen", "groups: all"]);

            // Nor do many people push the wildcard out.
            for (let user_id = 100; user_id < 180; user_id += 1) {
                state.users[user_id] = make_user({user_id, full_name: `Al ${user_id}`});
            }
            expect(sections("@al", in_dm)).toHaveLength(50);
            expect(sections("@al", in_dm).at(-1)).toBe("groups: all");
        });

        it("offers a recipient who is not among the many people of the loaded messages", () => {
            const state = make_people_state();
            state.users[60] = make_user({user_id: 60, full_name: "Alma"});
            for (let user_id = 100; user_id < 160; user_id += 1) {
                state.users[user_id] = make_user({user_id, full_name: `Al ${user_id}`});
                state.messages[user_id] = make_channel_message({id: user_id, sender_id: user_id});
            }
            const context = make_context({
                state,
                channel_id: undefined,
                topic: undefined,
                dm_user_ids: [60],
            });
            expect(sections("@al", context)[0]).toBe("conversation: Alma");
        });

        it("tells people of the same name, or found by their email, apart", () => {
            const state = make_people_state();
            for (const [user_id, full_name, delivery_email] of [
                [60, "Mia", "mia1@example.com"],
                [61, "Mia", "mia2@example.com"],
                [62, "Mina", "mina@example.com"],
                [63, "Zoe", "miller@example.com"],
            ] as const) {
                state.users[user_id] = make_user({user_id, full_name, delivery_email});
            }
            const with_email = get_candidates("@mi", "", make_context({state}))!
                .items.filter((item) => item.type === "mention" && item.needs_email)
                .map((item) => label(item));
            expect(with_email).toEqual(["Mia", "Mia", "Zoe"]);
        });

        it("divides emoji into the exact name, often used ones and others", () => {
            const emoji_data = build_emoji_data(
                {
                    code_to_names: {
                        "1f44d": ["thumbs_up"],
                        "1f44e": ["thumbs_down"],
                        "1f914": ["thumbs"],
                    },
                },
                {},
            );
            const context = make_context({
                emoji_data,
                frequently_used_emojis: [{emoji_type: "unicode_emoji", emoji_code: "1f44d"}],
            });
            expect(sections(":thumbs", context)).toEqual([
                "exact: thumbs",
                "frequently_used: thumbs_up",
                "other: thumbs_down",
            ]);
            expect(sections(":thumbs up", context)).toEqual(["exact: thumbs_up"]);
        });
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

// Cases of web/tests/composebox_typeahead.test.cjs in zulip/zulip,
// with its people, groups, channels and emoji.
describe("get_candidates, as in Zulip's tests", () => {
    const user_names: Record<number, string> = {
        98: "Ali",
        99: "Alice",
        100: "King Hamlet",
        101: "Othello, the Moor of Venice",
        102: "Cordelia, Lear's daughter",
        104: "King Lear",
        105: "Mark Twin",
        106: "Mark Twin",
        107: "Gaël Twin",
        108: "Earl Hal",
        109: "Harry",
    };
    const channel_names: Record<number, string> = {
        1: "Sweden",
        2: "Denmark",
        3: "The Netherlands",
        4: "Mobile",
        5: "Mobile team",
        6: "A* Algorithm",
    };
    const sweden_topics = ["<&>", "even more ice", "furniture", "ice", "kronor", "more ice", ""];
    const emoji_data = build_emoji_data(
        {
            code_to_names: {
                "1f389": ["tada"],
                "1f4b0": ["moneybag"],
                "1f3df": ["stadium"],
                "1f3e3": ["japanese_post_office"],
                "1f43c": ["panda_face"],
                "1f648": ["see_no_evil"],
                "1f44d": ["thumbs_up"],
                "1f321": ["thermometer"],
                "2764": ["heart"],
                "1f3a7": ["headphones"],
            },
        },
        {},
    );
    // thumbs_up and heart.
    const frequently_used_emojis = ["1f44d", "2764"].map((emoji_code) => ({
        emoji_type: "unicode_emoji",
        emoji_code,
    }));

    function make_zulip_state(current_user_id: number): AppState {
        const system_group = {is_system_group: true, can_mention_group: 2};
        return make_app_state({
            current_user_id,
            users: {
                ...Object.fromEntries(
                    Object.entries(user_names).map(([id, full_name]) => [
                        id,
                        make_user({user_id: Number(id), full_name}),
                    ]),
                ),
                103: make_user({user_id: 103, full_name: "Deactivated User", is_active: false}),
                110: make_user({user_id: 110, full_name: "Welcome Bot", is_bot: true}),
                111: make_user({user_id: 111, full_name: "Notification Bot", is_bot: true}),
            },
            channels: {
                ...Object.fromEntries(
                    Object.entries(channel_names).map(([id, name]) => [
                        id,
                        make_channel({stream_id: Number(id), name}),
                    ]),
                ),
                7: make_channel({
                    stream_id: 7,
                    name: "Announce",
                    topics_policy: "empty_topic_only",
                }),
            },
            topics: {
                1: sweden_topics.map((topic, index) => ({topic, max_message_id: 100 - index})),
            },
            user_groups: {
                1: make_user_group({
                    id: 1,
                    name: "hamletcharacters",
                    description: "Characters of Hamlet",
                    members: [100, 104],
                    can_mention_group: 2,
                }),
                2: make_user_group({
                    id: 2,
                    name: "Backend",
                    members: [101],
                    direct_subgroup_ids: [1],
                    can_mention_group: 1,
                }),
                3: make_user_group({
                    id: 3,
                    name: "Call Center",
                    description: "folks working in support",
                    members: [102],
                    can_mention_group: 2,
                }),
                5: make_user_group({
                    id: 5,
                    name: "role:administrators",
                    members: [102],
                    ...system_group,
                }),
                6: make_user_group({
                    id: 6,
                    name: "role:members",
                    members: [100, 101, 104],
                    direct_subgroup_ids: [5],
                    ...system_group,
                }),
            },
        });
    }

    // Cordelia, who may mention no group, writes a direct message
    // without recipients.
    function make_zulip_context(
        fields: Parameters<typeof make_context>[0] = {},
        current_user_id = 102,
    ): ComposeTypeaheadContext {
        return make_context({
            state: make_zulip_state(current_user_id),
            emoji_data,
            frequently_used_emojis,
            channel_id: undefined,
            topic: undefined,
            dm_user_ids: [],
            ...fields,
        });
    }

    function suggest(
        text: string,
        options: {
            after?: string;
            fields?: Parameters<typeof make_context>[0];
            user_id?: number;
        } = {},
    ): string[] {
        const context = make_zulip_context(options.fields, options.user_id);
        return labels(get_candidates(text, options.after ?? "", context)) ?? [];
    }

    it.each([
        "test",
        "test one two",
        "*",
        "* ",
        " *",
        "test *",
        "~~~ @zulip",
        "test no@o",
        "test no@_k",
        "@ ",
        "@_ ",
        "@* ",
        "@_* ",
        "@** ",
        "@_** ",
        "@zuli",
        "@_zuli",
        "@ zuli",
        "@_ zuli",
        " @zuli",
        " @_zuli",
        "test @z",
        "test @_z",
        ":",
        ": ",
        " :",
        ":)",
        ":4",
        ": la",
        "test :-P",
        "hi emoji :",
        "hi emoj:i",
        "hi emoji :D",
        "hi emoji : t",
        "hi emoji :da_",
        "hi emoji :da ",
        "hi emoji\n :ra",
        ":+",
        ":la",
        " :lee",
        "#",
        "# ",
        " #",
        "# s",
        "test #",
        "test # a",
        "test no#o",
        " /m",
        "abc/me",
        "hello /me",
        "\n/m",
        " /pol",
        "\n/pol",
        "my /todo",
        "x/",
        "```",
        "``` ",
        " ```",
        "test ```",
        "test ``` py",
        "test ```a",
        "test\n```",
        "``c",
        "test\n```  p",
        "~~~",
        "~~~ ",
        " ~~~",
        " ~~~ g",
        "test ~~~p",
        "test\n~~~",
        "test\n~~~  p",
        "@**a person**>",
        "@**a person** >",
        "#**Sweden>some topic** >",
        "#**Sweden>\n\nmore ice",
        "#**Sweden**",
        "<tim",
        "<timerandom",
        "<time:something> ",
    ])("suggests nothing for %j", (text) => {
        expect(suggest(text)).toEqual([]);
    });

    const people_by_name = [
        "Ali",
        "Alice",
        "Cordelia, Lear's daughter",
        "Earl Hal",
        "Gaël Twin",
        "Harry",
        "King Hamlet",
        "King Lear",
        "Mark Twin",
        "Mark Twin",
        "Othello, the Moor of Venice",
    ];
    const bots = ["Notification Bot", "Welcome Bot"];
    const everyone_with_i = [
        "Ali",
        "Alice",
        "Gaël Twin",
        "King Lear",
        "Mark Twin",
        "Mark Twin",
        "King Hamlet",
        "Cordelia, Lear's daughter",
        "Othello, the Moor of Venice",
    ];

    it.each(["@", " @", "@*", "@**", "test @"])("lists people by name for %j", (text) => {
        expect(suggest(text)).toEqual([...people_by_name, "all", ...bots]);
    });

    it.each(["@_", " @_", "@_*", "@_**", "test @_"])("lists the groups too for %j", (text) => {
        expect(suggest(text)).toEqual([
            ...people_by_name,
            "hamletcharacters",
            "Backend",
            "Call Center",
            "role:administrators",
            "role:members",
            ...bots,
        ]);
    });

    it.each([
        [
            "test @**o",
            [
                "Othello, the Moor of Venice",
                "everyone",
                "Cordelia, Lear's daughter",
                "Welcome Bot",
                "Notification Bot",
            ],
        ],
        ["test @_*k", ["King Lear", "King Hamlet", "Mark Twin", "Mark Twin", "Backend"]],
        [
            "test @*h",
            [
                "Harry",
                "Earl Hal",
                "King Hamlet",
                "Cordelia, Lear's daughter",
                "Othello, the Moor of Venice",
            ],
        ],
        [
            "test @_*h",
            [
                "Harry",
                "Earl Hal",
                "King Hamlet",
                "hamletcharacters",
                "Cordelia, Lear's daughter",
                "Othello, the Moor of Venice",
            ],
        ],
        ["test\n@i", [...everyone_with_i, "Notification Bot"]],
        ["test\n@_i", [...everyone_with_i, "role:administrators", "Notification Bot"]],
        [
            "test\n @l",
            [
                "King Lear",
                "Cordelia, Lear's daughter",
                "all",
                "Ali",
                "Alice",
                "Earl Hal",
                "Gaël Twin",
                "King Hamlet",
                "Othello, the Moor of Venice",
                "Welcome Bot",
            ],
        ],
    ])("ranks people, groups and wildcards for %j", (text, expected) => {
        expect(suggest(text)).toEqual(expected);
    });

    it("matches names from the start of a word once there is a space", () => {
        const in_channel = (text: string): string[] =>
            suggest(text, {fields: {channel_id: 2, topic: "x", dm_user_ids: undefined}});
        const cordelia = ["Cordelia, Lear's daughter"];
        const othello = ["Othello, the Moor of Venice"];
        expect(in_channel("@cordelia")).toEqual(cordelia);
        expect(in_channel("@cordelia, le")).toEqual(cordelia);
        for (const query of ["moor", "moor ", "moor of", "moor of ven", "oor"]) {
            expect(in_channel(`@${query}`)).toEqual(othello);
        }
        expect(in_channel("@King ")).toEqual(["King Hamlet", "King Lear"]);
        expect(in_channel("@King H")).toEqual(["King Hamlet"]);
        expect(in_channel("@Mark Tw")).toEqual(["Mark Twin", "Mark Twin"]);
        for (const query of [
            "cordelia, le ",
            "oor ",
            "oor o",
            "oor of venice",
            "delia lear",
            // Only in a group's description.
            "characters of",
        ]) {
            expect(in_channel(`@${query}`)).toEqual([]);
        }
    });

    it("offers one wildcard for the channel and one for the topic", () => {
        const fields = {channel_id: 2, topic: "x", dm_user_ids: undefined};
        expect(suggest("@o", {fields, user_id: 101})).toEqual([
            "Othello, the Moor of Venice",
            "everyone",
            "topic",
            "Cordelia, Lear's daughter",
            "Notification Bot",
            "Welcome Bot",
        ]);
        expect(suggest("@e", {fields, user_id: 101})).toEqual([
            "Earl Hal",
            "everyone",
            "Alice",
            "Cordelia, Lear's daughter",
            "Gaël Twin",
            "King Hamlet",
            "King Lear",
            "Othello, the Moor of Venice",
            "hamletcharacters",
            "Call Center",
            "Welcome Bot",
        ]);
    });

    it("offers a group to members of the groups that may mention it", () => {
        const people = ["Ali", "Alice", "all", "Earl Hal"];
        // A member, a member of a subgroup, and neither.
        expect(suggest("@al", {user_id: 101})).toEqual([...people, "Call Center"]);
        expect(suggest("@al", {user_id: 104})).toEqual([...people, "Call Center"]);
        expect(suggest("@al", {user_id: 102})).toEqual(people);
        expect(suggest("@_al", {user_id: 102})).toEqual([
            "Ali",
            "Alice",
            "Earl Hal",
            "Call Center",
        ]);
    });

    it("leaves out muted people, but no groups or wildcards", () => {
        const state = make_zulip_state(101);
        state.muted_users[102] = 1_764_000_000;
        expect(suggest("@corde", {fields: {state}})).toEqual([]);
        expect(suggest("@all", {fields: {state}})).toEqual(["all", "Call Center"]);
    });

    it.each([
        ["@zulip :ta", ["tada", "stadium"]],
        [
            "hi emoji :t",
            ["thumbs_up", "tada", "thermometer", "heart", "stadium", "japanese_post_office"],
        ],
        ["hi emoji :da", ["panda_face", "tada"]],
        ["hi emoji\n:da", ["panda_face", "tada"]],
        ["hi :see no", ["see_no_evil"]],
        ["hi :japanese post of", ["japanese_post_office"]],
        [":panda ", ["panda_face"]],
        [":panda_", ["panda_face"]],
        [":japanese post ", ["japanese_post_office"]],
        [":japanese_post_", ["japanese_post_office"]],
        ["/", ["me", "poll", "todo"]],
        ["/m", ["me"]],
        ["/poll", ["poll"]],
        ["/todo", ["todo"]],
        [
            "#foo\n~~~py",
            [
                "py",
                "py+ul4",
                "py2",
                "py2tb",
                "py3tb",
                "pycon",
                "pypy",
                "pyrex",
                "antlr-python",
                "bst-pybtex",
                "ipython",
                "ipython3",
                "ipythonconsole",
                "numpy",
            ],
        ],
        ["#den", ["Denmark", "Sweden"]],
        ["#denmark", ["Denmark"]],
        ["#the ", ["The Netherlands"]],
        ["#den ", []],
        ["#cold", []],
        ["#**Sweden**. Now see #den", ["Denmark", "Sweden"]],
        ["#**Sweden** see #den", ["Denmark", "Sweden"]],
        ["#**stream**>", [">"]],
        ["#**stream** >", [">"]],
        ["[#A&#42; Algorithm](#narrow/channel/6-A.2A-Algorithm) >", [">"]],
        ["#**Sweden>", ["link:Sweden", ...sweden_topics]],
        ["#**Sweden>more ice", ["more ice", "even more ice"]],
        ["#**Sweden>totally new topic", ["totally new topic (new)"]],
        [":tada: <time:", ["time"]],
        ["<time", ["time"]],
        ["<time:something", ["time"]],
        ["<time:something>", ["time"]],
        ["#**Sweden** at <time:something", ["time"]],
    ])("suggests emoji, commands, languages, links and times for %j", (text, expected) => {
        expect(suggest(text)).toEqual(expected);
    });

    it.each([
        ["```b", ["bash", "b3d", "bare", "basemake", "basic", "bat"]],
        ["``` d", ["d", "dart", "d-objdump", "dasm16", "dax", "debcontrol"]],
        ["test\n``` p", ["python", "powershell", "php", "perl", "pacmanconf", "pan"]],
        ["test\n~~~ p", ["python", "powershell", "php", "perl", "pacmanconf", "pan"]],
        ["~~~e", ["earl-grey", "easytrieve", "ebnf", "ec", "ecl", "eiffel"]],
        ["~~~ f", ["f#", "f90", "factor", "fan", "fancy", "fc"]],
    ])("suggests the popular languages first for %j", (text, expected) => {
        expect(suggest(text).slice(0, expected.length)).toEqual(expected);
    });

    describe("while the list is open", () => {
        const suggest_open = (text: string): string[] => suggest(text, {fields: {shown: true}});

        it("goes on to the topics after a complete channel link", () => {
            expect(suggest_open("#**Sweden**")).toEqual(["link:Sweden", ...sweden_topics]);
            expect(suggest_open("#**Sweden**more ice")).toEqual(["more ice", "even more ice"]);
            expect(suggest_open("#**Sweden**totally new topic")).toEqual([
                "totally new topic (new)",
            ]);
            expect(suggest_open("#**Sweden**~")).toEqual(["~ (new)"]);
            expect(suggest_open("[#A&#42; Algorithm](#narrow/channel/6-A.2A-Algorithm)")).toEqual([
                "link:A* Algorithm",
            ]);
        });

        it.each([
            ",",
            ".",
            ":",
            ";",
            "?",
            "!",
            "-",
            "(",
            ")",
            "[",
            "]",
            '"',
            "'",
            "@",
            "。",
            "，",
            "¿",
            "—",
        ])("ends the sentence with %s after a channel link", (punctuation) => {
            expect(suggest_open(`#**Sweden**${punctuation}`)).toEqual([]);
        });

        it("leaves the message alone after a space or a sentence's end", () => {
            expect(suggest_open("#**Sweden**. Now see")).toEqual([]);
            expect(suggest_open("#**Sweden** more ice")).toEqual([]);
            expect(suggest_open("#**Sweden** see #den")).toEqual(["Denmark", "Sweden"]);
        });

        it("offers only the empty topic where the channel has no other", () => {
            expect(suggest_open("#**Announce**")).toEqual([]);
            expect(suggest_open("#**Announce>")).toEqual([""]);
            expect(suggest_open("#**Announce>random")).toEqual([""]);
        });
    });

    it("needs the cursor at the end of a word", () => {
        for (const text of ["#test", "@test", ":test", "```test", "~~~test"]) {
            expect(suggest(text, {after: "ing"})).toEqual([]);
        }
        for (const after of ",.;?!()[]> \u{A0}\"'\n\t") {
            expect(suggest("@othello", {after})).toEqual(["Othello, the Moor of Venice"]);
            expect(suggest(":tada", {after})).toEqual(["tada"]);
            expect(suggest("```p", {after})[0]).toBe("python");
        }
        expect(suggest("<time:something", {after: "> "})).toEqual(["time"]);
    });
});

describe("tokenize_compose_str, as in Zulip's tests", () => {
    it.each([
        ["/m", "/m"],
        ["1/3", ""],
        ["foo bar", ""],
        ["foo#@:bar", ""],
        ["foo bar [#alic", "#alic"],
        ["foo bar (#alic", "#alic"],
        ["foo bar {#alic", "#alic"],
        ["foo bar /#alic", "#alic"],
        ["foo bar <#alic", "#alic"],
        ["foo bar '#alic", "#alic"],
        ['foo bar "#alic', "#alic"],
        ["#foo @bar [#alic", "#alic"],
        ["foo bar :smil", ":smil"],
        [":smil", ":smil"],
        ["foo @alice sm", "@alice sm"],
        ["foo ```p", ""],
        ["``` py", "``` py"],
        ["foo``bar ~~~ py", ""],
        ["foo ~~~why = why_not\n~~~", "~~~"],
        ["foo #bar@foo", "#bar@foo"],
    ])("finds the token in %j", (text, token) => {
        expect(tokenize_compose_str(text)).toBe(token);
    });
});
