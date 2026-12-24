import {describe, expect, it} from "vitest";

import {
    enabled_gif_provider,
    gif_rating,
    gif_request_url,
    parse_gif_page,
} from "../../src/compose/gif_network.ts";
import type {Realm} from "../../src/state/realm.ts";
import type {GifProvider} from "../../src/state/types.ts";
import {make_app_state} from "../fixtures/app_state.ts";

const tenor: GifProvider = {name: "tenor", api_key: "tenor-key"};
const klipy: GifProvider = {name: "klipy", api_key: "klipy-key"};
const giphy: GifProvider = {name: "giphy", api_key: "giphy-key"};

function realm(fields: Partial<Realm>): Realm {
    return {...make_app_state().realm, ...fields};
}

function params(url: string): Record<string, string> {
    return Object.fromEntries(new URL(url).searchParams);
}

describe("gif_rating", () => {
    it("is the rating whose option is the policy", () => {
        expect(gif_rating(realm({realm_gif_rating_policy: 3}))).toBe("pg-13");
        expect(gif_rating(realm({realm_gif_rating_policy: 1}))).toBe("g");
    });

    it("is undefined when GIFs are off, and G for an unknown policy", () => {
        expect(gif_rating(realm({realm_gif_rating_policy: 0}))).toBeUndefined();
        expect(gif_rating(realm({realm_gif_rating_policy: 9}))).toBe("g");
    });
});

describe("enabled_gif_provider", () => {
    it("needs a provider and GIFs on", () => {
        expect(enabled_gif_provider(realm({gif_provider: tenor}))).toEqual(tenor);
        expect(enabled_gif_provider(realm({gif_provider: undefined}))).toBeUndefined();
        expect(
            enabled_gif_provider(realm({gif_provider: tenor, realm_gif_rating_policy: 0})),
        ).toBeUndefined();
    });
});

describe("gif_request_url", () => {
    const options = {query: "", position: undefined, rating: "pg" as const, language: "de"};

    it("asks Tenor for featured GIFs and searches, as the web app", () => {
        const featured = gif_request_url(tenor, options);
        expect(featured.split("?", 1)[0]).toBe("https://tenor.googleapis.com/v2/featured");
        expect(params(featured)).toEqual({
            key: "tenor-key",
            client_key: "ZulipWeb",
            limit: "15",
            media_filter: "tinygif,mediumgif",
            locale: "de",
            contentfilter: "medium",
        });
        const search = gif_request_url(tenor, {...options, query: " cats ", position: "abc"});
        expect(search.split("?", 1)[0]).toBe("https://tenor.googleapis.com/v2/search");
        expect(params(search)).toMatchObject({q: "cats", pos: "abc"});
    });

    it("asks KLIPY with its locale", () => {
        const url = gif_request_url(klipy, {...options, rating: "r"});
        expect(url.split("?", 1)[0]).toBe("https://api.klipy.com/v2/featured");
        expect(params(url)).toMatchObject({
            key: "klipy-key",
            locale: "de_DE",
            contentfilter: "off",
        });
        expect(params(url)).not.toHaveProperty("client_key");
        const locale = (language: string): string | undefined =>
            params(gif_request_url(klipy, {...options, language}))["locale"];
        expect(locale("tlh")).toBe("tlh");
        expect(locale("not a language")).toBe("en_US");
    });

    it("asks GIPHY for trending GIFs and searches", () => {
        const trending = gif_request_url(giphy, options);
        expect(trending.split("?", 1)[0]).toBe("https://api.giphy.com/v1/gifs/trending");
        expect(params(trending)).toEqual({
            api_key: "giphy-key",
            limit: "15",
            offset: "0",
            rating: "pg",
            fields: "images.downsized_medium,images.fixed_height",
        });
        const search = gif_request_url(giphy, {...options, query: "dogs", position: "15"});
        expect(search.split("?", 1)[0]).toBe("https://api.giphy.com/v1/gifs/search");
        expect(params(search)).toMatchObject({q: "dogs", lang: "de", offset: "15"});
    });
});

describe("parse_gif_page", () => {
    it("reads Tenor's and KLIPY's results", () => {
        const data = {
            results: [
                {
                    media_formats: {
                        tinygif: {url: "https://media.tenor.com/a/tiny.gif"},
                        mediumgif: {url: "https://media.tenor.com/a/medium.gif"},
                    },
                },
            ],
            next: "next-1",
        };
        expect(parse_gif_page(tenor, data)).toEqual({
            gifs: [
                {
                    preview_url: "https://media.tenor.com/a/tiny.gif",
                    insert_url: "https://media.tenor.com/a/medium.gif",
                },
            ],
            next_position: "next-1",
        });
        expect(parse_gif_page(klipy, {...data, next: ""}).next_position).toBeUndefined();
    });

    it("reads GIPHY's results and stops after the last page", () => {
        const gif = {
            images: {
                downsized_medium: {url: "https://media.giphy.com/a/medium.gif"},
                fixed_height: {url: "https://media.giphy.com/a/fixed.gif"},
            },
        };
        const page = parse_gif_page(giphy, {
            data: [gif],
            pagination: {total_count: 40, count: 1, offset: 15},
        });
        expect(page).toEqual({
            gifs: [
                {
                    preview_url: "https://media.giphy.com/a/fixed.gif",
                    insert_url: "https://media.giphy.com/a/medium.gif",
                },
            ],
            next_position: "30",
        });
        expect(
            parse_gif_page(giphy, {
                data: [gif],
                pagination: {total_count: 31, count: 1, offset: 30},
            }).next_position,
        ).toBeUndefined();
    });

    it("rejects a response of another shape", () => {
        expect(() => parse_gif_page(tenor, {results: "x"})).toThrow();
    });
});
