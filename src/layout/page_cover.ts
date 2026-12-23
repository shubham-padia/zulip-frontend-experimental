// Whether a dialog or a full-screen overlay, such as the settings,
// covers the page.
export function is_page_covered(): boolean {
    return document.querySelector("dialog[open], [aria-modal='true']") !== null;
}
