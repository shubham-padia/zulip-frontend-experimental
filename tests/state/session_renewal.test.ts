// @vitest-environment jsdom

import {afterEach, beforeEach, describe, expect, it, vi} from "vitest";

import type {PageParams} from "../../src/api/server_page.ts";
import {default_page_params} from "../../src/api/server_page.ts";
import {load_page_params, renew_session} from "../../src/state/session_renewal.ts";

const DAY_MS = 24 * 60 * 60 * 1000;
const app_page = "<!doctype html><html><body><div id='app'></div></body></html>";
const terms_page =
    "<!doctype html><html><body><form method='post' action='/accounts/accept_terms/'></form></body></html>";

const on_page_params = vi.fn<(page_params: PageParams) => void>();
const open_page = vi.fn<(path: string) => void>();

function stub_home_page(answer: () => Response): ReturnType<typeof vi.fn> {
    const fetch_mock = vi.fn(async () => {
        await Promise.resolve();
        return answer();
    });
    vi.stubGlobal("fetch", fetch_mock);
    return fetch_mock;
}

async function renew(user_id = 11, server_generation = 1700000000): Promise<boolean> {
    return renew_session({
        user_id,
        server_generation,
        signal: new AbortController().signal,
        open_page,
        on_page_params,
    });
}

beforeEach(() => {
    vi.useFakeTimers({now: new Date("2026-12-22T12:00:00Z")});
});

afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    localStorage.clear();
    open_page.mockReset();
    on_page_params.mockReset();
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

    it("loads the page again after the server restarted", async () => {
        const fetch_mock = stub_home_page(() => new Response(app_page));
        await renew();
        vi.advanceTimersByTime(60_000);
        const restarted_at = Date.now() / 1000;
        vi.advanceTimersByTime(60_000);
        await renew(11, restarted_at);
        expect(fetch_mock).toHaveBeenCalledTimes(2);
        await renew(11, restarted_at);
        expect(fetch_mock).toHaveBeenCalledTimes(2);
    });

    it("tells what the page said when another tab has just loaded it", async () => {
        stub_home_page(() => new Response(app_page));
        await renew();
        on_page_params.mockClear();
        await renew();
        expect(on_page_params).toHaveBeenCalledExactlyOnceWith(default_page_params);
    });

    it("renews again if the clock was ahead the last time", async () => {
        const fetch_mock = stub_home_page(() => new Response(app_page));
        await renew();
        vi.setSystemTime(Date.now() - 30 * DAY_MS);
        await renew();
        expect(fetch_mock).toHaveBeenCalledTimes(2);
    });

    it("opens the terms of service until the user accepts them", async () => {
        const fetch_mock = stub_home_page(() => new Response(terms_page));
        expect(await renew()).toBe(true);
        expect(await renew()).toBe(true);
        expect(open_page.mock.calls).toEqual([
            ["/accounts/accept_terms/"],
            ["/accounts/accept_terms/"],
        ]);
        fetch_mock.mockResolvedValueOnce(new Response(app_page));
        expect(await renew()).toBe(false);
    });

    it("tries again the next time if the page did not load", async () => {
        const fetch_mock = stub_home_page(() => new Response("", {status: 404}));
        await renew();
        const login_page = new Response(app_page);
        Object.defineProperty(login_page, "type", {value: "opaqueredirect"});
        fetch_mock.mockResolvedValueOnce(login_page);
        await renew();
        await renew();
        expect(fetch_mock).toHaveBeenCalledTimes(3);
        expect(open_page).not.toHaveBeenCalled();
    });

    it("keeps what the page tells about the server", async () => {
        const params = JSON.stringify({warn_no_email: true, page_type: "home", state_data: null});
        const page = document.createElement("div");
        page.id = "page-params";
        page.dataset["params"] = params;
        stub_home_page(() => new Response(page.outerHTML));
        expect(load_page_params(11)).toBeUndefined();
        await renew();
        const page_params = {...default_page_params, warn_no_email: true};
        expect(on_page_params.mock.calls).toEqual([[page_params]]);
        expect(load_page_params(11)).toEqual(page_params);
        expect(load_page_params(12)).toBeUndefined();
    });

    it("goes by the defaults when the page does not tell", async () => {
        stub_home_page(() => new Response('<div id="page-params" data-params="?"></div>'));
        await renew();
        expect(on_page_params.mock.calls).toEqual([[default_page_params]]);
    });
});
