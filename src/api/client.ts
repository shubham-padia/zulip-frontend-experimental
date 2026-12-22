import * as z from "zod/mini";

// The signed-in user of this page. As in the web app, the browser
// authenticates requests with the server's HttpOnly session cookie,
// so there is no key here for a script to steal. The token shows the
// server that a request comes from this page, and changes when anyone
// signs in with this browser. Requests use paths relative to the
// server's origin, which also serves the client.
export type Account = {
    csrf_token: string;
    // Whether nobody is signed in, and the organization lets anyone
    // read its web-public channels.
    is_spectator?: boolean;
};

type SessionRecord = {
    on_lost: () => void;
    // How many times this page asked the server to replace the
    // session, and whether such a request is pending.
    replacements: number;
    replacing: boolean;
};
const session_records = new WeakMap<Account, SessionRecord>();

// Calls on_lost whenever the server answers that the account's
// session is gone: 401 after signing out or a password change
// elsewhere, or CSRF_FAILED after signing in in another tab, perhaps
// as another user. Everything the page shows is then out of date.
export function watch_session(account: Account, on_lost: () => void): void {
    session_records.set(account, {on_lost, replacements: 0, replacing: false});
}

export function report_session_lost(account: Account): void {
    session_records.get(account)?.on_lost();
}

// Runs a request after which the server replaces the session, as a
// password change does. As the web app's channel.ts, requests that
// overlap with it may fail with a 401 that means nothing.
export async function while_replacing_session(
    account: Account,
    request: () => Promise<void>,
): Promise<void> {
    const record = session_records.get(account);
    if (record === undefined) {
        await request();
        return;
    }
    record.replacements += 1;
    record.replacing = true;
    try {
        await request();
    } finally {
        record.replacing = false;
    }
}

// Call when sending a request, and call the result with the error the
// server answered.
export function track_session(account: Account | undefined): (error: ApiError) => void {
    const record = account === undefined ? undefined : session_records.get(account);
    const replacements = record?.replacements;
    const replacing = record?.replacing;
    return (error) => {
        if (record === undefined) {
            return;
        }
        const overlaps =
            replacing === true || record.replacing || record.replacements !== replacements;
        if ((error.http_status === 401 && !overlaps) || error.code === "CSRF_FAILED") {
            record.on_lost();
        }
    };
}

export type ParamValue = string | number | boolean | readonly unknown[] | Record<string, unknown>;
export type Params = Record<string, ParamValue | undefined>;

const error_response_schema = z.object({
    result: z.literal("error"),
    msg: z.string(),
    code: z.optional(z.string()),
    queue_id: z.optional(z.string()),
    // Seconds to wait, with code RATE_LIMIT_HIT.
    "retry-after": z.optional(z.number()),
});

export class ApiError extends Error {
    readonly code: string;
    readonly http_status: number;
    readonly queue_id: string | undefined;
    readonly retry_after: number | undefined;
    // The whole error response, for errors with more fields, such as
    // INVITATION_FAILED.
    readonly body: unknown;

    constructor(options: {
        msg: string;
        code: string;
        http_status: number;
        queue_id?: string;
        retry_after?: number;
        body?: unknown;
    }) {
        super(options.msg);
        this.name = "ApiError";
        this.code = options.code;
        this.http_status = options.http_status;
        this.queue_id = options.queue_id;
        this.retry_after = options.retry_after;
        this.body = options.body;
    }
}

// Zulip encodes array and object parameters as JSON strings, and
// everything else as plain strings.
export function encode_params(params: Params): URLSearchParams {
    const search_params = new URLSearchParams();
    for (const [key, value] of Object.entries(params)) {
        if (value === undefined) {
            continue;
        }
        search_params.append(
            key,
            typeof value === "object" ? JSON.stringify(value) : String(value),
        );
    }
    return search_params;
}

// Requests of a signed-in user go to /json/, which has the endpoints
// of /api/v1/ with the session cookie for authentication.
export async function api_request<T>(options: {
    account: Account | undefined;
    method: "GET" | "POST" | "PATCH" | "DELETE";
    path: string;
    params?: Params;
    // Sent as the body in place of the params, for file uploads.
    form_data?: FormData;
    schema: z.ZodMiniType<T>;
    signal?: AbortSignal;
    // Lets the request finish after the user leaves the page.
    keepalive?: boolean;
}): Promise<T> {
    const params = encode_params(options.params ?? {});
    let url = `${options.account === undefined ? "/api/v1" : "/json"}${options.path}`;
    const headers = new Headers();
    let body: URLSearchParams | FormData | undefined;
    if (options.method === "GET" || options.method === "DELETE") {
        if (params.size > 0) {
            url += `?${params.toString()}`;
        }
    } else {
        body = options.form_data ?? params;
    }
    if (options.account !== undefined && options.method !== "GET") {
        headers.set("X-CSRFToken", options.account.csrf_token);
    }

    const on_error = track_session(options.account);
    const response = await fetch(url, {
        method: options.method,
        headers,
        body: body ?? null,
        signal: options.signal ?? null,
        keepalive: options.keepalive ?? false,
    });

    let data: unknown;
    try {
        data = await response.json();
    } catch {
        data = undefined;
    }
    try {
        return parse_api_response(response, data, options.schema);
    } catch (error) {
        if (error instanceof ApiError) {
            on_error(error);
        }
        throw error;
    }
}

// The result of a request from its status and JSON body, which is
// undefined when the body is not JSON. Errors become ApiErrors.
export function parse_api_response<T>(
    response: {status: number; statusText: string},
    data: unknown,
    schema: z.ZodMiniType<T>,
): T {
    const error = error_response_schema.safeParse(data);
    if (error.success) {
        throw new ApiError({
            msg: error.data.msg,
            // The server omits the code only for generic errors.
            code: error.data.code ?? "BAD_REQUEST",
            http_status: response.status,
            ...(error.data.queue_id !== undefined && {queue_id: error.data.queue_id}),
            ...(error.data["retry-after"] !== undefined && {
                retry_after: error.data["retry-after"],
            }),
            body: data,
        });
    }
    if (data === undefined || response.status < 200 || response.status >= 300) {
        throw new ApiError({
            msg: response.statusText,
            code: "BAD_RESPONSE",
            http_status: response.status,
        });
    }

    return z.parse(schema, data);
}
