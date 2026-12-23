// @vitest-environment jsdom

import {afterEach, expect, it, vi} from "vitest";

import {request_login_page, take_login_page_request} from "../../src/storage/login_page_storage.ts";

afterEach(() => {
    vi.restoreAllMocks();
    sessionStorage.clear();
});

it("asks for the login page once", () => {
    expect(take_login_page_request()).toBe(false);
    request_login_page();
    expect(take_login_page_request()).toBe(true);
    expect(take_login_page_request()).toBe(false);
});

it("asks for nothing where storage is blocked", () => {
    const blocked = (): never => {
        throw new DOMException("Blocked", "SecurityError");
    };
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(blocked);
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(blocked);
    request_login_page();
    expect(take_login_page_request()).toBe(false);
});
