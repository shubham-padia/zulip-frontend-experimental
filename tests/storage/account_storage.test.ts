import {afterEach, beforeEach, describe, expect, it, vi} from "vitest";

import {
    ACCOUNT_STORAGE_KEY,
    clear_account,
    load_account,
    save_account,
} from "../../src/storage/account_storage.ts";

const account = {email: "iago@zulip.com", api_key: "abcd1234"};

beforeEach(() => {
    localStorage.clear();
});

afterEach(() => {
    vi.restoreAllMocks();
});

describe("account storage", () => {
    it("returns undefined when nothing is stored", () => {
        expect(load_account()).toBeUndefined();
    });

    it("keeps a saved account under one key", () => {
        save_account(account);
        expect(localStorage.length).toBe(1);
        expect(JSON.parse(localStorage.getItem(ACCOUNT_STORAGE_KEY)!)).toEqual(account);
        expect(load_account()).toEqual(account);
    });

    it("stores only the email and API key", () => {
        const account_with_extra = {...account, user_id: 11};
        save_account(account_with_extra);
        expect(JSON.parse(localStorage.getItem(ACCOUNT_STORAGE_KEY)!)).toEqual(account);
    });

    it("clears the account", () => {
        save_account(account);
        clear_account();
        expect(localStorage.getItem(ACCOUNT_STORAGE_KEY)).toBeNull();
        expect(load_account()).toBeUndefined();
    });

    it.each([
        ["not JSON", "{"],
        ["a string", JSON.stringify("iago@zulip.com")],
        ["a missing API key", JSON.stringify({email: "iago@zulip.com"})],
        ["an empty API key", JSON.stringify({email: "iago@zulip.com", api_key: ""})],
        ["a number email", JSON.stringify({email: 11, api_key: "abcd1234"})],
    ])("clears and ignores %s", (_name, stored) => {
        localStorage.setItem(ACCOUNT_STORAGE_KEY, stored);
        expect(load_account()).toBeUndefined();
        expect(localStorage.getItem(ACCOUNT_STORAGE_KEY)).toBeNull();
    });

    it("ignores extra fields", () => {
        localStorage.setItem(ACCOUNT_STORAGE_KEY, JSON.stringify({...account, user_id: 11}));
        expect(load_account()).toEqual(account);
    });

    it("works without an account when storage is blocked", () => {
        const error = new DOMException("Blocked", "SecurityError");
        vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
            throw error;
        });
        vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
            throw error;
        });
        vi.spyOn(Storage.prototype, "removeItem").mockImplementation(() => {
            throw error;
        });
        expect(load_account()).toBeUndefined();
        expect(() => {
            save_account(account);
        }).not.toThrow();
        expect(() => {
            clear_account();
        }).not.toThrow();
    });
});
