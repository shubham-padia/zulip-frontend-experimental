// Whether the server now has a newer version of this app than the
// one the page runs. Zulip's web app reloads the page after every
// server upgrade; this app reloads its data in place, which is
// quicker, unless its own code changed too.

const TIMEOUT_MS = 10_000;

// Builds name each script and stylesheet by its content, so a page
// with others is another version.
function urls_of(page: Document, selector: string, attribute: "src" | "href"): string[] {
    return [...page.querySelectorAll(selector)]
        .map((element) => new URL(element.getAttribute(attribute) ?? "", window.location.href).href)
        .toSorted();
}

function script_urls(page: Document): string[] {
    return urls_of(page, 'script[type="module"][src]', "src");
}

function stylesheet_urls(page: Document): string[] {
    return urls_of(page, 'link[rel="stylesheet"][href]', "href");
}

export async function is_app_outdated(signal: AbortSignal): Promise<boolean> {
    let html: string;
    try {
        const response = await fetch(window.location.pathname, {
            cache: "no-cache",
            signal: AbortSignal.any([signal, AbortSignal.timeout(TIMEOUT_MS)]),
        });
        if (!response.ok) {
            return false;
        }
        html = await response.text();
    } catch {
        // Loading the page would fail too, so keep the one that works.
        return false;
    }
    const page = new DOMParser().parseFromString(html, "text/html");
    const scripts = script_urls(page);
    // Without scripts, the answer is some other page, such as a
    // network's sign-in page.
    if (scripts.length === 0) {
        return false;
    }
    // The running page may have more, which other code, such as a
    // browser extension, added.
    const running = new Set([...script_urls(document), ...stylesheet_urls(document)]);
    return [...scripts, ...stylesheet_urls(page)].some((url) => !running.has(url));
}

/* v8 ignore start -- @preserve jsdom cannot leave a page */
export function reload_page(): void {
    window.location.reload();
}

export function leave_for_page(path: string): void {
    window.location.assign(path);
}
/* v8 ignore stop -- @preserve */
