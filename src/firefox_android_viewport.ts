// Firefox on Android puts its keyboard over the page, and so over the
// compose box, unless the page asks to be resized, as the web app's
// index.html does for it: https://bugzilla.mozilla.org/show_bug.cgi?id=1943053
export function resize_for_firefox_android_keyboard(user_agent: string): void {
    const viewport = document.querySelector<HTMLMetaElement>("meta[name=viewport]");
    if (viewport !== null && /Android.*Firefox\//.test(user_agent)) {
        viewport.content += ", interactive-widget=resizes-content";
    }
}
