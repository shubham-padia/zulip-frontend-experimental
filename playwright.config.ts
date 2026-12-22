/// <reference types="node" />

import {defineConfig} from "@playwright/test";

// The tests start their own Vite server on this port, so that they
// never reuse a `pnpm dev` server on 9900 that may serve other code.
const port = 9950;

// They run a bundle, as Vite's development server sends each module by
// itself: each test starts with an empty browser cache, and fetching
// over 500 files took longer than a test waits for the first messages.
// It is a development build, so that Solid still checks for mistakes.
const build_dir = `build/e2e-${port}`;

export default defineConfig({
    testDir: "e2e",
    globalSetup: "./e2e/global_setup.ts",
    forbidOnly: process.env["CI"] !== undefined,
    // A flaky test is a bug to fix, not to retry.
    retries: 0,
    reporter: "list",
    use: {
        baseURL: `http://localhost:${port}`,
        // The installed Google Chrome, so that no browser download is
        // needed.
        channel: "chrome",
        headless: true,
        trace: "off",
    },
    webServer: {
        command:
            `vite build --mode development --minify false --logLevel error --outDir ${build_dir} && ` +
            `vite preview --outDir ${build_dir} --port ${port} --strictPort`,
        env: {NODE_ENV: "development"},
        url: `http://localhost:${port}`,
        reuseExistingServer: false,
    },
});
