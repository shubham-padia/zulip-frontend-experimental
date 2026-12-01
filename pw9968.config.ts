/// <reference types="node" />

import {defineConfig} from "@playwright/test";

// The tests start their own Vite server on this port, so that they
// never reuse a `pnpm dev` server on 9900 that may serve other code.
const port = 9968;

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
        command: `vite --port ${port} --strictPort`,
        url: `http://localhost:${port}`,
        reuseExistingServer: false,
    },
});
