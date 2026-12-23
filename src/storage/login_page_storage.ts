// Asks for the login page the next time that the page loads in this
// tab. The page loads anew when a session ends, and someone who has just
// logged out expects the login page, rather than what anyone may see.

const STORAGE_KEY = "zulip_new_frontend.show_login_page";

export function request_login_page(): void {
    try {
        sessionStorage.setItem(STORAGE_KEY, "true");
    } catch {
        // When storage is blocked, the page shows what anyone may see,
        // which has a login button.
    }
}

// Whether the login page was asked for, once.
export function take_login_page_request(): boolean {
    try {
        const is_requested = sessionStorage.getItem(STORAGE_KEY) !== null;
        sessionStorage.removeItem(STORAGE_KEY);
        return is_requested;
    } catch {
        return false;
    }
}
