// @vitest-environment jsdom

import {afterEach, expect, it, vi} from "vitest";

import {start_early_register, take_early_register} from "../../src/state/early_register.ts";
import {csrf_page_response, stub_fetch_routes} from "../fixtures/fetch.ts";
import {register_payload} from "../fixtures/server_payloads.ts";

function stub_server(
    register_response: (attempt: number) => Response,
    csrf_response: (attempt: number) => Response = csrf_page_response,
): void {
    let registers = 0;
    let csrf_pages = 0;
    stub_fetch_routes({
        "/json/register"() {
            registers += 1;
            return register_response(registers);
        },
        "/accounts/password/reset/"() {
            csrf_pages += 1;
            return csrf_response(csrf_pages);
        },
    });
}

afterEach(() => {
    vi.unstubAllGlobals();
});

it("gives the early registration once", async () => {
    stub_server((attempt) => Response.json(register_payload({queue_id: `queue ${attempt}`})));
    start_early_register();
    const early = await take_early_register();
    expect(early.account).toEqual({csrf_token: "test-csrf-token"});
    expect((await early.response).queue_id).toBe("queue 1");
    const later = await take_early_register();
    expect((await later.response).queue_id).toBe("queue 2");
});

it("passes on the failure of the early request", async () => {
    stub_server(() =>
        Response.json({result: "error", msg: "", code: "UNAUTHORIZED"}, {status: 401}),
    );
    start_early_register();
    const {response} = await take_early_register();
    await expect(response).rejects.toMatchObject({http_status: 401});
});

it("tries again after the page with the token could not be fetched", async () => {
    stub_server(
        () => Response.json(register_payload({queue_id: "queue"})),
        (attempt) => (attempt === 1 ? new Response("", {status: 502}) : csrf_page_response()),
    );
    start_early_register();
    await expect(take_early_register()).rejects.toMatchObject({http_status: 502});
    const {response} = await take_early_register();
    expect((await response).queue_id).toBe("queue");
});
