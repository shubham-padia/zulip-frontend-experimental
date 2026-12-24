// Requests to the organization's GIF provider, as zulip/zulip's
// tenor_network.ts, klipy_network.ts and giphy_network.ts
// (Apache-2.0). The browser asks the provider directly, with the API
// key the Zulip server gives clients for it.

import * as z from "zod/mini";

import type {Realm} from "../state/realm.ts";
import type {GifProvider} from "../state/types.ts";

export type GifRating = "g" | "pg" | "pg-13" | "r";

// A GIF: a small image for the picker, and the larger one that the
// message links to.
export type Gif = {preview_url: string; insert_url: string};

export type GifPage = {
    gifs: Gif[];
    // Where the next page starts, for the next request.
    next_position: string | undefined;
};

const page_size = 15;

// As the web app's gif_state.get_rating: the highest rating the
// organization allows, or undefined when it turned GIFs off. An
// unknown policy is treated as G.
export function gif_rating(realm: Realm): GifRating | undefined {
    const options = realm.gif_rating_policy_options;
    if (realm.realm_gif_rating_policy === options["disabled"]) {
        return undefined;
    }
    const ratings: GifRating[] = ["pg", "g", "pg-13", "r"];
    return ratings.find((rating) => options[rating] === realm.realm_gif_rating_policy) ?? "g";
}

// The provider to search, or undefined when there is none or the
// organization turned GIFs off.
export function enabled_gif_provider(realm: Realm): GifProvider | undefined {
    return gif_rating(realm) === undefined ? undefined : realm.gif_provider;
}

// Tenor's and KLIPY's content filters for each rating.
const content_filters: Record<GifRating, string> = {
    pg: "medium",
    g: "high",
    r: "off",
    "pg-13": "low",
};

// "en" is "en_US".
function to_klipy_locale(language: string): string {
    try {
        const locale = new Intl.Locale(language).maximize();
        return locale.region === undefined
            ? locale.language
            : `${locale.language}_${locale.region}`;
    } catch {
        return "en_US";
    }
}

// The URL of a page of GIFs: featured (trending, for GIPHY) without a
// query, or search results.
export function gif_request_url(
    provider: GifProvider,
    options: {query: string; position: string | undefined; rating: GifRating; language: string},
): string {
    const query = options.query.trim();
    let url: URL;
    if (provider.name === "giphy") {
        url = new URL(`https://api.giphy.com/v1/gifs/${query === "" ? "trending" : "search"}`);
        url.searchParams.set("api_key", provider.api_key);
        url.searchParams.set("limit", String(page_size));
        url.searchParams.set("offset", options.position ?? "0");
        url.searchParams.set("rating", options.rating);
        url.searchParams.set("fields", "images.downsized_medium,images.fixed_height");
        if (query !== "") {
            url.searchParams.set("q", query);
            url.searchParams.set("lang", options.language);
        }
        return url.href;
    }
    const base =
        provider.name === "tenor" ? "https://tenor.googleapis.com/v2" : "https://api.klipy.com/v2";
    url = new URL(`${base}/${query === "" ? "featured" : "search"}`);
    url.searchParams.set("key", provider.api_key);
    if (provider.name === "tenor") {
        // The web app's client name, as Tenor asks clients to send.
        url.searchParams.set("client_key", "ZulipWeb");
    }
    url.searchParams.set("limit", String(page_size));
    // The small size for the picker, the medium one for the message.
    url.searchParams.set("media_filter", "tinygif,mediumgif");
    url.searchParams.set(
        "locale",
        provider.name === "klipy" ? to_klipy_locale(options.language) : options.language,
    );
    url.searchParams.set("contentfilter", content_filters[options.rating]);
    if (options.position !== undefined) {
        url.searchParams.set("pos", options.position);
    }
    if (query !== "") {
        url.searchParams.set("q", query);
    }
    return url.href;
}

const tenor_response_schema = z.object({
    results: z.array(
        z.object({
            media_formats: z.object({
                tinygif: z.object({url: z.url()}),
                mediumgif: z.object({url: z.url()}),
            }),
        }),
    ),
    // Empty after the last page.
    next: z.string(),
});

const giphy_response_schema = z.object({
    data: z.array(
        z.object({
            images: z.object({
                downsized_medium: z.object({url: z.url()}),
                fixed_height: z.object({url: z.url()}),
            }),
        }),
    ),
    pagination: z.object({total_count: z.number(), count: z.number(), offset: z.number()}),
});

export function parse_gif_page(provider: GifProvider, data: unknown): GifPage {
    if (provider.name === "giphy") {
        const parsed = giphy_response_schema.parse(data);
        const next = parsed.pagination.offset + page_size;
        return {
            gifs: parsed.data.map((gif) => ({
                preview_url: gif.images.fixed_height.url,
                insert_url: gif.images.downsized_medium.url,
            })),
            next_position:
                parsed.data.length === 0 || next >= parsed.pagination.total_count
                    ? undefined
                    : String(next),
        };
    }
    const parsed = tenor_response_schema.parse(data);
    return {
        gifs: parsed.results.map((gif) => ({
            preview_url: gif.media_formats.tinygif.url,
            insert_url: gif.media_formats.mediumgif.url,
        })),
        next_position: parsed.next === "" ? undefined : parsed.next,
    };
}

export async function fetch_gif_page(
    provider: GifProvider,
    options: {query: string; position: string | undefined; rating: GifRating; language: string},
    signal?: AbortSignal,
): Promise<GifPage> {
    const response = await fetch(gif_request_url(provider, options), {
        signal: signal ?? null,
    });
    if (!response.ok) {
        throw new Error(`GIF request failed with status ${response.status}`);
    }
    const data: unknown = await response.json();
    return parse_gif_page(provider, data);
}
