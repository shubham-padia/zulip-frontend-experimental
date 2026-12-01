// Zulip's shared Markdown test cases, from zulip/zulip's
// zerver/tests/fixtures/markdown_test_cases.json (Apache-2.0), with
// the users, groups and channels of zulip/zulip's
// web/tests/markdown.test.cjs. The emoji data is the part of the
// development server's that the cases use.

import {describe, expect, it} from "vitest";

import {render_local_echo} from "../../src/markdown/local_echo.ts";
import type {AppState, UserGroup} from "../../src/state/types.ts";
import {make_app_state, make_channel, make_user, make_user_group} from "../fixtures/app_state.ts";
import {make_realm_emoji} from "../fixtures/emoji_data.ts";
import markdown_emoji_data from "../fixtures/markdown_emoji_data.json";
import markdown_test_cases from "../fixtures/markdown_test_cases.json";

type TestCase = {
    name: string;
    input: string;
    expected_output: string;
    marked_expected_output?: string;
    backend_only_rendering?: boolean;
    translate_emoticons?: boolean;
};

const test_cases: TestCase[] = markdown_test_cases.regular_tests;

// Cases the server renders, but this client leaves to it, so that a
// local echo never shows different HTML from the server's.
const cases_for_the_server = new Set([
    // TeX needs KaTeX, which the client does not ship.
    "tex_inline",
    "tex_complex",
    "tex_money",
    "tex_fenced_math",
    "tex_fenced_tex",
    "tex_fenced_latex",
    "fenced_quotes_inside_mathblock",
    "tex_inline_permissive_spacing",
    "tex_safe_script_tag",
    "tex_error_safe_script_tag",
    "tex_inline_no_markdown_inside",
    "tex_display_no_markdown_inside",
    "tex_inline_error_no_markdown_inside",
    "tex_display_error_no_markdown_inside",
    // An image link, which the server previews.
    "spoiler_with_inline_image",
    // Times that are not in ISO 8601 form.
    "timestamp_invalid_input",
    "timestamp_incorrect",
    "timestamp_invalid_timezone",
    "timestamp_overflow",
]);

function make_group(fields: Pick<UserGroup, "id" | "name" | "members">): UserGroup {
    return {
        ...make_user_group({id: fields.id}),
        description: "",
        direct_subgroup_ids: [],
        is_system_group: false,
        can_mention_group: {direct_members: [101], direct_subgroups: []},
        can_manage_group: {direct_members: [], direct_subgroups: []},
        can_add_members_group: {direct_members: [], direct_subgroups: []},
        can_remove_members_group: {direct_members: [], direct_subgroups: []},
        can_join_group: {direct_members: [], direct_subgroups: []},
        can_leave_group: {direct_members: [], direct_subgroups: []},
        deactivated: false,
        ...fields,
    };
}

function make_state(translate_emoticons: boolean): AppState {
    const users = [
        make_user({user_id: 101, full_name: "Cordelia, Lear's daughter"}),
        make_user({user_id: 102, full_name: "Leo"}),
        make_user({user_id: 103, full_name: "Bobby <h1>Tables</h1>"}),
        make_user({user_id: 104, full_name: "Mark Twin"}),
        make_user({user_id: 105, full_name: "Mark Twin"}),
        make_user({user_id: 106, full_name: "Brother of Bobby|123"}),
        make_user({user_id: 107, full_name: "& & &amp;"}),
        make_user({user_id: 7, full_name: "Zoe"}),
    ];
    const channels = [
        make_channel({stream_id: 1, name: "Denmark"}),
        make_channel({stream_id: 2, name: "social"}),
        make_channel({stream_id: 3, name: "Bobby <h1>Tables</h1>"}),
        make_channel({stream_id: 4, name: "Bobby <h1"}),
        make_channel({stream_id: 5, name: "& & &amp;"}),
    ];
    const groups = [
        make_group({id: 1, name: "hamletcharacters", members: [101]}),
        make_group({id: 2, name: "Backend", members: []}),
        make_group({id: 3, name: "Bobby <h1>Tables</h1>", members: []}),
        make_group({id: 4, name: "& & &amp;", members: []}),
    ];
    const state = make_app_state({
        current_user_id: 101,
        users: Object.fromEntries(users.map((user) => [user.user_id, user])),
        channels: Object.fromEntries(channels.map((channel) => [channel.stream_id, channel])),
        user_groups: Object.fromEntries(groups.map((group) => [group.id, group])),
        realm_emoji: {
            "1": make_realm_emoji({
                id: "1",
                name: "burrito",
                source_url: "/static/generated/emoji/images/emoji/burrito.png",
            }),
        },
    });
    state.user_settings.translate_emoticons = translate_emoticons;
    return state;
}

// As zulip/zulip's web/tests/lib/markdown_assert.cjs: HTML with its
// attributes in order, so that equivalent HTML compares equal.
function normalize_html(html: string): string {
    const template = document.createElement("template");
    template.innerHTML = html;
    for (const element of template.content.querySelectorAll("*")) {
        const attributes = [...element.attributes].toSorted((a, b) => a.name.localeCompare(b.name));
        for (const attribute of attributes) {
            element.removeAttribute(attribute.name);
        }
        for (const attribute of attributes) {
            element.setAttribute(attribute.name, attribute.value);
        }
    }
    return template.innerHTML;
}

describe("Zulip's Markdown test cases", () => {
    it.each(test_cases)("$name", (test_case) => {
        const echo = render_local_echo(
            test_case.input,
            make_state(test_case.translate_emoticons ?? false),
            markdown_emoji_data,
        );
        if (test_case.backend_only_rendering === true || cases_for_the_server.has(test_case.name)) {
            expect(echo).toBeUndefined();
            return;
        }
        expect(echo).toBeDefined();
        expect(normalize_html(echo!.content)).toBe(
            normalize_html(test_case.marked_expected_output ?? test_case.expected_output),
        );
    });

    it("lists only cases that exist", () => {
        const names = new Set(test_cases.map((test_case) => test_case.name));
        for (const name of cases_for_the_server) {
            expect(names).toContain(name);
        }
    });
});
