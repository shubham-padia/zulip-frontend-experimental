// The ways the app leaves its page, for one of the server's or for a
// newer copy of itself. They are apart so that tests, whose pages
// cannot be left, can tell where the app went.

/* v8 ignore start -- @preserve jsdom cannot leave a page */
export function reload_page(): void {
    window.location.reload();
}

export function leave_for_page(url: string): void {
    window.location.assign(url);
}
/* v8 ignore stop -- @preserve */
