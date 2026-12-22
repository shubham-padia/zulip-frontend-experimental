import {expect, it} from "vitest";

import {server_version_text} from "../../src/help/server_version.ts";

it.each([
    // Official releases, betas and release candidates.
    ["5.6", "5.6", "Zulip Server 5.6"],
    ["6.0-beta1", "6.0-beta1", "Zulip Server 6.0-beta1"],
    ["6.0-rc1", "6.0-rc1", "Zulip Server 6.0-rc1"],
    ["6.0-dev+git", "6.0-dev+git", "Zulip Server dev environment"],
    // A commit on Zulip's main branch, and a fork of it.
    ["6.0-dev-1976-g4bb381fc80", "6.0-dev-1976-g4bb381fc80", "Zulip Server 6.0-dev"],
    ["6.0-dev-1994-g93730766b0", "6.0-dev-1976-g4bb381fc80", "Zulip Server 6.0-dev (modified)"],
    // A commit from the 5.x branch, and forks of it.
    ["5.6+git-4-g385a408be5", "5.6+git-4-g385a408be5", "Zulip Server 5.6 (patched)"],
    ["5.6+git-4-g385a408be5", "5.6+git-7-abcda4235c2", "Zulip Server 5.6 (modified)"],
    ["5.3-1-g7ed896c0db", "5.3", "Zulip Server 5.3 (modified)"],
    // Servers that send no merge base.
    ["5.6", "", "Zulip Server 5.6"],
])("describes version %s with merge base %s", (version, merge_base, text) => {
    expect(server_version_text(version, merge_base)).toBe(text);
});
