import type {ServerResponse} from "node:http";

import {type Connect, type Plugin, build} from "vite";

import {css_minifier_options, css_target} from "./css_target.ts";

const stylesheet = "src/server_pages/server_pages.css";

// The app's own page, and the web app of the Zulip server.
const app_pages = new Set(["/", "/index.html", "/zulip-web-app"]);

// Adds a stylesheet to the pages that come from the Zulip server, as
// tools/nginx/zulip-frontend.conf does in production.
function link_stylesheet(href: string): Connect.NextHandleFunction {
    return (request, response, next) => {
        const {pathname} = new URL(request.url ?? "/", "http://localhost");
        if (!app_pages.has(pathname) && request.headers.accept?.includes("text/html") === true) {
            // Compressed pages could not be changed.
            delete request.headers["accept-encoding"];
            add_to_html_head(response, `<link rel="stylesheet" href="${href}" />`);
        }
        next();
    };
}

function add_to_html_head(response: ServerResponse, tag: string): void {
    const chunks: Buffer[] = [];
    const write = response.write.bind(response);
    const end = response.end.bind(response);

    // Keeps a chunk of a page for later. Anything else is sent as usual.
    function hold(chunk: unknown): boolean {
        const type = response.getHeader("content-type");
        if (response.headersSent || typeof type !== "string" || !type.startsWith("text/html")) {
            return false;
        }
        if (typeof chunk === "string" || chunk instanceof Uint8Array) {
            chunks.push(Buffer.from(chunk));
        }
        return true;
    }

    response.write = (chunk: unknown, ...rest: unknown[]): boolean => {
        if (hold(chunk)) {
            return true;
        }
        const can_take_more: unknown = Reflect.apply(write, response, [chunk, ...rest]);
        return can_take_more === true;
    };
    response.end = (...args: unknown[]): ServerResponse => {
        if (!hold(args[0]) || chunks.length === 0) {
            Reflect.apply(end, response, args);
            return response;
        }
        const page = Buffer.concat(chunks)
            .toString()
            .replace("</head>", () => `${tag}</head>`);
        response.removeHeader("transfer-encoding");
        response.setHeader("content-length", Buffer.byteLength(page));
        return end(page);
    };
}

// The look of the pages that the Zulip server renders itself: a
// stylesheet of its own, whose name never changes, so that the
// server's nginx can add it to them.
export function server_pages(): Plugin {
    let root = "";
    let out_dir = "";
    return {
        name: "server-pages",
        configResolved(config) {
            root = config.root;
            out_dir = config.build.outDir;
        },
        configureServer(server) {
            server.middlewares.use(link_stylesheet(`/${stylesheet}`));
        },
        configurePreviewServer(server) {
            server.middlewares.use(link_stylesheet("/server-pages.css"));
        },
        // A build of its own, as the app's build puts all styles in one
        // file.
        closeBundle: {
            async handler() {
                if (this.environment.config.command !== "build") {
                    return;
                }
                await build({
                    configFile: false,
                    root,
                    logLevel: "warn",
                    css: {lightningcss: css_minifier_options},
                    build: {
                        outDir: out_dir,
                        emptyOutDir: false,
                        copyPublicDir: false,
                        cssTarget: css_target,
                        rolldownOptions: {
                            input: stylesheet,
                            output: {
                                assetFileNames: ({names}) =>
                                    names.some((name) => name.endsWith(".css"))
                                        ? "server-pages.css"
                                        : "assets/[name]-[hash][extname]",
                            },
                        },
                    },
                });
            },
        },
    };
}
