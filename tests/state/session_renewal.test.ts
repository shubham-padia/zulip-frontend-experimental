import {afterEach, beforeEach, describe, expect, it, vi} from "vitest";

import {renew_session} from "../../src/state/session_renewal.ts";

const DAY_MS = 24 * 60 * 60 * 1000;
const app_page = "<!doctype html><html><body><div id='app'></div></body></html>";
const terms_page =
    "<!doctype html><html><body><form method='post' action='/accounts/accept_terms/'></form></body></html>";

const open_page = vi.fn<(path: string) => void>();

function stub_home_page(answer: () => Response): ReturnType<typeof vi.fn> {
    const fetch_mock = vi.fn(async () => {
        await Promise.resolve();
        return answer();
    });
    vi.stubGlobal("fetch", fetch_mock);
    return fetch_mock;
}

async function renew(user_id = 11): Promise<void> {
    await renew_session({user_id, signal: new AbortController().signal, open_page});
}

beforeEach(() => {
    vi.useFakeTimers({now: new Date("2026-12-22T12:00:00Z")});
});

afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    localStorage.clear();
    open_page.mockReset();
});

describe("renew_session", () => {
    it("loads the server's home page once a day for each user", async () => {
        const fetch_mock = stub_home_page(() => new Response(app_page));
        await renew();
        expect(fetch_mock).toHaveBeenCalledWith(
            "/zulip-web-app?state_data=deferred",
            expect.objectContaining({cache: "no-store"}),
        );
        vi.advanceTimersByTime(DAY_MS - 1);
        await renew();
        expect(fetch_mock).toHaveBeenCalledTimes(1);
        await renew(12);
        expect(fetch_mock).toHaveBeenCalledTimes(2);
        vi.advanceTimersByTime(1);
        await renew();
        expect(fetch_mock).toHaveBeenCalledTimes(3);
        expect(open_page).not.toHaveBeenCalled();
    });

    it("renews again if the clock was ahead the last time", async () => {
        const fetch_mock = stub_home_page(() => new Response(app_page));
        await renew();
        vi.setSystemTime(Date.now() - 30 * DAY_MS);
        await renew();
        expect(fetch_mock).toHaveBeenCalledTimes(2);
    });

    it("opens the terms of service until the user accepts them", async () => {
        stub_home_page(() => new Response(terms_page));
        await renew();
        await renew();
        expect(open_page.mock.calls).toEqual([
            ["/accounts/accept_terms/"],
            ["/accounts/accept_terms/"],
        ]);
    });

    it("tries again the next time if the page did not load", async () => {
        const fetch_mock = stub_home_page(() => new Response("", {status: 404}));
        await renew();
        const login_page = new Response(app_page);
        Object.defineProperty(login_page, "redirected", {value: true});
        fetch_mock.mockResolvedValueOnce(login_page);
        await renew();
        await renew();
        expect(fetch_mock).toHaveBeenCalledTimes(3);
        expect(open_page).not.toHaveBeenCalled();
    });
});
