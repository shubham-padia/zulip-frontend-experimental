/// <reference types="node" />

import solid from "@solidjs/vite-plugin";
import {defineConfig} from "vitest/config";

// The Zulip server that the dev server forwards API and media
// requests to. Defaults to the local development server started by
// tools/dev-server.
const zulip_server_url = process.env["ZULIP_SERVER_URL"] ?? "http://localhost:9991";

// Paths served by the Zulip server rather than by this client.
// Forwarding them keeps the client and the server on one origin, as
// they will be in production, so no CORS is needed.
const zulip_server_paths = [
    "/api/",
    "/avatar/",
    // The OAuth flows of call providers, which open in a popup.
    "/calls/",
    "/external_content/",
    "/static/",
    "/thumbnail",
    "/user_avatars/",
    "/user_uploads/",
];

export default defineConfig({
    plugins: [solid()],
    build: {
        // One stylesheet, so that rules keep their order, which code
        // loaded later would change.
        cssCodeSplit: false,
    },
    server: {
        port: 9900,
        strictPort: true,
        proxy: Object.fromEntries(
            zulip_server_paths.map((path) => [
                path,
                {
                    target: zulip_server_url,
                    // The server picks the organization from the Host
                    // header, so send the server's own host name.
                    changeOrigin: true,
                },
            ]),
        ),
    },
    test: {
        include: ["tests/**/*.test.{ts,tsx}"],
        environment: "jsdom",
        coverage: {
            include: ["src/**"],
        },
    },
});
