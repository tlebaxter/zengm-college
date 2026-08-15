# ZenGM — collegiate fork

Personal fork of [ZenGM](https://zengm.com/) (Basketball GM, Football GM, ZenGM
Baseball, ZenGM Hockey) extended for **collegiate simulation**, especially
college football: real FBS/FCS teams, NIL budgets, 5-for-5 eligibility
rules, a transfer portal instead of a pro-style draft, and an optional linked
pro league that drafts your graduating players in the background.

This repository is for **local development and private use** only. It is not
affiliated with ZenGM, LLC, and is not intended for public redistribution of a
playable fork. See [LICENSE.md](LICENSE.md).

**Full guide:** [docs/college-fork.md](docs/college-fork.md)

Copyright (C) ZenGM, LLC. All rights reserved (upstream). Additional
college-specific data may have separate attribution; see the guide.

## Fork features

- **Collegiate mode** — 5-for-5 eligibility clock, class years, walk-ons, and
  college-specific award naming (All-American, All-Freshman, etc.).
- **NIL finances** — Per-school NIL pool limits anchored to real program data
  (prestige, alumni wealth, booster strength), not a single pro salary cap.
- **Transfer portal** — Player movement during the portal window; high-school
  signing class instead of a draft lottery.
- **College football depth** — FBS/FCS conferences and teams, optional full FCS
  (~257 teams), bowl/CFP postseason, 85–105 man rosters.
- **Linked pro league** — Optionally auto-create a spectator pro league that
  imports graduating college players and simulates a pro draft each offseason.

Collegiate mode can be toggled for other sports, but **football is the fully
built experience**. See the guide for details.

## Who is this for?

Developers running this fork locally to play or extend the college features.
Official ZenGM games are at <https://zengm.com/>.

## Quick start

Install [Node.js](https://nodejs.org/) 24 and [pnpm](https://pnpm.io/) 11, then:

    pnpm install

For the college football experience, use:

    SPORT=football node --run dev

Open the URL printed in the terminal (usually <http://localhost:3000>). Create a
new league and enable **Collegiate Mode** (and optional checkboxes described in
[docs/college-fork.md](docs/college-fork.md)).

Other sports use the same `SPORT` variable (`basketball` is the default if
omitted):

    SPORT=basketball node --run dev
    SPORT=baseball node --run dev
    SPORT=hockey node --run dev

## Upstream relationship

Based on [zengm-games/zengm](https://github.com/zengm-games/zengm). This branch
diverges with collegiate and feeder-league code; changes here are not assumed to
be upstreamable without coordination with ZenGM.

Upstream links:

- Website: <https://zengm.com/>
- Development: <https://github.com/zengm-games/zengm>
- Email: <jeremy@zengm.com>
- [Discord](https://zengm.com/discord/)

## License and contributor license agreement

**This project is NOT open source, but it is also not completely closed. Please
see [LICENSE.md](LICENSE.md) for details.**

If you want to contribute code to **upstream ZenGM**, you must sign a contributor
license agreement:

- [Individual CLA](CLA-individual.md)
- [Entity CLA](CLA-entity.md)

Send a completed form to jeremy@zengm.com with subject line: "Contributor License
Agreement from YOUR_NAME_HERE (GITHUB_USERNAME_HERE)".

College-specific data (for example NIL rankings sourced from [The
Sideline](https://thesideline.co)) is documented in
[docs/college-fork.md](docs/college-fork.md#data-sources-and-attribution).

## Development

### Tests and lint

    node --run lint
    node --run test

Prefix with `SPORT=football` (or another sport) when testing non-basketball
builds.

### Code overview

Single-page app: UI in `src/ui`, game logic in `src/worker`, communicating via
`toUI` / `toWorker`. React + Bootstrap on the UI side; IndexedDB with a hot
cache in `src/worker/db/Cache.ts` for performance.

Collegiate and feeder-specific modules are listed in
[docs/college-fork.md#developer-module-map](docs/college-fork.md#developer-module-map).

### Shared Worker debugging

Game logic runs in a Shared Worker. In Chrome, worker logs appear under
chrome://inspect/#workers → Inspect on `http://localhost/gen/worker.js`. Close
extra tabs before reloading so the worker restarts with your changes.

### Thank you BrowserStack

Shout out to [BrowserStack](https://www.browserstack.com/) for cross-browser
testing (upstream).
