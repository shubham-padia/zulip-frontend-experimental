# Zulip new frontend

A modern, reactive web client for [Zulip](https://zulip.com).

This is a client-only project. It talks to an unmodified Zulip server
through the documented [REST API](https://zulip.com/api/) and
[real-time events system](https://zulip.com/api/real-time-events),
with no server, database or API changes.

## Status

Early planning. The UI framework, build tooling and visual design
have not been chosen yet. There is no application code.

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
checkout, where `<checkout>` is the checkout's absolute path, before starting the server again.

Only one Zulip development container can use port 9991 at a time, so
stop any other Zulip development environment first.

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
