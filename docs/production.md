# Running the client on a Zulip server

The client replaces the web app of a Zulip server that you
administer. It has to be served from that server's own address: it
signs in with the server's session cookie, which the browser sends
only there. The Zulip server itself stays unmodified; its nginx
serves one more directory.

These steps are for a server set up with Zulip's
[standard installer](https://zulip.readthedocs.io/en/stable/production/install.html).
They were tried with Zulip 13.5 on Ubuntu 24.04, including an upgrade
with `upgrade-zulip`, going back to Zulip's web app, outgoing email,
and an nginx
[reverse proxy](https://zulip.readthedocs.io/en/stable/production/reverse-proxies.html)
set up as Zulip's guide says, which needs nothing more for this
client. The Docker image, and servers with several hosts, have not
been tried.

## Install

1. Build the client, on any machine with Node.js and pnpm:

   ```console
   $ pnpm install
   $ pnpm build
   ```

2. Copy the build to `/srv/zulip-frontend` on the Zulip server, and
   the nginx configuration to where Zulip's own includes it. Run
   this on the server as root, in a directory that has `dist/` and
   `tools/nginx/zulip-frontend.conf` from this repository:

   ```console
   # mkdir -p /srv/zulip-frontend
   # cp -r dist/. /srv/zulip-frontend/
   # chmod -R a+rX /srv/zulip-frontend
   # cp tools/nginx/zulip-frontend.conf /etc/nginx/zulip-include/app.d/
   # nginx -t && systemctl reload nginx
   ```

3. Open the server's address and log in.

What each address then serves:

| Address             | Served by                                |
| ------------------- | ---------------------------------------- |
| `/`                 | This client                              |
| `/assets/`          | This client's scripts and styles         |
| `/server-pages.css` | The look of the Zulip server's own pages |
| `/zulip-web-app`    | Zulip's own web app                      |
| Everything else     | The Zulip server, as before              |

The server keeps serving its own pages, such as registration,
invitation links, new organizations, password resets and
unsubscribing. nginx adds one line to them, which loads
`/server-pages.css`, so that they look like this client. If that
stylesheet is missing, they look as they do in Zulip.

The mobile apps, bots and integrations are not affected. Links in
emails, and sign-in pages of the server such as `/login/`, lead to
`/` and so to this client.

This client also loads `/zulip-web-app` in the background, once a day
for each user, and after a restart of the server. The server ends a
session two weeks after the last time its own home page was loaded,
and asks people to accept new terms of service there. Without that
address, everyone has to log in again every two weeks, and nobody is
asked to accept the terms.

## Update the client

Build the new version, and copy it over the old one with the pages
last, so that it never names files that are not there yet:

```console
# cp -r dist/assets /srv/zulip-frontend/
# chmod -R a+rX /srv/zulip-frontend
# cp dist/server-pages.css dist/index.html /srv/zulip-frontend/
```

Leave the old files in `assets/`, because pages that are still open
load some of them later. Once those pages have reloaded, you can
delete the old files.

Pages that are open get the new version when they are reloaded. To
make them reload by themselves, once their user is idle, restart the
server:

```console
# su zulip -c '/home/zulip/deployments/current/scripts/restart-server'
```

## Upgrade the Zulip server

Upgrade it as usual. Zulip keeps
[files added to `app.d`](https://zulip.readthedocs.io/en/stable/production/upgrade.html)
when it upgrades. The client says so if the server is too old for it.

## Go back to Zulip's web app

```console
# rm /etc/nginx/zulip-include/app.d/zulip-frontend.conf
# nginx -t && systemctl reload nginx
```

Nobody is logged out, and no data changes.
