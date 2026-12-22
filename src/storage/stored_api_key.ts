// Until the client used the server's session cookie, it kept the
// user's API key in localStorage.
export const API_KEY_STORAGE_KEY = "zulip_new_frontend.account";

// Removes a key left there by an earlier version.
export function clear_stored_api_key(): void {
    try {
        localStorage.removeItem(API_KEY_STORAGE_KEY);
    } catch {
        // Storage that the browser blocks holds no key.
    }
}
