# Zulip new frontend

A modern, reactive web client for [Zulip](https://zulip.com).

This is a client-only project. It talks to an unmodified Zulip server
through the documented [REST API](https://zulip.com/api/) and
[real-time events system](https://zulip.com/api/real-time-events),
with no server, database or API changes.

## Status

Stage one, in development. The client is built with SolidJS 2 and
strict TypeScript, and it uses the Frosted visual design.

## Local Zulip server

Development and all tests run against a local Zulip development
server: an unmodified checkout of
[zulip/zulip](https://github.com/zulip/zulip), run with Vagrant and
the Docker provider, as in Zulip's
[recommended development setup](https://zulip.readthedocs.io/en/latest/development/setup-recommended.html).

One-time setup:

1. Install [Docker Desktop](https://docs.docker.com/desktop/) and
   [Vagrant](https://developer.hashicorp.com/vagrant/install), and
   start Docker Desktop.
2. Clone Zulip next to this repository:

   ```console
   $ git clone https://github.com/zulip/zulip.git ../zulip-server
   ```

   To use a checkout somewhere else, set `ZULIP_SERVER_DIR` to its
   path.

Then start and stop the server with:

```console
$ tools/dev-server start
$ tools/dev-server status
$ tools/dev-server stop
```

The first `start` builds the container and provisions it, which takes
20 to 40 minutes. Later starts take about a minute. The server listens
on <http://localhost:9991>, and you can log in as any test user at
<http://localhost:9991/devlogin/>. `stop` halts the container and
keeps its database.

After you pull new changes into the Zulip checkout, run
`vagrant ssh -c 'cd <checkout> && ./tools/provision'` from the
checkout, where `<checkout>` is the checkout's absolute path,
before starting the server again.

Only one Zulip development container can use port 9991 at a time, so
stop any other Zulip development environment first.

### Troubleshooting Vagrant 2.4.1 on macOS

Two bugs in Vagrant 2.4.1 can stop the first `start`:

- The Docker image build fails because Vagrant cannot parse
  BuildKit's output. Run `DOCKER_BUILDKIT=0 tools/dev-server start`.
- Vagrant reports that port 9991 (or 9994) is already in use when
  it is not, because its port check misreads closed ports. Vagrant
  only runs this check when it creates the container. Save this
  wrapper outside the checkout, for example as
  `~/vagrant-port-check-fix.rb`:

  ```ruby
  require "socket"
  require "vagrant/util/is_port_open"

  module LocalPortCheckFix
    def is_port_open?(host, port)
      Socket.tcp(host, port).close
      true
    rescue SystemCallError
      false
    end
  end

  Vagrant::Util::IsPortOpen.singleton_class.prepend(LocalPortCheckFix)
  load File.join(Dir.pwd, "Vagrantfile")
  ```

  Then run
  `VAGRANT_VAGRANTFILE=~/vagrant-port-check-fix.rb tools/dev-server start`
  once. Later starts don't need it.

## Running the client

```console
$ pnpm install
$ pnpm dev
```

This serves the client on <http://localhost:9900>. The Vite dev
server proxies API requests to the local Zulip server, so the
browser sees one origin and the server needs no CORS settings. To use
another server, set `ZULIP_SERVER_URL`, for example
`ZULIP_SERVER_URL=https://chat.example.com pnpm dev`.

To run it on a production Zulip server, see
[docs/production.md](docs/production.md).

## Tests

Run the unit tests with `pnpm test`. They run offline, against API
fixtures.

The end-to-end tests drive the app in a headless Google Chrome with
[Playwright](https://playwright.dev). They need the local Zulip
server, so start it first:

```console
$ tools/dev-server start
$ pnpm test:e2e
```

They use the installed Google Chrome, so no browser download is
needed. They bundle the app, which takes a few seconds, and serve it
on port 9950, so a `pnpm dev` server can keep running, and edits
during a run change nothing. Each test file logs in as its
own development user and posts in new topics in the `Verona`
channel, so the tests can run again on the same data. Set
`ZULIP_SERVER_URL` to run them against another development server. To debug a failure,
record a trace with `pnpm test:e2e --trace on`, and open it with
`pnpm exec playwright show-trace`.

A full run comes close to the server's limit of 200 requests a minute
for each user, and fails in random places when it goes over. To raise
the limit, set `RATE_LIMITING_RULES` in the server's
`zproject/custom_dev_settings.py`, such as `"api_by_user": [(60, 2000)]`.

## Contributing

We follow Zulip's own engineering standards. Before contributing,
read:

- [`AGENTS.md`](AGENTS.md): how to work in this repository (for
  people and AI agents alike).
- [`docs/agents/rules/`](docs/agents/rules/): path-specific rules
  for the server API, frontend code, CSS, testing and manual UI
  checks.

Commit messages use Zulip's format (`area: Imperative sentence.`).
Check them with [gitlint](https://jorisroovers.com/gitlint/), which
reads `.gitlint`.

## License

To be decided. Parts of `AGENTS.md` and `docs/agents/` are adapted from
[zulip/zulip](https://github.com/zulip/zulip), licensed under the
Apache License 2.0.
