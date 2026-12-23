import {describe, expect, it} from "vitest";

import {
    parse_choices,
    parse_external_account,
    parse_user_ids,
    profile_field_types,
} from "../../../src/custom_profile_fields.ts";
import {
    can_display_in_profile_summary,
    can_use_for_user_matching,
    choices_field_data,
    field_type_name,
    new_choice_value,
    pronouns_defaults,
    read_external_account_types,
    read_field_types,
    read_profile_fields,
    summary_full_reason,
} from "../../../src/settings/sections/profile_field_data.ts";

const field_types = {
    SHORT_TEXT: {id: 1, name: "Short text"},
    SELECT: {id: 3, name: "List of options"},
    USER: {id: 6, name: "Users"},
};

describe("profile_field_data", () => {
    it("reads the fields in their order, with defaults", () => {
        const fields = read_profile_fields({
            custom_profile_fields: [
                {
                    id: 2,
                    type: profile_field_types.select,
                    order: 2,
                    name: "Editor",
                    hint: "",
                    field_data: "{}",
                },
                {
                    id: 1,
                    type: profile_field_types.short_text,
                    order: 1,
                    name: "Phone",
                    hint: "Work",
                    field_data: "",
                    display_in_profile_summary: true,
                    required: true,
                    editable_by_user: false,
                    use_for_user_matching: true,
                },
                {id: "bad"},
            ],
        });
        expect(fields.map((field) => field.id)).toEqual([1, 2]);
        expect(fields[0]).toMatchObject({
            display_in_profile_summary: true,
            required: true,
            editable_by_user: false,
            use_for_user_matching: true,
        });
        expect(fields[1]).toMatchObject({
            display_in_profile_summary: false,
            required: false,
            editable_by_user: true,
            use_for_user_matching: false,
        });
        expect(read_profile_fields({})).toEqual([]);
    });

    it("reads and names the field types", () => {
        const data = {custom_profile_field_types: field_types};
        expect(read_field_types(data).map((type) => type.name)).toEqual([
            "List of options",
            "Short text",
            "Users",
        ]);
        expect(field_type_name(data, profile_field_types.user)).toBe("Users");
        expect(field_type_name(data, 99)).toBe("");
        expect(read_field_types({})).toEqual([]);
    });

    it("knows which types the card and mentions may use", () => {
        expect(can_display_in_profile_summary(profile_field_types.user)).toBe(false);
        expect(can_display_in_profile_summary(profile_field_types.short_text)).toBe(true);
        expect(can_use_for_user_matching(profile_field_types.short_text)).toBe(true);
        expect(can_use_for_user_matching(profile_field_types.external_account)).toBe(true);
        expect(can_use_for_user_matching(profile_field_types.select)).toBe(false);
    });

    it("parses and writes choices", () => {
        const choices = parse_choices(
            JSON.stringify({"0": {text: "Vim", order: "2"}, "1": {text: "Emacs", order: "1"}}),
        );
        expect(choices).toEqual([
            {value: "1", text: "Emacs"},
            {value: "0", text: "Vim"},
        ]);
        expect(parse_choices("not json")).toEqual([]);
        expect(parse_choices("[1]")).toEqual([]);
        expect(choices_field_data([...choices, {value: "2", text: " "}])).toEqual({
            "1": {text: "Emacs", order: "1"},
            "0": {text: "Vim", order: "2"},
        });
        expect(new_choice_value(choices)).toBe("2");
        expect(new_choice_value([{value: "x", text: ""}])).toBe("0");
    });

    it("parses external accounts", () => {
        expect(parse_external_account('{"subtype": "github"}')).toEqual({
            subtype: "github",
            url_pattern: undefined,
        });
        expect(
            parse_external_account(
                '{"subtype": "custom", "url_pattern": "https://x/%(username)s"}',
            ),
        ).toEqual({subtype: "custom", url_pattern: "https://x/%(username)s"});
        expect(parse_external_account("{")).toBeUndefined();
        expect(parse_external_account("{}")).toBeUndefined();
        const types = read_external_account_types({
            realm_default_external_accounts: {
                twitter: {text: "Twitter", name: "Twitter username", hint: "", url_pattern: ""},
                github: {text: "GitHub", name: "GitHub username", hint: "", url_pattern: ""},
            },
        });
        expect(types.map((type) => type.key)).toEqual(["github", "twitter"]);
        expect(read_external_account_types({})).toEqual([]);
    });

    it("parses users field values", () => {
        expect(parse_user_ids("[8, 9]")).toEqual([8, 9]);
        expect(parse_user_ids("")).toEqual([]);
        expect(parse_user_ids(undefined)).toEqual([]);
        expect(parse_user_ids("nope")).toEqual([]);
        expect(parse_user_ids('["a"]')).toEqual([]);
    });

    it("says why the card shows no more fields", () => {
        expect(summary_full_reason()).toBe(
            "Only 2 custom profile fields can be displayed on the user card.",
        );
    });

    it("has the pronouns defaults", () => {
        expect(pronouns_defaults()).toEqual({
            name: "Pronouns",
            hint: "What pronouns should people use to refer to you?",
        });
    });
});
