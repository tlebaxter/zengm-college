# Upstream merge record — December 2026 (completed)

This merge landed on master as `ff307b68e`. Living status for the college fork is [Where things stand](college-fork.md#where-things-stand). The steps below are the record of how the merge was done.

> **For Hermes:** User override is in effect ("do this yourself, don't delegate") — implement directly, no Cursor agent. This plan is the execution spec.

**Goal:** Merge 923 upstream commits into the collegiate fork without changing college logic, preserving pro-league (NFL) and college-league (NCAA) rulesets separately.

**Architecture:** Two-phase merge on a named branch. Phase 1 cherry-picks the 256 zero-overlap commits. Phase 2 merges the remainder and resolves 127 conflicted files hunk-by-hunk (upstream structure wins, college semantics win). Verify with `tsc --build` + `vitest --run` after each phase.

**Tech Stack:** Git, Node 24, pnpm 11, Vitest, TypeScript.

---

## Context (verified 2026-12-08, read-only)

- Repo: `~/Documents/personal_projects/zengm`, branch `master` (clean), fork of `zengm-games/zengm` as `tlebaxter/zengm-college`.
- Merge base: `4ee432c5b` (2026-08-01). Upstream-only: 923 commits. Fork-only: 11 commits (9 college + 2 prior upstream merges).
- Fork footprint: 485 files changed, 299 fork-only additions (college modules, logos, data — always safe).
- Trial merge (`git merge-tree --write-tree master upstream/master`) conflicts in **127 files**: 78 `src/worker/`, 41 `src/ui/`, 6 `src/common/`, plus README/TODO.
- Per-commit triage (by touched files, not hand-read): 256 safe (no fork overlap), 16 overlap-but-auto-mergeable, 651 conflict-touching. Counts sum to 923.
- Upstream themes: Fix ×60, Refactor ×23, DRY ×17, Clean up ×16, Perf ×14, dep upgrades ×25. No single big feature — 4 months of small fixes + UI/table/dropdown refactors + `isSport()` → `__SPORT` + type hardening.
- Triage files from assessment (regenerate in Task 1): `/tmp/fork_files.txt`, `/tmp/upstream_files.txt`, `/tmp/overlap.txt`, `/tmp/conflicts.txt`, `/tmp/safe.txt`, `/tmp/overlap_commits.txt`, `/tmp/conflict_commits.txt`.

## Decisions already made (do not re-ask)

1. **Types/game attributes:** resolve now, deal with silent drift later. Keep both sides' fields; `tsc` catches collisions.
2. **Penalties:** repurpose `getPenalties()` to return upstream's by-play-type record, keeping the runtime college/NFL branch. No new file, no duplicate API. Both rulesets preserved (see Task 7 for code).
3. **Core logic:** hunk-by-hunk, college semantics win, upstream structure wins.
4. **Branch:** `merge/upstream-dec-2026` off master. Never merge straight to master.
5. **Order:** Phase 1 = 256 safe only. Phase 2 = 16 + 651 with resolution. The 16 stay in Phase 2 (they touch fork files).

## Standing rules

- Master stays untouched until the merge branch is fully green.
- Never leave both old and new APIs: if upstream renamed an export the fork calls, re-point the fork helper in the same commit and delete the old path.
- `penalties` definition order controls RNG draws (upstream comment). Never reorder the array; grouping must preserve order.
- Commit after each phase and after each Phase 2 group. Commit messages: `merge: ...` / `resolve: ...`.

---

## Phase 0 — Baseline (before touching anything)

### Task 1: Regenerate triage lists + verify clean state

**Objective:** Reproduce the assessment file sets so Phase 1 has an exact commit list.

**Files:** Read-only. Writes `/tmp/*.txt` only.

**Step 1: Verify clean + fetch**

Run: `cd ~/Documents/personal_projects/zengm && git status --short && git fetch upstream`
Expected: no output from status (clean). Fetch updates `upstream/master` to `bb4ccc3ee` or newer.

**Step 2: Regenerate lists**

Run:

```bash
cd ~/Documents/personal_projects/zengm
git diff --name-only upstream/master...master | sort > /tmp/fork_files.txt
git diff --name-only 4ee432c5b..upstream/master | sort > /tmp/upstream_files.txt
comm -12 /tmp/fork_files.txt /tmp/upstream_files.txt > /tmp/overlap.txt
git merge-tree --write-tree master upstream/master > /tmp/mergetree.txt 2>&1; echo "exit:$?"
awk '/^[0-9]+ /{print $NF}' /tmp/mergetree.txt | sort -u > /tmp/conflicts.txt
wc -l /tmp/fork_files.txt /tmp/upstream_files.txt /tmp/conflicts.txt
```

Expected: ~485 / ~1122 / 127. Exit 1 from merge-tree is normal (conflicts exist).

**Step 3: Classify commits in code**

Run (Python, writes the three buckets):

```python
import subprocess
def run(*a): return subprocess.check_output(a, text=True)
fork_files = set(open('/tmp/fork_files.txt').read().split())
conflict_files = set(open('/tmp/conflicts.txt').read().split())
commits = run('git','log','--format=%H %s','master..upstream/master').strip().split('\n')
safe, overlap, conflict = [], [], []
for line in commits:
    h, subj = line.split(' ',1)
    files = [f for f in run('git','diff-tree','--no-commit-id','--name-only','-r',h).split() if f]
    if any(f in conflict_files for f in files): conflict.append((h,subj))
    elif any(f in fork_files for f in files): overlap.append((h,subj))
    else: safe.append((h,subj))
print(f"safe={len(safe)} overlap={len(overlap)} conflict={len(conflict)} total={len(commits)}")
open('/tmp/safe.txt','w').write('\n'.join(f"{h} {s}" for h,s in safe))
open('/tmp/overlap_commits.txt','w').write('\n'.join(f"{h} {s}" for h,s in overlap))
open('/tmp/conflict_commits.txt','w').write('\n'.join(f"{h} {s}" for h,s in conflict))
```

Expected: `safe=256 overlap=16 conflict=651 total=923` (counts may shift by 1–2 if upstream moved; totals must sum).

**Step 4: Baseline green check on master**

Run: `node --run lint-ts`
Expected: PASS (record any pre-existing errors — they are not merge-caused).

---

## Phase 1 — Safe commits (256)

### Task 2: Create merge branch

Run: `git switch -c merge/upstream-dec-2026`
Expected: new branch off master.

### Task 3: Cherry-pick safe commits in order

**Objective:** Apply only the 256 zero-overlap commits.

**Step 1:** Reverse `/tmp/safe.txt` to chronological order (log lists newest-first). Apply in batches of ~50 to keep failures small:

```bash
cd ~/Documents/personal_projects/zengm
git switch merge/upstream-dec-2026
# chronological list:
git log --format=%H master..upstream/master | tac > /tmp/all_chrono.txt
# safe shas in chrono order:
grep -Ff <(awk '{print $1}' /tmp/safe.txt) /tmp/all_chrono.txt > /tmp/safe_chrono.txt
wc -l /tmp/safe_chrono.txt
```

**Step 2:** Cherry-pick in batches:

```bash
split -l 50 /tmp/safe_chrono.txt /tmp/batch_
for f in /tmp/batch_*; do
  echo "=== $f ==="
  git cherry-pick $(cat $f | tr '\n' ' ') || break
done
git status --short
```

**Step 3:** If a batch fails, inspect: `git cherry-pick --abort`, move the failing SHA(s) from `/tmp/safe_chrono.txt` to a `/tmp/safe_deferred.txt` list (they depend on a Phase 2 commit), and re-run the remainder. Deferred SHAs are applied in Phase 2 after their dependency lands. Never force a pick that conflicts — defer instead.

**Step 4:** Commit the phase (if cherry-picks created individual commits, keep them; add a phase marker):

```bash
git log --oneline master..HEAD | wc -l   # should be ~256 minus deferred
```

### Task 4: Verify Phase 1

Run: `node --run lint-ts` then `node --run test`
Expected: `lint-ts` PASS. `vitest` PASS or only pre-existing failures (compare to Task 1 Step 4 baseline).
Known risk: Phase 1 alone may fail `tsc` if a safe commit depends on a conflict-touching commit's type change (cross-file dependency). If so, note it, proceed to Phase 2, and treat final green as the gate. Do not fix by hand in Phase 1 — that belongs to Phase 2.

---

## Phase 2 — Conflicted + overlap commits (667)

### Task 5: Merge upstream and resolve by group

**Step 1:** Merge (expect conflicts in the 127 files):

```bash
git switch merge/upstream-dec-2026
git merge --no-ff upstream/master
git status --short | grep '^UU' | wc -l   # expect ~127
```

**Step 2:** Resolve groups in this order. For each file: `git diff 4ee432c5b..upstream/master -- <file>` (upstream side) vs `git diff upstream/master...master -- <file>` (fork side), then edit the conflicted file keeping both.

**Group A — Shared types (6 files, highest blast radius, do first):**

- `src/common/types.ts`, `src/common/types.football.ts`, `src/common/types.basketball.ts`, `src/common/types.hockey.ts`, `src/common/defaultGameAttributes.ts`, `src/common/getCols.ts`
- Rule: upstream type hardening + new fields stay; fork college fields (`collegiateMode`, eligibility, NIL, MoodComponents hometown/development/rivals, `GameAttribute` college keys) stay. Check for name collisions on every added field. Run `node --run lint-ts` after this group — it must pass before continuing.

**Group B — Penalties (special, Task 7 below).** Do before Group C so `GameSim.football/index.ts` is consistent.

**Group C — Core sim logic (78 `src/worker/` files):**

- Sub-order: `player/` → `game/` + `GameSim.football/` → `phase/` → `season/` → `team/` → `draft/` + `freeAgents/` → `trade/` → `league/` → `api/` + `views/` + `db/` + `util/`
- Per-file rule: keep every college block (eligibility, NIL, portal, proximity, NCAA OT, targeting); layer upstream null-safety, `__SPORT`, perf, and new helpers around it. Spot-checked `moodComponents.ts` is disjoint (upstream = null-safety + `__SPORT`; fork = proximity block elsewhere) — same pattern expected elsewhere. Files needing closest care (both sides rewrote same function): `player/develop.ts`, `player/genContract.ts`, `player/generate.ts`, `freeAgents/autoSign.ts`, `league/createGameAttributes.ts`, `phase/newPhase*.ts`, `draft/genPlayersWithoutSaving.ts`, `season/awards.ts`, `season/doAwards.*.ts`.
- Run `node --run lint-ts` after each sub-order. Commit per sub-order: `git add -A && git commit -m "resolve: worker/<area> — keep college logic, adopt upstream structure"`.

**Group D — UI (41 `src/ui/` files):**

- Sub-order: `util/` → `components/` → `views/`
- Keep college views/logic (`PlayerCollegeCareer`, `FeederLeagueSwitch`, NewLeague collegiate toggle, PowerRankings SOS). Adopt upstream table/column/dropdown refactors. Closest care: `views/NewLeague/index.tsx` (collegiate toggle must not regress), `views/Player/index.tsx` + `StatsTable.tsx` + `TopStuff.tsx` (college career section), `views/PowerRankings.tsx` (SOS), `views/Roster/TopStuff.tsx`, `views/Schedule.tsx`, `views/Playoffs.tsx`.
- Run `node --run lint-ts` after. Commit: `resolve: ui — keep college views, adopt upstream table/dropdown refactors`.

**Group E — Remaining:** README.md, TODO, `src/worker/api/*`, `src/worker/views/*` not yet covered. README: keep fork's collegiate feature list, add upstream changelog entries. Run full `node --run lint-ts && node --run test`.

### Task 6: Deferred safe commits (if any)

Apply each SHA in `/tmp/safe_deferred.txt` now that Phase 2 dependencies are in:

```bash
git cherry-pick $(cat /tmp/safe_deferred.txt | tr '\n' ' ')
```

Expected: clean. If still conflicting, resolve per Group C/D rules for that file.

### Task 7: Penalties — repurpose `getPenalties()` (both rulesets, no new file)

**Objective:** Pro league keeps NFL penalties; college league keeps NCAA penalties; both use upstream's grouped shape.

**Files:**

- Modify: `src/worker/core/GameSim.football/penalties.ts`
- Modify: `src/worker/core/GameSim.football/index.ts` (one caller, ~line 2780)
- Modify: `src/worker/core/GameSim.football/penalties.test.ts`, `src/worker/core/GameSim.football/penalties.college.test.ts`

**Step 1:** Adopt upstream exports in `penalties.ts`: `export const penalties` + `export const penaltiesByPlayType` (built by filtering in definition order — preserves RNG order). Delete `export default penalties`.

**Step 2:** Change `getPenalties()` to return the grouped record. Current fork signature: `getPenalties(): Penalty[]`. New signature: `getPenaltiesByPlayType(): Record<PenaltyPlayType, Penalty[]>`. Implementation: if `!isCollegiateFootball(g.get("collegiateMode"))`, return `penaltiesByPlayType` directly (pro = NFL, zero transform). Else, transform the base `penalties` array (drop Illegal contact, rename Lowering-the-head → Targeting + `eject: true`, defensive PI → 15 yds, defensive holding → 10 yds), then group by `playTypes` in definition order into a `Record<PenaltyPlayType, Penalty[]>`.

**Step 3:** Update the single caller in `index.ts`: replace `getPenalties().filter(pen => pen.playTypes.includes(playType) && Math.random() < ...)` with `getPenaltiesByPlayType()[playType].filter(pen => Math.random() < ...)` — matching upstream's `penaltiesByPlayType[playType].filter(...)` shape.

**Step 4:** Update tests: `penalties.test.ts` imports `{ penalties }` (upstream shape); `penalties.college.test.ts` asserts college transforms on the grouped output (targeting present with `eject`, Illegal contact absent, PI/holding yardages). Add one pro-league assertion: with `collegiateMode` false, output equals `penaltiesByPlayType` (no transforms).

**Step 5:** Run: `node --run test -- src/worker/core/GameSim.football/penalties.test.ts src/worker/core/GameSim.football/penalties.college.test.ts`
Expected: PASS. Also run the NCAA OT + eligibility tests from the fork's last commit.

### Task 8: Full verification

Run: `node --run lint-ts` then `node --run test`
Expected: both PASS. Any failure: fix in the merge branch, re-run. A clean merge with broken types is not a merge.

### Task 9: Review + land

**Step 1:** `git diff --stat master...merge/upstream-dec-2026` — sanity-check the shape (expect upstream bulk + college blocks intact). `git log --oneline master..merge/upstream-dec-2026 | head -20`.

**Step 2:** On approval only: `git switch master && git merge --no-ff merge/upstream-dec-2026`. Push is a separate explicit approval — do not push in this plan.

**Rollback:** `git branch -D merge/upstream-dec-2026` at any point before landing; master is untouched.

---

## Files likely to change

- All 127 conflicted files (see `/tmp/conflicts.txt`), plus deferred safe commits' files.
- Penalties trio + `index.ts` caller (Task 7).
- No new files except the merge branch itself. No college module deletions.

## Tests / validation

- Per-phase: `node --run lint-ts` (tsc --build), `node --run test` (vitest --run).
- Targeted: `penalties.test.ts`, `penalties.college.test.ts`, NCAA OT tests, eligibility tests, `playersPlus.college.test.ts`.
- Manual smoke (optional, after landing): `SPORT=football node --run dev`, start collegiate league, confirm college teams + toggle; confirm pro league sims with NFL penalties (no targeting).

## Risks, tradeoffs, open questions

- **Silent drift (accepted):** field-name collisions in types won't show until runtime. Mitigation: `tsc` + full vitest; revisit after landing.
- **RNG order:** grouping must preserve `penalties` definition order or sim RNG shifts. Mitigation: build groups by filtering in order (upstream pattern); never sort.
- **Phase 1 may not compile alone** (cross-file deps on Phase 2 types). Mitigation: final green is the gate; Phase 1 is a progress checkpoint.
- **Cherry-pick dependencies:** some safe commits depend on conflict-touching commits. Mitigation: defer-and-apply-later (Task 3 Step 3 / Task 6).
- **Open question (minor):** keep 256 individual cherry-pick commits vs squash into one `merge: safe upstream commits` commit. Recommendation: squash to one commit for reviewability; the individual SHAs remain in `/tmp/safe_chrono.txt` for blame via `git log --grep`.
