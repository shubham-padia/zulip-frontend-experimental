// @vitest-environment jsdom

import {beforeEach, describe, expect, it, vi} from "vitest";

import {
    DONT_ASK_FOR_NOTIFICATIONS_STORAGE_KEY,
    load_dont_ask_for_notifications,
    save_dont_ask_for_notifications,
} from "../../src/storage/notifications_storage.ts";

beforeEach(() => {
    localStorage.clear();
    vi.restoreAllMocks();
});

describe("notifications storage", () => {
    it("asks until the user says never to", () => {
        expect(load_dont_ask_for_notifications()).toBe(false);
        save_dont_ask_for_notifications();
        expect(localStorage.getItem(DONT_ASK_FOR_NOTIFICATIONS_STORAGE_KEY)).toBe("true");
        expect(load_dont_ask_for_notifications()).toBe(true);
    });

    it("works without storage", () => {
        vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
            throw new Error("blocked");
        });
        vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
            throw new Error("blocked");
        });
        save_dont_ask_for_notifications();
        expect(load_dont_ask_for_notifications()).toBe(false);
    });
});
