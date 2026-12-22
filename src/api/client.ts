import * as z from "zod/mini";

// The credentials for one user on one Zulip server. The client is
// served from the server's own origin, so requests use paths
// relative to it.
export type Account = {
    email: string;
    api_key: string;
};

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

// HTTP Basic auth with the API key. Also accepted outside /api/v1/,
// such as for files under /user_uploads/.
export function authorization_header(account: Account): string {
    const credentials = new TextEncoder().encode(`${account.email}:${account.api_key}`);
    return `Basic ${btoa(String.fromCodePoint(...credentials))}`;
}

export async function api_request<T>(options: {
    account: Account | undefined;
    method: "GET" | "POST" | "PATCH" | "DELETE";
    path: string;
    params?: Params;
    // Sent as the body in place of the params, for file uploads.
    form_data?: FormData;
    schema: z.ZodMiniType<T>;
    signal?: AbortSignal;
}): Promise<T> {
    const params = encode_params(options.params ?? {});
    let url = `/api/v1${options.path}`;
    const headers = new Headers();
    let body: URLSearchParams | FormData | undefined;
    if (options.method === "GET" || options.method === "DELETE") {
        if (params.size > 0) {
            url += `?${params.toString()}`;
        }
    } else {
        body = options.form_data ?? params;
    }
    if (options.account !== undefined) {
        headers.set("Authorization", authorization_header(options.account));
    }

    const response = await fetch(url, {
        method: options.method,
        headers,
        body: body ?? null,
        signal: options.signal ?? null,
    });

    let data: unknown;
    try {
        data = await response.json();
    } catch {
        data = undefined;
    }
    return parse_api_response(response, data, options.schema);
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
