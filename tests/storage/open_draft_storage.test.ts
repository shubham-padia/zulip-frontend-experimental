// @vitest-environment jsdom

import {afterEach, expect, it, vi} from "vitest";

import {save_open_draft_id, take_open_draft_id} from "../../src/storage/open_draft_storage.ts";

afterEach(() => {
    vi.restoreAllMocks();
    sessionStorage.clear();
});

it("remembers a user's open draft once", () => {
    save_open_draft_id(11, "draft-1");
    expect(take_open_draft_id(8)).toBeUndefined();
    expect(take_open_draft_id(11)).toBe("draft-1");
    expect(take_open_draft_id(11)).toBeUndefined();
});

it("remembers nothing where storage is blocked", () => {
    const blocked = (): never => {
        throw new DOMException("Blocked", "SecurityError");
    };
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(blocked);
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(blocked);
    expect(() => {
        save_open_draft_id(11, "draft-1");
    }).not.toThrow();
    expect(take_open_draft_id(11)).toBeUndefined();
});
