// The loading screen of index.html, before the app's code draws its
// own.

// For links that reload the page. The links themselves would lose the
// view that the address names.
export function reload_page(event: MouseEvent): void {
    event.preventDefault();
    window.location.reload();
}

function first_loading_screen(): HTMLElement | null {
    return document.querySelector<HTMLElement>("#app > .app-status");
}

export function keep_view_on_reload(): void {
    const links = first_loading_screen()?.querySelectorAll<HTMLElement>(":scope a") ?? [];
    for (const link of links) {
        link.addEventListener("click", reload_page);
    }
}

// As the web app's show_loading_error. Once the app has started, it
// shows its own errors.
export function show_loading_error(): void {
    first_loading_screen()?.classList.add("app-loading-failed");
}
