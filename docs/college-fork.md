# College fork guide

This document describes the collegiate extensions in this personal ZenGM fork.
For setup and licensing, see [README.md](../README.md).

## What this fork adds

Stock ZenGM is built around pro leagues: drafts, trades, salary caps, and free
agency. Collegiate mode replaces much of that model with college-specific rules.

| Pro ZenGM               | Collegiate mode                                       |
| ----------------------- | ----------------------------------------------------- |
| Draft lottery and draft | Transfer portal + high-school signing class           |
| Salary cap / luxury tax | Per-school NIL pool limit                             |
| Trades                  | Disabled                                              |
| Age and contract norms  | Class year, eligibility remaining, 5-for-5 clock      |
| Pro award names         | All-American, All-Freshman, All-Conference (football) |

Collegiate mode is **not** a reskin. Phase flow, finances, roster generation, and
UI labels change throughout the codebase when `collegiateMode` is true.

### Football vs other sports

| Sport                        | Collegiate support                                                                                                      |
| ---------------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| **Football**                 | Full experience: real FBS/FCS teams, Sideline-anchored NIL, 85–105 rosters, collegiate schedule and bowl/CFP postseason |
| Basketball, hockey, baseball | Collegiate toggle and UI copy (portal labels, award naming); no full real-college team database like football           |

Use `SPORT=football` for the intended college experience.

## Creating a college league

On **New League**, enable:

1. **Collegiate Mode** — Eligibility, NIL budgets, transfer portal, walk-ons, and
   related dynamics (see in-game description on the checkbox).

2. **Linked pro league simulation** (shown when collegiate mode is on) — Default
   on. Auto-creates a companion pro league named `{Your League Name} Pro`, links
   it in league metadata, and each offseason exports graduating/declaring players
   into that league’s draft class. Turn off for a standalone college sim with no
   pro pipeline.

3. **Include FCS Teams** (football only) — All ~259 FBS+FCS programs, including
   Ivy League. Uncheck for a faster FBS-only league (~138 teams). Cannot be
   changed after league creation.

Implementation: [`src/ui/views/NewLeague/index.tsx`](../src/ui/views/NewLeague/index.tsx),
[`src/worker/api/index.ts`](../src/worker/api/index.ts) (feeder setup on create).

## Collegiate gameplay

### Rosters and eligibility

- Players have **class** (Fr, So, Jr, Sr, Grad) and **eligibility remaining**
  on roster, player profile, and negotiation views. Grad is the fifth year.
- **5-for-5** eligibility: five playable seasons within a five-year clock from
  high-school class year. Playing burns the current season immediately; sitting
  burns it when the season rolls over. There is no redshirt.
- Early declare / graduation handling at end of career.
- Football rosters target up to **105** players with a hard minimum of **85** to
  field a team; other sports keep pro-style roster sizes.

Core logic: [`src/common/collegiateEligibility.ts`](../src/common/collegiateEligibility.ts)

### Finances (NIL)

- Each school has a **NIL pool limit** for the season (not a league-wide salary
  cap). Unused pool space is normal; the cap is a ceiling, not a spending target.
- Drivers include **prestige**, **alumni wealth**, and **booster strength**, with
  season-frozen limits and year-over-year alumni drift.
- **League Dashboard** and **Team Finances** show NIL pool, prestige, alumni, and
  boosters. Negotiation uses NIL cap space instead of salary cap.
- Initial generated rosters scale payroll to each school’s pool.

Core logic: [`src/common/collegiateNilPool.ts`](../src/common/collegiateNilPool.ts),
[`src/common/collegiateProgramProfile.ts`](../src/common/collegiateProgramProfile.ts)

Design detail for generated football payrolls:
[`analysis/collegiate-nil-generation.md`](../analysis/collegiate-nil-generation.md)

### Player movement

- **Free Agents** is relabeled **Transfer Portal** in collegiate mode.
- Signings and AI activity are gated to the **portal window** (resign/portal
  phases), not mid-season pro free agency.
- There is **no college draft**. Lottery, draft, and after-draft phases are
  skipped; college leagues do not generate draft picks. Freshmen / HS signing
  class are added to the transfer portal (free agency) when it opens.
- Players stay on the roster through bowls/CFP. They **graduate** or **declare
  for the pro draft** once, immediately after the college season ends and
  **before** the linked pro draft (if any). The transfer portal does not send
  anyone else to that draft.

Phase hooks: [`src/worker/core/phase/newPhaseBeforeDraft.ts`](../src/worker/core/phase/newPhaseBeforeDraft.ts),
[`src/worker/core/phase/newPhaseResignPlayers.ts`](../src/worker/core/phase/newPhaseResignPlayers.ts)

### Trades

All trades are disabled in collegiate mode (user, AI, and UI entry points hidden).

### Schedule (football)

The regular season is 13 weeks: 12 games and one bye. Byes are spread through the
middle of the season. An odd number of teams also leaves one school off the
opener and a different school off rivalry week, because each Saturday needs an
even number of teams. When the league includes FCS, an FBS team's first game is
usually against an FCS opponent. The last week is rivalry week, so the Iron Bowl,
Michigan–Ohio State, and the other designated finales are played on the final
Saturday.

Each conference plays its own 2026 format. The SEC, Big Ten, ACC, and Big 12 play
nine league games. The ACC has 17 teams, so one school plays eight and that short
slate rotates each season. The Pac-12, Ivy League, and any other league small
enough to play everyone once plays a round robin. Larger Group of Six and FCS
leagues play eight conference games. The Sun Belt keeps its East/West schedule:
six divisional games and two cross-division games. Permanent rivals stay on the
slate every year, including the SEC's three annual opponents and the Big Ten's
protected games. SEC and ACC schools also play enough Power Four or Notre Dame
opponents to meet those leagues' non-conference standards. The rest of the
non-conference slate is filled automatically. FBS independents are not given a
fake conference game against each other.

Buying games, multi-year out-of-conference contracts, and buyouts are not
schedulable yet. See [Planned / WIP](#planned--wip).

### Postseason (football)

Bowl games and College Football Playoff structure replace a pure pro bracket
where configured.

[`src/common/collegiatePostseason.ts`](../src/common/collegiatePostseason.ts)

### Awards and history

Honor teams use college naming (e.g. All-American, All-Freshman) via
[`src/common/awardDisplayNames.ts`](../src/common/awardDisplayNames.ts). History
views show All-Conference teams in collegiate mode.

There is **no** user-facing custom-award editor in this fork; that remains on the
internal TODO list.

## Linked pro league (feeder system)

When **Linked pro league simulation** is enabled at creation:

1. A second league is created: `{College League Name} Pro`, in **spectator**
   mode, with standard pro teams and draft.
2. League list metadata links them: college has `linkedProLid` and
   `feederRole: "college"`; pro has `linkedCollegeLid` and `feederRole: "pro"`.
3. Game attributes on the college league set `feederEnabled: true` and
   `feederProLid` to the pro league id.

### Offseason flow

```mermaid
flowchart TD
  playoffs[College playoffs end]
  beforeDraft[Declare_or_graduate]
  hasPro{Linked pro league?}
  resignNow[Resign immediately]
  pause[College pro draft pause]
  watch[Watch pro draft]
  skip[Until re-sign players]
  prepare[prepareFeederProDraft]
  finish[finishFeederProOffseason]
  resign[College re-sign players]
  portal[Portal and HS signing class]

  playoffs --> beforeDraft --> hasPro
  hasPro -->|no standalone| resignNow --> resign
  hasPro -->|yes| prepare --> pause
  pause --> watch
  pause --> skip
  watch --> finish --> resign
  skip --> finish --> resign
  resign --> portal
```

Standalone college (linked pro unchecked) never sees this pause. After bowls/CFP
it still jumps straight to re-sign / the transfer portal.

1. After bowls/CFP, college offseason identifies players leaving (graduation,
   declare). They are removed from rosters only at this point.
2. [`exportCollegiateDraftClass.ts`](../src/worker/core/feeder/exportCollegiateDraftClass.ts)
   queues export rows in meta IndexedDB (`feederDraftExports`), keyed by
   `collegeLid` and season. Each player gets a stable `crossLeagueKey`.
3. If a linked pro league exists, [`runFeederProOffseason.ts`](../src/worker/core/feeder/runFeederProOffseason.ts)
   **prepares** the spectator draft (import, leave the pro league in the draft
   phase). The college play menu offers **Watch pro draft** or **Until re-sign
   players**. Auto Play skips the watch beat.
4. **Finish** sims any remaining picks, syncs `feederCareer` / `feederProSummary`
   (pick, round, pro team), and advances the pro offseason. Then college re-sign
   negotiations open and the HS signing class is added as free agents.

### Finding linked leagues

On the main dashboard, linked leagues appear as separate entries sharing the
feeder metadata above. While playing either league, use the **College | Pro**
switcher in the top navbar (and **Linked Simulation** links in the sidebar) to
jump between your college program and the spectator pro league. After the
college season, **Watch pro draft** opens the spectator draft; you can also
skip it and go straight to re-sign. You normally play only the college league.

### Limitations

- **Imported leagues** — Feeder auto-setup runs only on fresh league creation
  (`!importLid` in API). Importing a file does not wire up a linked pro league
  automatically.
- **Background sim** — The linked pro league is spectator-only; you do not
  control a pro team. You can watch its draft before college re-sign, or skip
  and let it sim.
- **Alumni board** — Available from the college league and sidebar quick links.

Feeder code lives under [`src/worker/core/feeder/`](../src/worker/core/feeder/).

## Data sources and attribution

### College teams and conferences

FBS, FCS, and conference structure for football come from generated data in the
repo:

- [`src/common/collegeDefaultData.ts`](../src/common/collegeDefaultData.ts)
- [`src/worker/data/defaultColleges.ts`](../src/worker/data/defaultColleges.ts)

Conference membership reflects the **2026 season** alignment that took effect on
July 1, 2026: the rebuilt eight-team Pac-12, a ten-team Mountain West, Delaware
and Missouri State in C-USA, North Dakota State and Sacramento State moving up
from the FCS, and Notre Dame and UConn in an FBS Independents grouping. Teams are
classified by `collegiateTier` (`P4`, `G6`, `FCS`) rather than by conference id,
so adding or moving a conference does not break the schedule or postseason.

FCS inclusion is filtered at league creation via
[`src/common/collegiateLeagueSetup.ts`](../src/common/collegiateLeagueSetup.ts).

### NIL pool bases (football)

Per-school NIL spending anchors use rankings from **The Sideline**:

- Source file: [`sideline-nil-rankings.json`](../sideline-nil-rankings.json)
- Compiled budgets: [`src/common/collegeBudgets.ts`](../src/common/collegeBudgets.ts)

Regeneration scripts live under `scratch/` (for example `build_college_budgets.cjs`).
Re-run those after updating the Sideline JSON if you refresh external data.

## Developer module map

| Topic                 | Primary files                                                                                                                                                                                                                                                           |
| --------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Game flags            | `collegiateMode`, `feederEnabled`, `feederProLid` in [`defaultGameAttributes.ts`](../src/common/defaultGameAttributes.ts), [`types.ts`](../src/common/types.ts)                                                                                                         |
| League setup          | [`collegiateLeagueSetup.ts`](../src/common/collegiateLeagueSetup.ts), [`collegeDefaultData.ts`](../src/common/collegeDefaultData.ts)                                                                                                                                    |
| Conference schedule   | [`collegiateScheduleConventions.ts`](../src/common/collegiateScheduleConventions.ts), [`newScheduleGood.ts`](../src/worker/core/season/newScheduleGood.ts)                                                                                                              |
| NIL                   | [`collegiateNilPool.ts`](../src/common/collegiateNilPool.ts), [`collegiateProgramProfile.ts`](../src/common/collegiateProgramProfile.ts), [`collegeBudgets.ts`](../src/common/collegeBudgets.ts)                                                                        |
| Eligibility           | [`collegiateEligibility.ts`](../src/common/collegiateEligibility.ts)                                                                                                                                                                                                    |
| Phases / portal       | [`newPhaseBeforeDraft.ts`](../src/worker/core/phase/newPhaseBeforeDraft.ts), [`newPhaseResignPlayers.ts`](../src/worker/core/phase/newPhaseResignPlayers.ts), [`newPhaseFreeAgency.ts`](../src/worker/core/phase/newPhaseFreeAgency.ts)                                 |
| Feeder / cross-league | [`src/worker/core/feeder/`](../src/worker/core/feeder/), [`feederDraftExports.ts`](../src/worker/db/feederDraftExports.ts), [`crossLeagueKey.ts`](../src/common/crossLeagueKey.ts), [`importDraftClassPlayers.ts`](../src/worker/core/draft/importDraftClassPlayers.ts) |
| Meta DB schema        | [`connectMeta.ts`](../src/worker/db/connectMeta.ts) (`feederDraftExports` store)                                                                                                                                                                                        |
| Award labels          | [`awardDisplayNames.ts`](../src/common/awardDisplayNames.ts)                                                                                                                                                                                                            |
| NIL generation design | [`analysis/collegiate-nil-generation.md`](../analysis/collegiate-nil-generation.md)                                                                                                                                                                                     |

### Architecture reminder

- UI: `src/ui` — React views, `useLocal` for synced game attributes.
- Worker: `src/worker` — simulation, phases, DB; `g.get("collegiateMode")` branches
  behavior widely.
- Meta IndexedDB (league list, feeder exports) is separate from per-league DB.

## Running and testing

```bash
SPORT=football node --run dev
SPORT=football node --run test
SPORT=football node --run lint
```

Collegiate-related tests (non-exhaustive):

- [`src/common/collegiateNilPool.test.ts`](../src/common/collegiateNilPool.test.ts)
- [`src/common/collegiateEligibility.test.ts`](../src/common/collegiateEligibility.test.ts)
- [`src/common/collegiateLeagueSetup.test.ts`](../src/common/collegiateLeagueSetup.test.ts)
- [`src/common/collegiateProgramProfile.test.ts`](../src/common/collegiateProgramProfile.test.ts)
- [`src/common/collegiateScheduleConventions.test.ts`](../src/common/collegiateScheduleConventions.test.ts)
- [`src/worker/core/season/newScheduleGood.football.test.ts`](../src/worker/core/season/newScheduleGood.football.test.ts)

## Planned / WIP

Items tracked internally but **not** shipped as documented features:

- **Custom awards editor** — Formula-based awards; see repo `TODO`.
- **Full collegiate data for basketball/hockey/baseball** — UI mode exists;
  football has the real team/NIL model.
- **User-scheduled out-of-conference games** — Let the user pick and schedule
  their own OOC games, including buy games for smaller programs and for schools
  buying a bigger opponent. Support multi-year agreements and buyouts, and have
  those guarantees and buyouts actually move money on each school's finances.
