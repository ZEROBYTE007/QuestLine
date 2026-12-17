# Questline | Backend design and developer handoff

**Checkpoint · 17 December 2026 · V5.8 → V5.9**

**Status** — Design complete. Backend implementation and deployment pending. Start with **B01** below.

**Baseline** — [QuestLine main at bb8cc1d](https://github.com/ZEROBYTE007/QuestLine/commit/bb8cc1d6594206fc097da556d5ab4c14f2a435ec). This is the inspected local revision. Check for newer commits before editing.

## 1. Start here when taking over

The goal is a private beta for 2–20 friends. A player can compare progress with friends pursuing different goals or join the same roadmap and see each other's cats advance. Every player owns their own checkmarks, XP, proofs and wallet. The first demonstration should use two real accounts in separate browser profiles.

Read the **latest session entry** at the bottom, then the task table in section 9. Use the branch or PR recorded there. If no work branch exists, create one from current main. Never overwrite a teammate's uncommitted files.

```sh
git clone https://github.com/ZEROBYTE007/QuestLine.git
cd QuestLine
git status -sb
git fetch origin
git log -3 --oneline
# New task only, after checking the working tree
git switch main
git pull --ff-only origin main
git switch -c codex/b01-player-progress
npm ci
npm test
npm run dev
```

For an existing checkout skip clone and cd. For a teammate's published work branch use `git switch --track origin/<branch>` on first checkout or `git switch <branch>` if already local. Use Node 22.13+ and npm. Open the URL Vite prints. Demo mode works without credentials. The local checkout inspected here uses the older redirecting GitHub remote. New clones should use the URL above.

**Working agreement** — One owner per task. Claim the task in this file, record the branch, then make a small reviewable change. Publish the work branch through the team's approved Git workflow before switching developers. Local files alone cannot be pulled by a teammate. Never put credentials, real backups, personal data or private PDFs in the repository.

## 2. Current application and proposed boundaries

| Existing code | What to preserve or change |
| --- | --- |
| `src/main.tsx`, `src/store/useGameStore.ts` | React and Zustand render the current player. Route mutations through an adapter so the UI can keep working locally. |
| `src/types/game.ts`, `src/components/map/tasks.ts` | Nodes currently mix content, done and checked. Phase steps can be identified by phase ID plus index. Assign permanent IDs before syncing or reordering. |
| `src/world.js`, `src/Lobby.jsx`, `src/data/mockData.ts` | Teams, other players and scores currently use local data. Replace simulated members, XP-derived friend progress and rival activity in online mode. Keep simulations in demo. |
| `src/components/roadmap/`, `src/store/history.jsx` | Studio edits content. Undo/redo must never restore stale player rewards or another player's progress. |
| `src/pdf/model.js`, `src/pdf/Preview.jsx` | Keep extraction and review local. Upload only the confirmed roadmap after showing what will be shared. |
| `src/store/progress.js`, `season.ts`, `profile.ts` in the same folder | Existing rules and edge cases are the reference for server parity tests. |
| `src/store/migration.ts`, `persistence.ts`, `images.ts`, `src/productivity/Backup.tsx` | Preserve local recovery, IndexedDB images and portable export. Full account backups contain sensitive material. |
| `src/productivity/time.ts`, `src/store/activity.ts` | Preserve focus records and the activity heatmap. Focus does not issue XP. |

**Proposed stack** — React/Vite on a static HTTPS host such as Vercel, Supabase Auth with Google sign-in, Postgres, private Storage, and Realtime. Start with a single project for the beta plus local development. No separate always-running application server planned. These are design choices. No provider account, credentials, paid plan or public URL has been created.

```mermaid
flowchart TD
    UI[React views and Zustand] --> A{Selected mode}
    A -->|Guest or demo| L[Existing local storage and IndexedDB]
    A -->|Online| C[Account-scoped client adapter]
    C --> Auth[Supabase Auth]
    C -->|Queries and commands| API[Authorized database functions]
    API --> DB[(Postgres)]
    C -->|Approved uploads| S[Private Storage]
    DB -->|Committed changes| R[Private Realtime notifications]
    R -->|Invalidate and refetch| C
```

Keep guest, demo and online modes distinct. Only explicit sign-in and import can move personal data online. The standalone HTML must remain usable offline. Keep scope focused on private friends and squads. Public matchmaking, global Arena, paid subscriptions and simultaneous live document editing can wait.

## 3. Database blueprint

These are proposed logical tables and constraints, not executed SQL. Use UUID primary keys unless a composite key is shown, UTC timestamps, foreign keys and explicit deletion rules. Index foreign keys and the actual feed queries. External identity is the authenticated user ID. Handles, player codes and display names may change and must never authorize a request.

```mermaid
erDiagram
    PROFILES ||--o{ FRIENDSHIPS : participates
    PROFILES ||--o{ SQUAD_MEMBERS : joins
    SQUADS ||--|{ SQUAD_MEMBERS : contains
    SQUADS o|--o{ ROADMAPS : shares
    ROADMAPS ||--o{ NODES : contains
    ROADMAPS ||--o{ EDGES : connects
    NODES ||--o{ TASKS : defines
    TASKS ||--o{ TASK_PROGRESS : tracks
    PROFILES ||--o{ TASK_PROGRESS : completes
    PROFILES ||--o{ XP_EVENTS : earns
    PROFILES ||--o{ WALLET_EVENTS : owns
```

| Domain | Tables and invariants |
| --- | --- |
| Identity | `profiles(user_id, handle, player_code, display_name, avatar_key, cat_style)` keyed to auth.users. Unique normalized handle and unique random player code. `preferences(user_id, timezone, goal, visibility, allow_invites, show_presence, settings)` owner-only. Keep email in Auth. |
| Friends | `friendships(low_id, high_id, requester_id, status, updated_at)` unique ordered pair, no self, requester must belong to pair. `blocks(owner_id, target_id)` unique directed pair. Block overrides both directions. |
| Groups | `squads(id, name, mode, capacity)`, `squad_members(squad_id, user_id, role, joined_at, left_at)` unique pair. Exactly one active owner, plus editors and members. Duo 2, Trio 3, Quad 4, Custom up to 20 including owner. Solo maps need no squad. |
| Invitations | `invites(id, creator_id, purpose, squad_id?, token_digest, expires_at, max_uses, revoked_at)`, `invite_uses(invite_id, user_id, used_at)` unique pair. Separate beta admission, friend request and squad enrollment. |
| Content | `roadmaps(id, owner_id, squad_id?, title, category, revision, metadata, archived_at)`. One optional squad per shared map. `nodes(id, map_id, kind, ordinal, title, content, layout, retired_at)`. Keep notes intended for collaborators separate from private player notes. |
| Graph | `edges(map_id, source_id, target_id, handles)` unique endpoint pair. Both endpoints must belong to that map. Reject self-links and dangling references. Use stable IDs, keep layout and display order independent. |
| Playable units | `tasks(id, map_id, node_id, kind, ordinal, base_xp, proof_type, optional, retired_at)`. One per quest, boss or playable phase step. `checklist_items(id, task_id, label, ordinal)` for ordinary checklist steps, which do not earn separate XP. |
| Player state | `map_progress(user_id, map_id, current_node_id, paused, started_on, revision)`, `task_progress(user_id, task_id, done, completed_at, credited_event_id, version)`, `item_checks(user_id, item_id, checked)`. Each pair is unique. Store private deadlines and notes by user and task. |
| Progression | `player_totals(user_id, lifetime_xp, streak, last_active_day, goal_days, coins)`, `seasons(user_id, number, starts_on, ends_on, xp, peak, final_rank, closed_at)`, `daily_activity(user_id, local_day, xp, tasks, goal_claimed, focus_seconds)`. Unique user and period. |
| Ledgers | `xp_events(id, user_id, task_id, season_no, local_day, delta, reason, reverses_id?, command_id)` and `wallet_events(id, user_id, amount, reason, source_key)`. Append reversals. Unique reversal target and unique wallet source per player. Reconcile cached totals against ledger sums. |
| Rewards and focus | `catalog(item_id, price, slot)`, `inventory(user_id, item_id)`, `badges(user_id, badge_id)`, `focus_sessions(id, user_id, task_id?, started_at, ended_at, seconds)`. Unique ownership and at most one running timer per account. |
| Sharing | `proofs(id, owner_id, task_id, object_key?, body?, audience)`, `activity_events(id, actor_id, type, audience, squad_id?, created_at)`. Generate a safe summary instead of copying private task text. `reactions(user_id, event_id, kind)` unique triple. |
| Chat, later | `threads`, `thread_members(thread_id, user_id, last_read_id)`, `messages(id, thread_id, sender_id, body, created_at, deleted_at)`. Index messages by thread, time and ID. Check active membership on every read and send. |
| Recovery | `commands(user_id, request_id, payload_hash, result, created_at)` unique pair. `imports(user_id, source_digest, state, report)` unique pair. Store legacy ID mappings per import. Do not retain raw backups by default. |

Soft-delete referenced tasks. Keep historical awards when content changes. A fork creates new map, node and task IDs with empty progress and no copied rewards. A shared map has one graph and many player records. A private roadmap stays private even when its owner joins a group.

## 4. API and permissions

Use a typed client adapter. Start with `loadSession`, `fetchMap`, `saveGraph`, `completeTask`, `reopenTask`, `listFriends`, `subscribe` and `signOut`. Implement a local adapter and fake online adapter before wiring a hosted project. Commands below are proposed RPC names. Auth provides the actor. Never accept an actor, balance, XP grant or role from the caller as authoritative.

| Command or query | Contract |
| --- | --- |
| `bootstrap()` | Return own profile, preferences, totals, map summaries, active memberships and an update cursor. Paginate activity and messages separately. |
| `save_graph(map_id, expected_revision, changes, request_id)` | Owner/editor only. Validate limits, edges, IDs and XP rules. Commit whole edit or return a revision conflict. Return new revision and ID mappings. |
| `get_map(map_id)` | Return authorized content plus caller's progress. Restrict peer data to permitted phase and summary fields. |
| `complete_task(task_id, expected_version, proof_id?, request_id)` | Apply one atomic transition. Return authoritative state, actual XP delta, goal reward, level, rank and new version. |
| `reopen_task(task_id, expected_version, request_id)` | Reverse eligible credit exactly once or mark practice-only. Preserve the prior award reference. |
| `request_friend(player_code)`, `respond_friend(pair, decision)`, `block_player(target)` | Only the recipient can accept. Prevent duplicates and self-requests. On block remove friendship and pending requests, suppress future contact and invalidate shared summaries. |
| `create_invite(purpose, squad_id?, expiry, uses)`, `redeem_invite(token)` | Return raw token once. Validate and consume in a transaction with capacity and membership checks. Require explicit acceptance. |
| `get_friend_summary(player_id)`, `list_squad_progress(squad_id)` | Return only allowed metrics. Use actual completed units and current phase for each player, never simulated XP percentages. |
| `purchase_item(item_id, request_id)`, `start_season(expected_number, request_id)` | Validate price or day on server. Serialize against the same player's reward operations. |
| `preview_import`, `commit_import`, `export_account`, `delete_account` | Validate first, require confirmation for writes and deletion, reauthenticate for account deletion. Keep a separate local reset action. |

All writes take a request UUID even where omitted above. Scope receipts by actor and compare a canonical payload hash. Same ID and input returns the first result after checking current access. Changed input with that ID returns a conflict. Return stable error codes such as SIGN_IN_REQUIRED, FORBIDDEN, STALE_VERSION, INVALID_PROOF, INVITE_EXPIRED, SQUAD_FULL and RATE_LIMITED. Retry transport failures with the same ID. On conflict refetch and show the user what changed.

**Access rules**

- Default deny. Enable [Postgres row-level security](https://supabase.com/docs/guides/database/postgres/row-level-security) on all exposed tables. Limit grants and function execution. Keep ledgers and internal tables outside exposed schemas. Restrict privileged functions to a fixed search path, fully qualified objects and explicit caller checks.
- Guests and demo users cannot query beta data. Check admission on every protected operation, including after Google sign-in. A valid login alone does not admit a player. Seed the first approved owner through an audited administrator operation.
- Players see their own raw progression. Accepted friends see opted-in summaries. Squad members see shared content and permitted squad progress. Editors can edit content only. Owners control roles and removals. Transfer ownership or archive before the last owner leaves.
- Keep private maps, drafts, PDFs, emails, wallet details, notes, proof images and chat private by default. Make sharing explicit. Allow unfriend, block, leave, revoke invite and hide presence. Explain that shared squad content remains accessible to members.
- Use [private Storage policies](https://supabase.com/docs/guides/storage/security/access-control), per-user object paths and short-lived download URLs after access checks. Validate type, size and ownership. Clean abandoned uploads. Rate limit invites, search, messaging and uploads. Log request IDs and outcomes without tokens or private content.

## 5. End-to-end workflows

### Invite a friend

1. The approved owner creates a single-use link with a proposed 48-hour expiry. Use a cryptographically random token, store its digest and avoid recording it in analytics. Preserve the existing hash router. Exchange the token for a short-lived pending invitation before OAuth and clean the URL.
2. The recipient signs in with Google, sees the inviter, squad name and visibility rules, and accepts or declines. A beta invitation grants app access. Friend and squad consent remain separate actions even if offered together.
3. Lock the invite and squad rows. Check expiry, revocation, account eligibility, blocks, existing membership and capacity. Insert membership and use record in one commit. A retry by the same account returns the previous outcome. A rejected join consumes no seat.
4. Initialize independent progress. The owner and friend open the same graph. The friend's cat starts at the first eligible phase. No other member's completions are copied.

### Complete a quest and update a friend's map

1. Client creates a request UUID, shows pending state and submits the task ID, observed version and optional proof ID. Disable a second click while pending.
2. In one Postgres transaction authenticate, check membership, lock the player's totals and task state in a consistent order, check receipt and version, and resolve the player's day and season from server time. Verify the task is available and proof belongs to this player and task.
3. Apply existing V5.8 rules. Start from base XP, apply the existing 1.25 multiplier at a qualifying seven-day streak, round as the app does and clamp to remaining room under 500 XP per day across all maps. A capped completion still records completion. Use a recorded account time zone for day boundaries. Restrict timezone changes to prevent repeated daily rewards.
4. Update player state, daily total, streak, lifetime XP, season XP, peak, task counts, badges and current phase. Each 500 lifetime XP adds a level. Use the rank thresholds in `src/store/season.ts`. Goal choices are 100, 250 or 400 XP. Award 50 gold once per goal day and 100 extra every seventh goal day. Use unique award keys across seasons.
5. Store receipt, ledger entries and an authorized activity summary in the same commit. Roll back all changes on failure. After commit notify eligible viewers. On timeout the client repeats the same command ID.
6. The other browser refetches a permitted summary and moves the actor's cat. Its own checkmarks, XP, gold and position do not change.

**Worked example** — A has 480 daily XP and a 40 XP task. A receives 20 XP. Two simultaneous requests, even with different request IDs, cannot create a second award. B sees A's progress but still has an unfinished task. A same-day, same-season undo reverses 20 XP. Claimed gold stays claimed. Reopening an older award is practice only.

**Season boundary** — Day 90 stays playable. Capture the final result and reset seasonal counters exactly once on a confirmed manual start or first access after rollover. Preserve lifetime level, progression history, cosmetics, wallet, maps and streak subject to inactivity rules. Manual starts retain the current day's cap and claim. Test skipped days and missed seasons. Use server timestamps for weekly comparisons and document the chosen week boundary. A server-recorded completion is self-reported learning, not independent verification. Exclude imported historical XP from competitive totals.

### Studio, sync and disconnects

- Use optimistic revision checks for graph edits. If two editors start at revision 8 and A saves revision 9, B receives STALE_VERSION. Offer reload, reapply or save a private copy. Do not silently overwrite A.
- Store participant progress separately from graph revisions. A reorder keeps IDs. Retiring a task preserves awards and moves an affected cat to a valid phase. Respect the 300-node and 900-connection limits.
- Use [private Realtime channels](https://supabase.com/docs/guides/realtime/authorization) for user and squad invalidations. Send opaque IDs and revision hints only. Authorize every subsequent read. When membership changes, invalidate prior subscriptions and rotate the channel for remaining members. Presence is optional and temporary.
- Subscribe, fetch a fresh snapshot, then reconcile queued newer revisions. On reconnect or tab resume refetch authoritative state. Ignore duplicate or older versions. Refresh on demand if notifications fail.
- First beta defaults to read-only cached online data during outages. Keep unsent edits as clearly labeled private drafts. Retry only already-submitted commands with their original IDs. No offline competitive grants. Guest mode stays fully local. Never let a service worker cache private API responses across users.
- On sign-out disconnect subscriptions, cancel requests, clear account-specific state and prevent late responses restoring old data. Never clear guest saves as a side effect.

## 6. Move V5.8 users safely

1. Offer a portable JSON export including local image data before migration. Source keys are `questline.v5.8` and `questline.v5.8.demo`. A standalone file and a hosted URL may have separate storage. Provide a file picker on the hosted site.
2. Validate an immutable copy using the existing migration and backup rules plus backend validation. Reject demo imports, synthetic players, fabricated memberships and unsupported future versions. Do not upload simulated chats. Show counts, skipped fields, missing images and conflicts before confirmation.
3. Generate UUID mappings per import for local map, node, step, edge and proof identifiers. Materialize phase-step IDs before any sort. Convert relative due offsets using the saved local day and respect unscheduled tasks. Preserve original node order and evidence links.
4. Import into a new private account space by default. For a populated account offer a content-only copy or cancel. Never sum two wallets. Store historical levels, trophies, badges, owned cosmetics and activity separately from online competitive credit. **Proposed policy** — retain legacy balances in the local backup and a labeled historical snapshot. Start spendable online gold and competitive XP at zero pending a team decision on trusted transfers. Show this consequence before import.
5. Stage images privately, validate records and commit once using the account and source digest. Storage and Postgres do not share a transaction. Keep a manifest to retry missing files or delete orphaned staged uploads. On failure leave the original untouched. Verify counts and sample tasks after reloading in another browser.
6. Test export and restore to a disposable environment before the beta. Plan separate database and file backups, retention and deletion. Keep raw personal exports outside Git.

## 7. Repository layout and environments

Proposed paths, to create during implementation:

```text
src/backend/
  contracts.ts            DTOs, errors and adapter interface
  local.ts                existing guest and demo behavior
  supabase.ts             authenticated client and RPC calls
  realtime.ts             subscriptions, reconnect and sign-out
  import.ts               migration preview and ID mapping
supabase/
  config.toml
  migrations/             ordered schema, policies, functions and indexes
  tests/                  SQL permission and transaction tests
  seed.sql                fictional local accounts and maps only
tests/online/              multi-browser beta scenarios
docs/BACKEND-HANDOFF.md    this design, task board and session record
```

**Proposed migration order** — identity and admission → relationships and invites → squads and maps → tasks and progress → XP, seasons and economy → file metadata and activity → chat. Ship each table with deny-by-default grants, policies and tests in the same migration. Do not edit an already-applied shared migration.

**Future local setup** — B02 owner adds pinned Supabase CLI dev dependency and client library with the lockfile. Follow the [local CLI guide](https://supabase.com/docs/guides/local-development/cli/getting-started). Install a supported container runtime. Run `npx supabase init` once only if configuration is absent, then `npx supabase start` and `npx supabase status`. Use local test accounts. Never run a destructive reset against a shared database.

**Proposed browser configuration** — document placeholders in `.env.example` and ignore `.env.local` before adding credentials. Use `VITE_ONLINE_ENABLED=false` by default, `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY`. Only public client configuration belongs in Vite. Database passwords, privileged keys and OAuth secrets stay in provider settings or server-only secrets. Configure exact local, staging and production callback URLs. Follow [Google sign-in setup](https://supabase.com/docs/guides/auth/social-login/auth-google). Give each developer their own provider access through team invitations.

## 8. Release and rollback

- Use separate local, preview and production configurations. Preview deployments must not write production records. Keep the hosted app behind the online flag and an invitation allowlist until acceptance tests pass.
- Build with `npm run build`. Publish the current Vite output from a clean staging directory. This repository retains older HTML editions in dist, so exclude archived editions from website deployment. Build the offline artifact separately with `npm run standalone`.
- Before deployment review migration diffs, grants and tests. Back up database and objects, test restore, apply compatible additions, deploy the client, then enable the beta for two test accounts. Record environment, migration revision, release commit and test results below. No automatic deployment to production from a feature branch.
- Monitor failed logins, command latency, duplicate award attempts, import failures, database size, image storage, egress and realtime usage. Use opaque request IDs. Review quotas and backup availability before expanding the beta.
- If a release fails, stop affected server writes, disable online mode and restore the prior compatible client. Keep cloud data intact. Apply a forward repair or perform an approved restore after checking data loss risk. Do not silently replace cloud state with guest data.

## 9. Work queue and developer split

All tasks below are **open and unassigned**. Suggested owners are roles. Replace them with actual handles when claimed. B01 and B02 can start in parallel once ID and response types are agreed.

| ID | Suggested owner | Depends on | Deliverable and exit test |
| --- | --- | --- | --- |
| B01 | App | V5.8 | Add typed adapter and pure graph/player split plus reconstruction. Two in-memory players share one graph. Completing A's phase step and reordering it leaves B untouched. Existing tests pass. |
| B02 | Database | V5.8 | Local Supabase project, configuration template, profile and admission migrations, RLS tests. An unapproved account cannot read beta data. |
| B03 | Database | B01, B02 | Map, task and progress tables plus graph RPCs. Reject stale edits and cross-map edges. Round-trip PDF maps and stable phase-step IDs. |
| B04 | Database | B03 | Atomic completion, undo, goal, purchase and season functions. Match local rules and force concurrent retries in tests. |
| B05 | App | B01, B02 | Auth callback, session adapter, sign-out and cloud loading. Two devices see the same profile. Guest and demo remain independent. |
| B06 | Both | B03–B05 | Import preview, private proof uploads, reconciliation and export. Repeat import without duplicating data. |
| B07 | Both | B04, B05 | Friend acceptance, opt-in summaries, squad access, invite links, live cats and reconnect. Two-account demonstration passes. |
| B08 | Release | B06, B07 | Staging, restore drill, permission review and invite-only rollout. Record results and rollback owner. |
| B09 | Later | B08 | Real group chat, direct messages, reactions, moderation and richer leaderboards. |

**First PR scope** — B01 only. Start a fixture with one phase, two playable steps, a linked quest with a checklist and a boss. Prove that a reorder, save and reload preserve the correct player's credit. Keep the existing local storage format readable. Do not require a cloud project for this PR.

## 10. Definition of done

Run `npm test`, `npm run build` and `npm run standalone` for release candidates. Add the database and two-browser tests below as the backend lands. Record actual results and skipped tests. Existing frontend tests cannot establish online correctness.

| Scenario | Required observation |
| --- | --- |
| Accounts A, B and outsider C | C cannot fetch A's data by ID, subscribe to private summaries or access proof objects. B cannot edit A's progress even as squad editor. |
| Friends on different maps | A opts into sharing streak only. B sees streak but no titles or proof text. Unfriend and block revoke permitted reads. |
| Last seat | Two simultaneous join attempts for one seat admit exactly one player. Expired or revoked tokens fail. |
| Shared map | A completes a quest. B sees A's new phase without a reload. B's progress is unchanged. Both states persist on another device. |
| Rewards | Retry, two tabs, capped awards, seventh goal, same-day undo, previous-day review, day 90 and midnight all match reference cases. |
| Edits and permissions | Reorder, delete, undo, fork, owner transfer and editor removal preserve history and enforce access. |
| Network and privacy | Disconnect during save, resume, switch accounts and remove a member during a live session. No stale private data or duplicate reward appears. |
| Migration and recovery | Local and uploaded backups, duplicate imports, corrupt input, missing images and a restore drill preserve originals. |

## 11. Decision record and session log

**Proposed defaults pending owner review before launch** — invitation-only admission, Google login initially, one squad per shared map, summary sharing opt-in, no offline competitive mutations, and historical-only legacy balances. Start with these for isolated fixtures. Resolve the transfer policy, time-zone change rules, hosting region, retention period and operating budget before onboarding real users.

### 2026-12-17 · Design handoff · Codex

- **Starting state** — Local main at bb8cc1d, clean working tree, tracking origin/main. Node v24.18.1 and npm 11.16.0. No Supabase CLI, Docker or psql executable found on PATH during the check.
- **Work performed** — Reviewed V5.8 game types, map task expansion, save keys, progression, awards, package scripts and prior multiplayer requirements. Checked Supabase documentation linked above. Identified positional task IDs and shared node completion as migration risks. Chose independent player rows, stable IDs and a server ledger to address them.
- **Files changed** — Created this design and linked it near the top of README.md. No runtime, dependency, save, build artifact or database changes.
- **Verification** — Ran `npm test` on the existing V5.8 baseline, exit 0. Included Studio, 300-node checks, PDF conversion, saves, seasons, productivity and social fixtures. No live multiplayer, database, deployment, build or device tests were run in this documentation session.
- **Documentation checks** — Confirmed the README link, 11 numbered sections, 9 task rows, paired code fences and spacing with Node. Ran `git diff --check` and checked the working tree for unrelated edits. Passed.
- **Next** — Claim B01. Agree on stable task IDs and the graph/player fixture with B02 owner. No cloud access needed for B01.
- **Publication** — [Handoff on main](https://github.com/ZEROBYTE007/QuestLine/blob/main/docs/BACKEND-HANDOFF.md) · [Commit history](https://github.com/ZEROBYTE007/QuestLine/commits/main/docs/BACKEND-HANDOFF.md). Pull main before claiming B01.

### Copy this entry for every work session

Append a new entry before changing developers. Preserve previous entries. Update the checkpoint at the top and task status in section 9. Link the PR or last published commit, and mark any local-only changes explicitly.

```text
Date and timezone | developer | task ID | status
Starting commit, branch, PR and last published commit
Goal and reproduction steps
Steps actually taken and files changed
Decisions, alternatives considered and reasons
Schema migrations applied, environment and rollback procedure
Configuration variable names changed, never values
Commands run, results, failures, fixes and skipped checks
Manual test accounts by alias, observations and evidence links
Known limitations, blockers and decisions needed
Unpublished work and how to retrieve it
Next owner, first action and concrete pass condition
```
