import {expect, it} from "vitest";

import {read_playgrounds} from "../../../src/settings/api/playgrounds.ts";

it("reads the register's playgrounds, or none", () => {
    const playground = {
        id: 2,
        name: "Rust playground",
        pygments_language: "Rust",
        url_template: "https://play.rust-lang.org/?code={code}",
    };
    expect(read_playgrounds({realm_playgrounds: [playground]})).toEqual([playground]);
    expect(read_playgrounds({})).toEqual([]);
});
