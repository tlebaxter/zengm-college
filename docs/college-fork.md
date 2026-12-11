# College fork guide

This document describes the collegiate extensions in this personal ZenGM fork.
For setup and licensing, see [README.md](../README.md).

## Where things stand

Football through December 9, 2026 is the playable college experience. The
sections below are the full reference. This section is the short version: what
a new league already does, and what to build next.

### Shipped

- Collegiate mode replaces the draft, trades, and salary cap with a transfer
  portal, a high-school signing class, and a per-school NIL pool that is a hard
  cap. Asks come from the rating chart. Staying, loyalty, and a nearby hometown
  lower them. Cutting a player does not free the rest of that deal.
- Air Force, Army, and Navy stay at a $0 pool, fill through the portal and
  walk-ons, and play Army–Navy after the conference title games.
- The regular season is 13 weeks on the 2026 conference formats, with rivalry
  week last. The postseason is the 24-team College Football Playoff plus the
  2026-27 bowls. The Senior Bowl (East/West by campus longitude) is the last
  playoff game, before the pro-draft pause.
- A linked pro league plays in step with college, stays view-only, has no user
  team, and shows a College column on the draft that highlights the user's
  school. The draft can be watched one pick at a time.
- Rosters show class, eligibility remaining, hometown, and miles to campus. The
  finances UI says Recruiting.

Two limits are part of the current design. Importing a league does not create
the linked pro league. The pro league cannot be played or edited.

### Do this next

1. **Conference realignment.** Prestige, alumni wealth, and conference TV deals
   move schools between conferences. A program that rises can move up. A program
   that falls, or a conference whose TV deal no longer matches its members, can
   lose teams. Prestige has to drift off the real-program baseline first, so
   this follows the current roster and NIL work.
2. **Real team and NIL data for basketball, hockey, and baseball.** The
   collegiate toggle and labels exist. Football is the only sport with the real
   team and NIL database.
3. **Custom awards editor.** Formula-based awards. The field list is under
   College priorities in [TODO](../TODO#college-priorities). It does not block
   college football.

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
  high-school class year. HS is an unsigned recruit. A signed player is a
  freshman that season. Playing burns the current season immediately; a sit
  burns when the season ends, and the next season is the next class. There is
  no redshirt.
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
  boosters. Negotiation uses NIL cap space instead of salary cap. Prestige
  drifts a few points off the program baseline each season. One ordinary year
  does not replace it.
- The college contract range is **$0 to $12 million**. A 55-overall quarterback
  asks about $1.3 million, a 75-overall quarterback about $6 million, and a
  90-overall quarterback $12 million. Asks come from that chart. A larger NIL
  pool does not multiply every ask. Initial rosters pay the chart, with the
  flat 30% stay cut, from the top of the roster until about 75% of the pool is
  used. Everyone else is $0.
- Most deals are one year. A two-year deal costs 1.8 times as much per year, and
  the computer offers it only as a bet that a young player at a scarce position
  gets better. A walk-on whose chart ask is still $0 is kept without a
  negotiation. If he plays and his rating moves, the next ask is the chart.
- Re-signing fills the college position chart (105 in football). A willing
  player whose price fits the pool stays. Cutting him does not free that money:
  the rest of the deal stays on the pool, and the next contract has to fit on
  top. On a normal portal day a school signs up to three players and spends
  about a fifth of the NIL it still has. The last day has no count cap, because
  the asks have already fallen. The stored ask is one number for every school,
  and it reaches $0 on the last portal day. What a school pays is that decayed
  ask. A top Power 4 program pays 90% of it. Any other school at his level pays
  the decayed ask. He is at a program's level when his overall is at or under
  that program's all-time-great rating, and a top Power 4 program is at every
  player's level. A school below his level pays the decayed ask plus a premium
  on the chart while some school at his level still has a roster spot and enough
  NIL for the chart price it would pay: half the chart when he is 1 to 8 overall
  too high, the full chart at 9 to 20, and 1.75 times the chart at 21 or more.
  Hometown and the stay discount change the decayed ask only. They do not remove
  that premium. Re-signing his own school skips the premium. Once no school at
  his level can take him, the premium comes off and the offer is the decayed
  ask, which can be $0. A roster fill cuts him to $0 only when that offer is
  already $0. Otherwise it adds a walk-on.
- At negotiation, staying follows loyalty, playing time, winning, development,
  relatives, and how the program has treated him. A typical returner asks about
  10% under his market demand. A loyal one can ask 25% under. A money-first
  player who does not want to stay can ask 15% over that demand.
- Proximity swings the same market demand. On campus, wanting to stay is about
  15% off, or 25% off with the Hometown trait. Wanting to leave is about 15%
  more. A player who is neutral about home, or who lives outside his recruiting
  range, pays the market price. Mood still decides whether he will sign. It does
  not change the college ask again.
- **Air Force, Army, and Navy** stay at a **$0 NIL pool** even if a saved season
  row or booster math would raise it. A saved season and a generated starting
  roster are stored at $0 too, including a league created under the old Air
  Force budget. Most recruits still ask full price. About
  one in fifty will take 60% of a normal ask to attend an academy, and about one
  in 250 (a military family) will come for **$0 NIL**, and only to an academy.
  During the portal, each ask falls by an even share of what is left that day, so
  every demand reaches $0 on the last day. The pro league still uses a flat
  dollar cut and stops at the minimum salary. Walk-on roster fills zero a player
  only when his offer to that school is already $0, then use generated walk-ons.
  Academies sign through that same window, and when it closes they fill open
  spots with walk-ons the same way every other school does. They do not sign
  transfers. Sophomores can still enter the portal. Juniors, seniors, and
  graduates cannot. Academy players
  remain eligible for the pro draft. Army–Air Force and Navy–Air Force are on
  the regular-season schedule every year. Army–Navy is played every year after
  the conference championships and before the playoff bracket.

Core logic: [`src/common/collegiateNilPool.ts`](../src/common/collegiateNilPool.ts),
[`src/common/collegiatePortalMarket.ts`](../src/common/collegiatePortalMarket.ts),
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

The regular season is 13 weeks: 12 games and one bye. Army and Navy play 11 of
those games, because Army–Navy is after the conference championships. Byes are
spread through the middle of the season. An odd number of teams also leaves one school off the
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
protected games. SEC, ACC, and Big 12 schools also play enough Power Four or Notre Dame
opponents to meet those leagues' non-conference standards. Notre Dame plays
five ACC schools. The annual cross-conference rivalries (Florida–Florida State,
Georgia–Georgia Tech, Clemson–South Carolina, Kentucky–Louisville, Iowa–Iowa
State, and Notre Dame–Navy) are already on the board. FBS independents are not
given a fake conference game against each other.

Preseason for college football is the out-of-conference scheduling step.
Conference games, the service-academy games, and signed contracts are locked.
Open Saturdays can be filled with a home-and-home, a two-for-one, a single buy,
or a neutral-site game, this year or up to eight years out. The other school
can refuse: a Power Four school will not play at an FCS stadium, and it will
not spend a road date in a year when it already has only four conference home
games. Florida–Georgia and Oklahoma–Texas are neutral conference games and
count as a campus home for neither school. A game at Hawaii adds a 13th
regular-season game, which has to be a home game. Guarantees and buyouts post
to the school's cash as their own revenue and expense lines. One win against a
scholarship FCS school counts toward bowl eligibility. A second FCS win, or a
win against a non-scholarship FCS school, does not. Locking the schedule fills
whatever dates are still open.

### Postseason (football)

Football uses the 24-team College Football Playoff that starts in 2027-28, plus
the real 2026-27 bowl slate. Basketball, hockey, and baseball stay on the
normal bracket.

The field is 24 teams, seeded by a selection-committee resume rather than the
standings. A win is worth more against a Power opponent than a Group of Six
opponent, and more against a Group of Six opponent than an FCS opponent. Margin
of victory is not part of that order. When two resumes are tied, schedule
strength, head-to-head, common opponents, an unavailable starting quarterback,
and then team id break the tie. Head-to-head can also swap neighbors whose
resumes are within one ordinary win, and it cannot jump a wider gap. The ACC,
Big Ten, Big 12, and SEC champions get automatic bids. Those conferences do not
play a championship game; the champion is the regular-season leader, even when
another team in the conference has the better resume. The fifth automatic bid
is the highest-ranked team from the American, C-USA, MAC, Mountain West,
Pac-12, or Sun Belt, and it does not have to be a conference champion. Notre
Dame has no automatic bid. The other 19 spots are the highest-ranked teams
left. An FCS team can take one of those spots only after beating an FBS team
that finished at .500 or better, and only when that resume reaches the cut
line. A team that does is removed from the FCS bracket. If that team is the
user's, the playoff bracket is the one on screen. Seeds 1–8 have a first-round
bye and host the second round on campus. Seeds 9–16 host the first round on
campus. The bracket is not reseeded. Quarterfinals and semifinals use the six-year New Year's Six rotation.
The No. 1, No. 2, and No. 3 seeds pick from the bowls the higher seeds left,
and the user's team chooses when it is on the clock. The No. 4 seed is assigned
the last quarterfinal.

The other bowls keep 2026-27 names, cities, dates, tie-ins, and per-team
payouts. Arizona, Arizona State, California, Colorado, Oregon, Stanford, UCLA,
USC, Utah, and Washington stay in the Pac-12 Legacy pool until those bowls have
picked. A bowl bid pays the school, in the same thousands-of-dollars unit as
team cash, through national TV revenue. Making the playoff pays $4 million,
with another $4 million for a quarterfinal, $6 million for a semifinal, and $6
million for the title game. On-campus rounds do not add a check. A bowl counts
as a postseason for prestige and is not labeled "made the playoffs."

Selection Day is a watchable show before any postseason game: seeds from 24 to
1, then the top-four bowl paths, then the other bowls. Next, Play, and Skip
control it. Simming through the playoffs finishes the show and then plays the
games. Each calendar date is one sim day. The first round is before the
December 15 bowls. The Senior Bowl stays last.

[`src/common/collegiateBowls2026.ts`](../src/common/collegiateBowls2026.ts)
[`src/common/collegiateCfp.ts`](../src/common/collegiateCfp.ts)
[`src/common/collegiatePostseason.ts`](../src/common/collegiatePostseason.ts)

### Awards and history

Honor teams use college naming (e.g. All-American, All-Freshman) via
[`src/common/awardDisplayNames.ts`](../src/common/awardDisplayNames.ts). History
views show All-Conference teams in collegiate mode.

When the sport is football and FCS is included, power rankings, league leaders,
player and team stat leaderboards, All-American teams, league-leader awards,
Finals MVP, best record, and the championship are separate for FBS and FCS.
FBS is every team that is not FCS. All-conference awards stay with their
conference.

The Heisman Trophy is one award. An FBS or FCS player can win it. It uses the
outstanding-player score, so any position can win it. The Outland Trophy is
also one award, for the best blocker, and either subdivision can win it.

FCS has its own three national player awards. The Walter Payton Award uses the
offensive score. The Buck Buchanan Award uses the defensive score. The Jerry
Rice Award uses the outstanding-player score and is limited to freshmen, so a
freshman on offense or defense can win it. FCS does not also give the freshman
offensive and defensive awards. FBS keeps Offensive Player of the Year, the
Bronko Nagurski Trophy, and the two freshman awards. The Maxwell Award is not
used for the offensive award, because that trophy is a player-of-the-year
honor, the same job as the Heisman.

Every conference gets a first and second All-Conference team, plus an
All-Conference Freshman team. The roster and score match All-American and
All-Freshman. A conference is already FBS or FCS, so its team is not copied
for the other subdivision. Award races show an FBS conference on the FBS tab
and an FCS conference on the FCS tab.

Each subdivision also awards the main position and specialist honors. FBS uses
the Davey O'Brien (quarterback), Doak Walker (running back), Fred Biletnikoff
(wide receiver), John Mackey (tight end), Dick Butkus (linebacker), Jim Thorpe
(cornerback or safety), Lou Groza (placekicker), Ray Guy (punter), and Jet
(kick or punt returner) awards, plus Defensive Lineman of the Year. FCS scores
the same jobs only against FCS players. FCS has no separate trophy for those
jobs, so the names describe them, such as Placekicker of the Year. A kicker,
punter, or listed position scores only that award. The Jet Award and the FCS
return award go to whoever produces the most return yards and return
touchdowns, at any position.

A league that does not include FCS, and every other sport, keeps one combined
list. Seasons saved before the split still show one combined award set;
rankings and leaders are recomputed from stats, so those split for old seasons
too.

There is **no** user-facing custom-award editor in this fork; that remains under
College priorities in the TODO.

## Linked pro league (feeder system)

When **Linked pro league simulation** is enabled at creation:

1. A second league is created: `{College League Name} Pro`, in **view-only**
   spectator mode, starting in the same preseason as the college league.
2. League list metadata links them: college has `linkedProLid` and
   `feederRole: "college"`; pro has `linkedCollegeLid` and `feederRole: "pro"`.
3. Game attributes on the college league set `feederEnabled: true` and
   `feederProLid` to the pro league id. The pro league sets `feederViewOnly`.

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

The Senior Bowl is still the playoffs phase. It is scheduled after bowls and
the CFP, and **Through playoffs** plays it before the pro draft pause. The play
menu keeps playing that game as the primary action instead of stopping on the
Senior Bowl teams page.

Standalone college (linked pro unchecked) never sees this pause. After bowls,
the CFP, and the Senior Bowl it jumps straight to re-sign / the transfer portal.

1. While you play college days, the linked pro league plays the same number
   of days in the background. Both seasons produce games and standings you can
   open from the **College | Pro** switcher. The pro league has no user team.
   During the draft you can sim one pick, sim to a pick, or sim to the end.
   Outside the draft the Play button stays off. Trades, god mode, and other
   edits stay off.
2. After bowls/CFP, college offseason identifies players leaving (graduation,
   declare). They are removed from rosters only at this point.
3. [`exportCollegiateDraftClass.ts`](../src/worker/core/feeder/exportCollegiateDraftClass.ts)
   queues export rows in meta IndexedDB (`feederDraftExports`), keyed by
   `collegeLid` and season. Each player gets a stable `crossLeagueKey`.
4. If a linked pro league exists, any remaining pro regular-season and playoff
   games are simulated first. Then [`runFeederProOffseason.ts`](../src/worker/core/feeder/runFeederProOffseason.ts)
   **prepares** the draft (import the college class, leave the pro league in the
   draft phase). The college play menu offers **Watch pro draft** or **Until
   re-sign players**. Auto Play skips the watch beat.
5. **Finish** sims any remaining picks, syncs `feederCareer` / `feederProSummary`
   (pick, round, pro team), and advances the pro league through free agency to
   the next preseason. Then college re-sign negotiations open and the HS signing
   class is added as free agents.

### Finding linked leagues

On the main dashboard, linked leagues appear as separate entries sharing the
feeder metadata above. While playing either league, use the **College | Pro**
switcher in the top navbar (and **Linked Simulation** links in the sidebar) to
jump between your college program and the view-only pro league. After the
college season, **Watch pro draft** opens the pro draft, where you can sim
it one pick at a time. You can also skip it and go straight to re-sign. You
play only your college team.

### Limitations

- **Imported leagues** — Feeder auto-setup runs only on fresh league creation
  (`!importLid` in API). Importing a file does not wire up a linked pro league
  automatically.
- **View-only pro league** — You can browse the pro league and step the draft
  one pick at a time. Play, trades, roster moves, settings, and god mode are
  rejected there. The college league is where you control a team. You can watch
  the pro draft before college re-sign, or skip and let it sim.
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

Open work is listed, in order, under [Where things stand](#where-things-stand).
