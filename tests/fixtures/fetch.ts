// A fetch stub that answers by request path, for tests of code that
// calls the Zulip API.

import {vi} from "vitest";

export type FetchRoute = (init: RequestInit) => Response | Promise<Response>;

export function json_response(status: number, body: unknown): Response {
    return Response.json(body, {status});
}

export function success_response(data: Record<string, unknown>): Response {
    return json_response(200, {result: "success", msg: "", ...data});
}

export function request_url(input: RequestInfo | URL): string {
    return input instanceof Request ? input.url : input.toString();
}

export function stub_fetch_routes(
    routes: Record<string, FetchRoute>,
): ReturnType<typeof vi.fn<typeof fetch>> {
    const fetch_mock = vi.fn<typeof fetch>(async (input, init) => {
        const url = request_url(input);
        const path = url.split("?", 1)[0]!;
        const route = routes[path];
        if (route === undefined) {
            throw new Error(`No stubbed route for ${path}`);
        }
        return await route(init ?? {});
    });
    vi.stubGlobal("fetch", fetch_mock);
    return fetch_mock;
}

// Example payloads from zerver/openapi/zulip.yaml.
export const server_settings_payload = {
    realm_url: "http://localhost:9991",
    realm_name: "Zulip Dev",
    realm_icon: "/static/images/logo/zulip-icon-square.svg",
    zulip_feature_level: 527,
};

export const dev_list_users_payload = {
    direct_admins: [
        {email: "iago@zulip.com", realm_url: "http://localhost:9991"},
        {email: "desdemona@zulip.com", realm_url: "http://localhost:9991"},
        {email: "iago@zephyr.example.com", realm_url: "http://zephyr.localhost:9991"},
    ],
    direct_users: [
        {email: "hamlet@zulip.com", realm_url: "http://localhost:9991"},
        {email: "aaron@zulip.com", realm_url: "http://localhost:9991"},
    ],
};

// The form parameters of a stubbed request's body.
export function request_params(init: RequestInit | undefined): Record<string, string> {
    const body = init?.body;
    if (!(body instanceof URLSearchParams)) {
        throw new TypeError("The request has no form body");
    }
    return Object.fromEntries(body);
}

// A redirect that the request asked not to follow, as the browser
// reports it, which the Response constructor cannot make.
export function redirect_response(): Response {
    return Object.defineProperty(new Response(null), "type", {value: "opaqueredirect"});
}

// A page of the server with the CSRF token that its forms need.
export function csrf_page_response(): Response {
    return new Response(
        '<form><input type="hidden" name="csrfmiddlewaretoken" value="test-csrf-token"></form>',
    );
}
