# Questline B02–B04 · Local Supabase

B02 protects player profiles and preferences. B03 adds shared roadmaps with private per-player progress. B04 adds completion, undo, XP, gold, daily goals, purchases and seasons. The released V5.8 app still uses local saves. Nothing in these steps requires a hosted project or Google credentials.

## Run the tests

From the repository root, use Node 22.13+ and npm.

```sh
npm ci
npm run test:b02
npm run test:b03
npm run test:b04
npx supabase config validate
```

The [Node runner](b02.test.mjs) checks the offline example and exposed schemas, then runs the migrations and [ten SQL checks](tests/database/b02.test.sql) in disposable PostgreSQL via PGlite. It supplies the Auth roles, a minimal `auth.users` table and `auth.uid()`. PostgreSQL enforces the grants, policies and constraints. This test does not exercise Supabase Auth, HTTP requests, or token verification.

The [B03 runner](b03.test.mjs) applies every migration the same way and runs [13 SQL checks](tests/database/b03.test.sql) for roadmap access, private progress, stale saves, cross-map references, stable IDs and request receipts. It then stores the app's sample PDF roadmap and a template map through `create_map`, reads them back with `get_map` and rebuilds them with the B01 `joinMap`. Both runners share the [PGlite fixture](pglite.mjs). It grants default privileges to every API role, so a table or function without explicit revokes fails the checks.

The [B04 runner](b04.test.mjs) runs [14 SQL checks](tests/database/b04.test.sql) for access, retries, proofs, the daily cap, goals, streaks, seasons, purchases and ledger reconciliation. It then plays seeded sequences of 400 moves for two players on one map, sending each move to the server functions and to the app's own `transitionTask`, `rollToDay`, `startNextSeason`, `awardProfile` and `equip`. After every move it compares XP, gold, streak, idle days, season counters, titles, cat position, completions, the activity heatmap and the ledgers. Set `B04_SEED` to replay or explore one sequence. The tests freeze time through `private.clock`. Production must leave that table empty.

## Verify the local stack

Use a running [container runtime supported by the Supabase CLI](https://supabase.com/docs/guides/local-development/cli/getting-started). The CLI is pinned in the lockfile. The project is already initialized in [config.jsonc](config.jsonc). Use the default local target and keep startup output containing local keys private.

```sh
npx supabase start
npx supabase migration up
npm run test:b02:local
npm run test:b03:local
npm run test:b04:local
```

The second command applies any pending migrations to an existing local stack. The [database test](https://supabase.com/docs/guides/database/testing) runs against local Postgres on port 54322. Expect ten passing checks. A and B are approved, C is signed in without approval, and D is anonymous. The test switches database roles and subjects inside one transaction and rolls back its fixtures. No persistent test users or seed credentials are needed. The B03 and B04 tests should report 13 and 14 passing checks with their own fictional accounts and also roll back. Run `npx supabase stop` when finished.

If startup reports a missing container runtime, use the embedded tests until a runtime is available. If the local DB connection is refused, check `npx supabase status` and the port. Keep this workflow local. Do not link a hosted project, use a remote flag or reset a shared database.

## Approve the first test player

1. In [local Studio](http://127.0.0.1:54323), create a fictional test account under **Authentication → Users**. Copy its Auth UUID. A login alone gets no profile.
2. Open the local SQL editor as the database administrator. Replace the UUID placeholder and run the approval once. Use a short reason without secrets or personal information.

```sql
select private.set_beta_admission('<auth-uuid>'::uuid, true, 'First local beta tester');
```

3. Check the decision and generated profile in the same editor. A database administrator can see all rows. Use the SQL tests above to check what a player can see.

```sql
select id, approved, reason, decided_by, decided_at
from private.beta_admission_events
where user_id = '<auth-uuid>'::uuid order by id desc;

select p.user_id, p.handle, p.player_code, s.visibility, s.goal
from public.profiles p join public.preferences s using (user_id)
where p.user_id = '<auth-uuid>'::uuid;
```

4. To suspend this account, run the following as the same administrator. The next protected statement checks the latest decision. Reapproval preserves the profile and preferences.

```sql
select private.set_beta_admission('<auth-uuid>'::uuid, false, 'End of local test');
```

## Contract for later work

- [Admission](migrations/20261217000100_beta_admission.sql) uses an indexed decision history. Only the current Auth subject can be checked by `private.is_admitted()`. The API exposes only `public`. Admission confers no right to approve other users or manage squads. A hard Auth deletion cascades to that user's rows and decision history.
- [Profile access](migrations/20261217000200_player_profiles.sql) requires both active approval and matching `auth.uid()`. Keep both checks in new [row-level security policies](https://supabase.com/docs/guides/database/postgres/row-level-security) and enforce admission separately in any privileged RPC. B03 also needs per-map permissions.
- Owners may update `handle` and `display_name`. Normalize handles like onboarding does, removing an initial @ and lowercasing before submitting 3–24 letters, digits or underscores. The database requires that canonical form. Use the UUID for ownership and the player code only for display or discovery.
- Owners may change `visibility`, `allow_invites`, `show_presence` and `settings`. Since B04 the goal changes only through `set_goal`, because it decides a gold reward. Visibility starts private and cannot grant peer reads in B02. Treat settings as untrusted presentation data. Time zones stay server-controlled so a player cannot move the day boundary. Avatar writes wait for private storage validation.
- [Roadmaps and progress](migrations/20261217000300_roadmaps_and_progress.sql) keep one shared graph per map and one progress row per player. Content changes only through `create_map` and `save_graph`, which check admission, map role, the expected revision and a per-account request receipt. `get_map` returns the B01 snapshot for the caller only. Retired nodes and steps stay in the table so progress keeps its target. See section 4 of the [handoff](../docs/BACKEND-HANDOFF.md) for error codes and decisions.
- To add a fictional member to a local map for manual testing, run `select private.add_map_member('<map-uuid>'::uuid, '<auth-uuid>'::uuid, 'player');` as the administrator. Use `'editor'` to allow graph saves. This stays an administrator operation until B07 adds invitations.
- [Rewards and seasons](migrations/20261217000400_rewards_and_seasons.sql) keep cached totals in `player_totals`, explained by the `xp_events` and `wallet_events` ledgers. Players read their own rows and the catalog but write nothing directly. `complete_task`, `reopen_task`, `set_goal`, `purchase_item`, `start_season`, `get_player` and `see_recap` lock the player's totals row first, roll the day forward and then apply the V5.8 rules. See section 4 of the [handoff](../docs/BACKEND-HANDOFF.md).
- B05 will connect the client. [The configuration template](../.env.example) defaults to offline. Keep private keys, OAuth secrets and database passwords out of Vite and Git. See the [workflow and remaining checks](../docs/BACKEND-HANDOFF.md).
