# Collegiate NIL Generation Logic

> **Note:** This is an implementation design document for generated football
> rosters and NIL payrolls. For a player- and developer-facing overview of the
> college fork (collegiate mode, portal, feeder leagues), see
> [docs/college-fork.md](../docs/college-fork.md).

This document captures the intended business logic for generated collegiate football rosters and NIL payrolls. It is meant to preserve the design intent while the implementation evolves.

## Core Intent

Generated college football teams should feel like real college programs with different levels of talent, donor support, and NIL spending power. A large NIL pool should help a program build and retain a stronger roster, but NIL should not behave like a pro salary cap where every team automatically spends up to the same global number.

The existing collegiate talent distribution remains the source of truth for roster quality. NIL generation should follow that distribution, price the roster that was generated, and ensure the final payroll stays under each school's NIL pool.

## Non-Goals

- Do not make every team spend its full NIL pool.
- Do not flatten generated payrolls around the global collegiate salary cap.
- Do not force every rostered player to receive a meaningful NIL amount.
- Do not add explicit position premiums unless existing player value fails to capture positional importance.
- Do not rewrite generated free agent demand logic in the first pass.

## Roster Size Intent

Generated collegiate football teams should be built around full `105`-man rosters, but the hard minimum roster requirement should be `85` players. Teams should be allowed to continue and start the season below 105 as long as they have at least 85 players.

The NIL model should expect many players to have no meaningful NIL deal. Third and fourth string players can commonly be `$0`, especially for smaller programs. Even second string players on low-budget teams may be `$0`.

The roster size model should be football-only. Other collegiate sports should not inherit 105-player max roster behavior or the 85-player floor.

## Talent Distribution

Talent should follow the existing collegiate program distribution already defined in the codebase.

Important implication: NIL pricing should not replace the roster-generation logic. The program profile logic should still decide which schools are more likely to land strong rosters. NIL should then assign contract amounts to the players on those rosters.

If a smaller-budget school lands a standout player through the existing talent distribution, that player should stay there. The NIL allocator should pay that player a meaningful amount without exceeding the school's total NIL pool.

Example: a Boise State-level program can have a star like Ashton Jeanty making a large NIL amount, potentially close to `$1M`, even if most of the roster receives little or no NIL.

## NIL Pool Semantics

The NIL pool is a hard cap, not a target.

Generated payroll must never exceed the school's NIL pool. However, unused NIL budget is allowed and expected. Some programs should spend aggressively, while others should leave more unused space.

Payroll variation should come from:

- School NIL pool size
- Generated roster talent
- Number of players worth paying
- Randomized spending aggressiveness
- Star concentration

The system should avoid any global payroll anchor such as the current collegiate `$15M` salary cap shaping generated payrolls.

## NIL Minimums

The effective minimum NIL contract for generated collegiate players is `$0`.

The global pro-style minimum contract should not force low-budget schools over their NIL pool. Low-budget schools should be able to pay only a handful of top players and leave most depth players at `$0`.

## Allocation Philosophy

NIL allocation should be star-heavy.

The highest-value players on a roster should receive most of the money. Paid depth should scale with budget:

- High-budget programs can pay stars, starters, key rotation players, and some depth.
- Mid-budget programs should pay stars and important contributors.
- Low-budget programs may pay only the top few players.
- Most deep backups should receive minimal or `$0` NIL.

The allocator should use existing player `value` as the primary ranking and weighting signal. No separate position premium should be added initially.

## Star Concentration

The maximum share for one player should vary by program context.

Small-budget programs should be allowed to concentrate more money in one star. In rare cases, a single elite player can take up to roughly `65%` of the school's NIL pool.

Larger programs should usually spread money across more highly paid players. Their best player should normally take a smaller share because the roster has more players worth paying.

## Spending Aggressiveness

Generated teams should not all spend the same percentage of their NIL pool.

Use randomness so some teams are aggressive spenders and others are conservative. Spending should also be constrained by roster talent: a team with few players worth paying may leave a large amount unused.

Possible model:

- Start with a randomized spend target below the NIL pool.
- Reduce the effective spend if the roster does not have enough high-value players.
- Allocate only across a budget-scaled paid group.
- Leave the rest of the roster at `$0`.

The spend target is a guide for allocation, not a requirement to exhaust the NIL pool.

## Free Agents

Generated free agents should keep existing market demand logic for now.

The first implementation should focus on rostered generated players. If free agent demands later distort collegiate seasons, that can be addressed separately.

## Preseason Transfer Portal Leverage

Unsigned collegiate free agents should lose leverage quickly by preseason. Eligibility is perishable, so players without a team should generally prefer finding a roster spot over holding out for meaningful NIL.

Expected preseason behavior:

- Low-value unsigned portal players should commonly ask for `$0`.
- Players with one season of eligibility remaining should receive the steepest markdowns.
- Mid-tier players can still ask for small NIL amounts, but should not hold out for unrealistic money.
- High-value players can keep nonzero asks, but those asks should still be discounted if they remain unsigned at preseason.
- Non-collegiate free agents should not use this eligibility-driven markdown.

## Expected Examples

### High-Budget Contender

A high-budget program with a strong roster might pay many starters and some depth. Payroll can be high, but it still does not need to exhaust the full NIL pool.

Expected pattern:

- Multiple highly paid stars
- Most starters paid
- Some key backups paid
- Deep depth mostly low or `$0`
- Payroll below NIL pool

### Low-Budget Team With No Star

A low-budget roster with no standout player should leave much of its NIL pool unused.

Expected pattern:

- A few modest NIL deals
- Many `$0` players
- Payroll far below national powers
- Payroll below NIL pool

### Low-Budget Team With A Superstar

A smaller program that lands one elite player should be able to concentrate NIL around that player.

Expected pattern:

- Top player may receive a very large share, up to about `65%` of the pool
- A small number of other contributors may receive modest amounts
- Most backups receive `$0`
- Payroll still below NIL pool

## Implementation Implications

The current post-hoc clamp is insufficient because it only reduces over-budget teams. It does not generate NIL amounts from team budget, roster talent, or paid-depth rules.

The implementation should move toward direct assignment:

1. Generate and assign players using existing collegiate talent distribution.
2. For each generated roster, compute the school's NIL pool.
3. Sort players by existing value.
4. Determine paid depth from NIL pool size and roster quality.
5. Assign NIL from scratch using a star-heavy value curve.
6. Allow unpaid players.
7. Guarantee total payroll is at or below the NIL pool.
8. Preserve those generated NIL amounts through league finalization.

The generic hard-cap cleanup that uses the global collegiate salary cap should not shape generated collegiate payrolls.

## Verification Expectations

Tests and smoke checks should verify:

- No generated team exceeds its NIL pool.
- Payrolls are not clustered around the global `$15M` collegiate salary cap.
- Rich programs usually pay more total NIL and more depth.
- Low-budget programs can have many `$0` players.
- A small-budget superstar can receive a large share without exceeding the single-player cap.
- Existing collegiate talent distribution tests continue to pass.
- Generated free agent demands remain governed by existing market logic.
