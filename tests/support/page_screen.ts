// Gives jsdom's pages a screen as large as their window; theirs has no
// size.

export {};

if (typeof window !== "undefined") {
    Object.defineProperties(window.screen, {
        width: {value: window.innerWidth, configurable: true},
        height: {value: window.innerHeight, configurable: true},
    });
}
