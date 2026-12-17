# Questline B02 · Local Supabase

B02 protects player profiles and preferences. The released V5.8 app still uses local saves. Nothing in these steps requires a hosted project or Google credentials.

## Run the tests

From the repository root, use Node 22.13+ and npm.

```sh
npm ci
npm run test:b02
npx supabase config validate
```

The [Node runner](b02.test.mjs) checks the offline example and exposed schemas, then runs the migrations and [ten SQL checks](tests/database/b02.test.sql) in disposable PostgreSQL via PGlite. It supplies the Auth roles, a minimal `auth.users` table and `auth.uid()`. PostgreSQL enforces the grants, policies and constraints. This test does not exercise Supabase Auth, HTTP requests, or token verification.

## Verify the local stack

Use a running [container runtime supported by the Supabase CLI](https://supabase.com/docs/guides/local-development/cli/getting-started). The CLI is pinned in the lockfile. The project is already initialized in [config.jsonc](config.jsonc). Use the default local target and keep startup output containing local keys private.

```sh
npx supabase start
npx supabase migration up
npm run test:b02:local
```

The second command applies any pending migrations to an existing local stack. The [database test](https://supabase.com/docs/guides/database/testing) runs against local Postgres on port 54322. Expect ten passing checks. A and B are approved, C is signed in without approval, and D is anonymous. The test switches database roles and subjects inside one transaction and rolls back its fixtures. No persistent test users or seed credentials are needed. Run `npx supabase stop` when finished.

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
- Owners may change `goal`, `visibility`, `allow_invites`, `show_presence` and `settings`. Visibility starts private and cannot grant peer reads in B02. Treat settings as untrusted presentation data. B04 must guard time zones, paid items and reward logic. Avatar writes wait for private storage validation.
- B05 will connect the client. [The configuration template](../.env.example) defaults to offline. Keep private keys, OAuth secrets and database passwords out of Vite and Git. See the [workflow and remaining checks](../docs/BACKEND-HANDOFF.md).
