// Whether the server now has a newer version of this app than the
// one the page runs. Zulip's web app reloads the page after every
// server upgrade; this app reloads its data in place, which is
// quicker, unless its own code changed too.

const TIMEOUT_MS = 10_000;

// Builds name each script by its content, so a page with other
// scripts is another version.
function script_urls(page: Document): string[] {
    return [...page.querySelectorAll('script[type="module"][src]')]
        .map((script) => new URL(script.getAttribute("src") ?? "", window.location.href).href)
        .toSorted();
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
    const newest = script_urls(new DOMParser().parseFromString(html, "text/html"));
    const running = script_urls(document);
    // Without scripts, the answer is some other page, such as a
    // network's sign-in page.
    return newest.length > 0 && newest.join(" ") !== running.join(" ");
}

export function reload_page(): void {
    window.location.reload();
}
