// Tells pictures that people uploaded from those that were generated for
// people without one. The API doesn't say which is which for other
// users, so this looks at the pictures themselves.

import {
    add_generated_pictures,
    load_generated_pictures,
} from "../storage/generated_pictures_storage.ts";

const GRAVATAR_ORIGIN = "https://secure.gravatar.com";

// Jdenticon, with which the server generates pictures, writes its name
// in them. The server writes uploaded pictures anew, without such texts.
const JDENTICON_MARK = "Software\0Jdenticon";
const MARK_SEARCH_BYTES = 512;

export type PictureKind = "uploaded" | "generated";

// A changed picture has another URL.
const known_kinds = new Map<string, PictureKind>(
    load_generated_pictures().map((url) => [url, "generated"]),
);
// The same picture often shows in many places at once.
const pending_kinds = new Map<string, Promise<PictureKind>>();

function is_gravatar(url: string): boolean {
    return url.startsWith(`${GRAVATAR_ORIGIN}/`);
}

// Gravatar is asked to fail, rather than to generate a picture.
export function picture_src(url: string): string {
    if (!is_gravatar(url)) {
        return url;
    }
    const gravatar_url = new URL(url);
    gravatar_url.searchParams.set("d", "404");
    return gravatar_url.href;
}

export function known_picture_kind(url: string): PictureKind | undefined {
    // Those of the server's own bots, and of users out of reach.
    return url.startsWith("/static/") ? "uploaded" : known_kinds.get(url);
}

async function is_generated_picture(url: string): Promise<boolean> {
    try {
        const response = await fetch(url, {cache: "force-cache"});
        // Where /avatar/{user_id} may lead to.
        if (is_gravatar(response.url)) {
            const own_picture = await fetch(picture_src(response.url));
            return own_picture.status === 404;
        }
        const bytes = new Uint8Array(await response.arrayBuffer());
        const start = new TextDecoder("latin1").decode(bytes.subarray(0, MARK_SEARCH_BYTES));
        return start.includes(JDENTICON_MARK);
    } catch {
        // Such as a picture on another host, which only an <img> can
        // read. It shows as it is.
        return false;
    }
}

// Many pictures load at about the same time, so they are saved together.
const SAVE_DELAY_MS = 1000;
let unsaved_urls: string[] = [];

function save_generated_picture(url: string): void {
    if (unsaved_urls.length === 0) {
        setTimeout(() => {
            add_generated_pictures(unsaved_urls);
            unsaved_urls = [];
        }, SAVE_DELAY_MS);
    }
    unsaved_urls.push(url);
}

async function look_up_picture_kind(url: string): Promise<PictureKind> {
    // A Gravatar that loads is one that the person has.
    const generated = await (is_gravatar(url) ? Promise.resolve(false) : is_generated_picture(url));
    const kind = generated ? "generated" : "uploaded";
    known_kinds.set(url, kind);
    pending_kinds.delete(url);
    if (generated) {
        save_generated_picture(url);
    }
    return kind;
}

// For a picture that has just loaded, which the browser has in its cache.
export async function find_picture_kind(url: string): Promise<PictureKind> {
    const known = known_kinds.get(url);
    if (known !== undefined) {
        return known;
    }
    let pending = pending_kinds.get(url);
    if (pending === undefined) {
        pending = look_up_picture_kind(url);
        pending_kinds.set(url, pending);
    }
    return pending;
}

// Without a connection, a Gravatar fails to load too, so this is not
// remembered.
export function kind_of_failed_picture(url: string): PictureKind {
    return is_gravatar(url) ? "generated" : "uploaded";
}

// For a picture that is not an <img> of its own.
export async function load_picture_kind(url: string): Promise<PictureKind> {
    const image = new Image();
    image.src = picture_src(url);
    try {
        await image.decode();
    } catch {
        return kind_of_failed_picture(url);
    }
    return find_picture_kind(url);
}
