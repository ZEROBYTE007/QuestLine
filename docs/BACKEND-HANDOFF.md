# Questline | Backend design and developer handoff

> For the current AWS preview, use the [AWS guide](AWS.md). This document records the earlier Supabase design.

**Checkpoint · 17 December 2026 · V5.8 → V5.9**

**20 December 2026 · Companion update** — The local work following `1375fcb` adds ten free companions. Apply [the companion catalog migration](../supabase/migrations/20261220000100_companion_catalog.sql) after migration 006 for online selection. See the 20 December entry in section 11 for verification and rollout details.

**Status** — [Main at 73945fa](https://github.com/ZEROBYTE007/QuestLine/commit/73945fa61648feca03442e93a2383727e9a63015) includes B01–B05, the 2D and 3D companions, migration 006 with the per-player command limit, the [security guide](SECURITY.md) and local post and chat deletion. Online access is off by default. Embedded and browser fixture checks passed. A full Supabase run and a real Google callback remain open. V5.8 stays offline.

**Baseline** — [Main at f705240](https://github.com/ZEROBYTE007/QuestLine/commit/f705240d4b0197b7e47a6fe41aa831ce0d00fc2f) includes V5.8 and the original design. The [B01 and B02 changes](https://github.com/ZEROBYTE007/QuestLine/compare/f705240...67b2d7a) include the player adapters, database migrations, tests and handoff. Check for newer commits before editing.

## 1. Start here when taking over

The goal is a private beta for 2–20 friends. A player can compare progress with friends pursuing different goals or join the same roadmap and see each other's cats advance. Every player owns their own checkmarks, XP, proofs and wallet. The first demonstration should use two real accounts in separate browser profiles.

Read the latest session entry in section 11 and the task table in section 9. Start with a clean checkout and Node 22.13+ with npm. If you already have a clone, skip the first two commands. Keep any uncommitted work safe.

```sh
git clone https://github.com/ZEROBYTE007/QuestLine.git
cd QuestLine
git status -sb
git fetch origin
git switch main
git pull --ff-only origin main
git log -5 --oneline
npm ci
npm run test:b01
npm run test:b02
npm run test:b03
npm run test:b04
npm run test:b05
npx supabase config validate
npm test
npm run dev
```

If you pulled a changed lockfile, stop Vite and run `npm ci` before restarting `npm run dev`. This installs Three.js for the cat renderer. Open the URL printed by Vite. For a Google callback test, check that the host and port match the configured redirect.

Expect eight B01 tests, two B02 tests including ten SQL checks, two B03 tests including 13 SQL checks, four B04 tests including 14 SQL checks and three parity sequences, and four B05 tests including seven SQL checks. All run without credentials. For the separate browser fixture and live checks, follow the [local setup and approval guide](../supabase/README.md) and record the results in section 11.

**Working agreement** — One owner per task. Claim the task in this file, record the branch, then make a small reviewable change. Publish the work branch through the team's approved Git workflow before switching developers. Local files alone cannot be pulled by a teammate. Never put credentials, real backups, personal data or private PDFs in the repository.

## 2. Current application and proposed boundaries

| Existing code | What to preserve or change |
| --- | --- |
| `src/main.tsx`, `src/store/useGameStore.ts` | React and Zustand render the current player. Route mutations through an adapter so the UI can keep working locally. |
| `src/types/game.ts`, `src/components/map/tasks.ts` | V5.8 nodes combine content and completion. B01 translates local positional aliases into stable IDs at the adapter boundary. Use the IDs in `Graph.nodes[].steps` for commands. |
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

**B01 contract** — [PlayerAdapter](../src/backend/contracts.ts) implements the agreed shape through [local sessions](../src/backend/local.ts) and a [test-only memory backend](../src/backend/memory.ts). See [the fixture](../backend.test.cjs) for a runnable example. The following table is the future RPC design. Auth must provide the actor. Never accept an actor, balance, XP grant or role from the caller as authoritative.

| In B01 today | Boundary to keep in later tasks |
| --- | --- |
| `localAdapter(game)` | An isolated session with `adapter` and `exportGame()`. Export to persist the assigned IDs. Use the existing conflict-aware writer for actual saves. The running UI still uses Zustand, shares the task transition and ID helpers, and does not open a network connection. |
| `identifySteps → splitMap → joinMap` | Allocate missing IDs once before sorting. The split and reconstruction do not mutate their inputs. Key by map ID and task ID. A phase step uses its own ID. A quest or boss uses its node ID. A checklist item cannot earn XP independently. Never use text as an online identifier. |
| `fetchMap(mapId)` | Returns shared `graph` plus the caller's `progress`. Titles, prompts, base XP, resources, layout and edges are shared. Notes, source excerpts, dates, awards, checks and current position stay private. Keep the full private Game and fixture snapshots out of public responses. |
| `saveGraph(graph)` | Send the observed graph revision and move the entire step object. Only an authorized editor can save. Refetch on `STALE_VERSION`. Local `graphRevision` is for adapter saves. Real concurrent server writes and deletion history belong to B03. |
| `completeTask` / `reopenTask` | Pass `{ mapId, taskId, revision }` and proof for challenges. The revision describes content only. Repeating the same desired state is a no-op. B04 still needs progress versions, durable request IDs, validated proofs and a server ledger. |
| `memoryBackend` | The fixture controller seeds one graph and synthetic members. Only hand the bound `connect(id)` adapter to each test player. Save and restore the controller snapshot in tests only. Events carry map ID, revision and change kind. No real authentication, friend discovery, sockets or database access yet. |

**B03 database contract** — [Migration 003](../supabase/migrations/20261217000300_roadmaps_and_progress.sql) stores one shared copy of each roadmap and a separate progress record per player. Clients read tables directly under row-level security but change content only through these functions. All of them check admission first.

| Function | Behaviour |
| --- | --- |
| `create_map(graph, state, request_id)` | Takes the B01 `Graph` and the owner's `PlayerProgress.state`. Node, step and map IDs must be UUIDs. Stores revision 1 and returns `{ mapId, revision, edgeIds }`. Edge IDs are always server UUIDs, so `edgeIds` maps each client edge ID to its stored ID. At most 200 owned maps. |
| `save_graph(map_id, expected_revision, graph, request_id)` | Owner or editor only. Replaces the whole graph atomically or changes nothing. Missing nodes and steps are retired rather than deleted, so progress and credit survive and a later save with the same ID restores them. A node's kind and a step's parent never change. Cats on a retired node move to the first live node. |
| `get_map(map_id)` | Returns the B01 `MapSnapshot`: the live shared graph plus the caller's own progress, in ordinal order. Phase step checks come from task completions. Quest and boss checklist checks are private UI state. |

Errors use stable messages with HTTP-mapped SQLSTATEs: `SIGN_IN_REQUIRED` 401, `FORBIDDEN` 403, `NOT_FOUND` 404, `STALE_VERSION`, `MAP_EXISTS` and `REQUEST_CONFLICT` 409, and `INVALID_GRAPH`, `INVALID_EDGE`, `IDENTITY_CHANGED`, `INVALID_REQUEST` and `MAP_LIMIT` 422. Outsiders get `NOT_FOUND` for maps they cannot see. Request receipts are scoped to the account and compare a SHA-256 payload hash. Players may write their own pause, start and archive state, checklist checks and plans (`due_on`, `notes`, `source`) directly. `task_progress` is read-only to clients until B04 adds the completion functions. `private.add_map_member` is an administrator operation until B07 adds invitations.

**B04 reward contract** — [Migration 004](../supabase/migrations/20261217000400_rewards_and_seasons.sql) ports `transitionTask`, `rollToDay`, `startNextSeason`, `awardProfile` and `equip` to the server. Clients read their own `player_totals`, `xp_events`, `wallet_events`, `season_results`, `daily_activity` and `proofs`, plus the shared `catalog`. They write none of them directly. Every function below locks the caller's totals row first. One player's reward commands therefore run one at a time, and two simultaneous completions cannot award twice, whatever their request IDs. Each function then rolls the player's local day forward (time zone from `preferences`, server-controlled) before applying the rules.

| Function | Behaviour |
| --- | --- |
| `complete_task(map_id, task_id, expected_version, proof, request_id)` / `reopen_task(map_id, task_id, expected_version, request_id)` | `task_id` is a quest, boss or phase-step ID. `expected_version` is the task `version` from `get_map`, or 0 for an untouched task. Asking for the state the task is already in returns a no-op result. Otherwise a different version is `STALE_VERSION`. A paused, archived or not-yet-started map is `MAP_LOCKED`. Bosses and challenges need `proof` `{detail, link}` matching their `proofType`. Image proofs wait for B06. Returns `{done, version, xp, review, current, gold, badges, player}`. |
| `set_goal(goal, request_id)` | 100, 250 or 400, else `INVALID_GOAL`. It can pay today's goal at once. Direct updates of `preferences.goal` are now revoked. |
| `purchase_item(item_id, request_id)` | Buys an item if needed and wears it. Owned and free items cost nothing. Errors: `INSUFFICIENT_GOLD` 409, `UNKNOWN_ITEM` 422. |
| `start_season(expected_number, request_id)` | Only on day 90 (`SEASON_NOT_OVER` otherwise) and for the current number (`STALE_VERSION` otherwise). Archives the season once and keeps today's cap and goal claim. |
| `get_player()` / `see_recap(number)` | Roll forward and return totals, level, rank, season history, the last 30 gold entries and any due recap. These are idempotent, so they take no request ID. |

Rules kept from V5.8:
- XP is base XP, times 1.25 at a streak of 7 or more, rounded half up, then clamped to the room under 500 per day. A capped completion still records a zero award.
- A phase splits its XP over its live steps by position.
- A same-day, same-season undo reverses `min(season XP, daily XP, award)` and restores the checklist from before the completion. When the day returns to its starting XP, it also restores the streak and idle days.
- An award from another day or season is banked: reopening and redoing that task is practice only and needs no proof.
- Goal gold is 50 once per local day, plus 100 on every seventh goal day, keyed `goal:<date>`. Claimed gold stays claimed.
- Titles match `profile.ts`. Night Owl uses the player's local hour.
- A missed boundary archives only the open season. `get_map` now also returns each task's `version` and `award`.

**B05 session contract** — [Migration 005](../supabase/migrations/20261217000500_cloud_session.sql) follows 003 and 004. `bootstrap()` calls `get_player` and reads the caller's profile, preferences and roadmap summaries with their membership role under RLS. `save_profile(p_expected_handle, p_expected_name, p_handle, p_name, p_request_id)` checks admission before accessing receipts, edits only the signed-in player's name and handle and rejects stale or conflicting writes. A duplicate handle returns `HANDLE_TAKEN`. Clients reload after a successful write. The B02-only path reads profiles and preferences when the bootstrap RPC is absent. Access denials never trigger this fallback.

**Security hardening** — [Migration 006](../supabase/migrations/20261217000600_security_hardening.sql) replaces `private.claim_command` with the same receipt contract plus a per-player limit. A player may start 60 new commands in any rolling minute. The next one fails with `RATE_LIMITED`, HTTP 429. A retry of an existing request ID never counts, so a lost response can always be read back. Commands that fail roll back their receipt and do not count. The limit lives in `private.limits`, which only the database owner can change. [security.test.sql](../supabase/tests/database/security.test.sql) holds allowlists of every table grant, column write grant and callable function. Add new objects to it in the same change. See the [security guide](SECURITY.md) for keys, hosted settings and headers.

The [online adapter](../src/backend/cloud.ts) sends the observed `version` of the quest, boss or phase step as `p_expected_version`. Graph edits use the independent graph revision. It retries one failed transport call with the original receipt ID. The browser refreshes after a conflict. Changes from another device appear on **Refresh** or reload. Local change listeners only observe commands issued through their adapter. The following table also describes future commands. The update cursor and peer notifications are B07 work.

**Identity rule for B02** — Treat the local profile ID and test aliases A and B as display or fixture data. Use the authenticated account UUID for the database actor. Remap legacy map-scoped IDs when importing to the cloud. Do not trust a local profile ID as proof of ownership.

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

Entries marked B01 through B05 are on `main`. Subscriptions and imports are planned.

```text
src/backend/
  contracts.ts            B01 shared graph, player progress and adapter types
  graph.ts                B01 split and reconstruct a single roadmap
  steps.ts                B01 step IDs and checklist editing
  local.ts                B01 session, commands, save and focus conversion
  memory.ts               B01 test-only two-player backend
  session.ts              B05 Supabase Auth, PKCE, verified session and account binding
  cloud.ts                B05 profile, maps, versioned tasks and sign-out
  realtime.ts             planned subscriptions and reconnect
  import.ts               migration preview and ID mapping
src/entry.ts              B05 choose the local or cloud app before the local store runs
src/online/               B05 sign-in, account, profile editor and online tasks
supabase/
  config.jsonc            B02 local Supabase configuration
  migrations/             B02 approval history, profiles, preferences and policies
                          B03 roadmaps, nodes, steps, edges, progress and graph RPCs
                          B04 totals, XP and gold ledgers, seasons, catalog and reward RPCs
                          B05 bootstrap and profile update RPCs
                          006 per-player command limit
  tests/database/         B02–B05 SQL permission tests and whole-schema security checks, with rollback
  pglite.mjs              B03 shared embedded PostgreSQL fixture and TAP runner
  b02.test.mjs            B02 embedded PostgreSQL runner and template checks
  b03.test.mjs            B03 SQL checks plus PDF and template round trips
  b04.test.mjs            B04 SQL checks plus seeded parity with the local reward rules
  b05.test.mjs            B05 SQL checks, session lifecycle and two-device adapter tests
  security.test.mjs       grant, function and rate-limit allowlists, Auth settings and tracked-secret scan
  README.md               B02–B05 local verification and administrator instructions
.env.example              B02 public configuration placeholders, offline by default
backend.test.cjs           B01 executable Node tests
tests/online/b05.mjs       B05 isolated browsers with simulated Auth, HTTP and migrated PGlite
docs/BACKEND-HANDOFF.md    this design, task board and session record
docs/SECURITY.md           keys, hosted Auth settings, headers, CSP and release checks
```

**Migration order** — identity and admission → maps, tasks and progress → XP, seasons and economy → file metadata → relationships, invites and squads → activity and chat. Ship each table with deny-by-default grants, policies and tests in the same change. Do not edit an already-applied shared migration.

**Local setup** — The lockfile pins Supabase CLI 3.6.0, supabase-js 2.120.1 and PGlite 0.6.3. The [local project](../supabase/config.jsonc) is initialized. Use the [runbook](../supabase/README.md) for the [local CLI](https://supabase.com/docs/guides/local-development/cli/getting-started), access tests and audited approval of a fictional account. B02 seeds no permanent users. Never reset a shared database.

**Browser configuration for B05** — [The template](../.env.example) contains `VITE_ONLINE_ENABLED=false`, a loopback `VITE_SUPABASE_URL` and a blank `VITE_SUPABASE_PUBLISHABLE_KEY`. Git ignores `.env.local`. Enable them only in the web build. See the [Google sign-in runbook](../supabase/README.md#try-google-sign-in). Only public client configuration belongs in Vite. Keep database passwords, privileged keys and OAuth secrets in provider settings or server-only secrets. Configure exact local, staging and production callback URLs. Follow [Google sign-in setup](https://supabase.com/docs/guides/auth/social-login/auth-google). Give each developer their own provider access through team invitations.

## 8. Release and rollback

- Use separate local, preview and production configurations. Preview deployments must not write production records. Keep the hosted app behind the online flag and an invitation allowlist until acceptance tests pass.
- Build with `npm run build`. Publish the current Vite output from a clean staging directory. This repository retains older HTML editions in dist, so exclude archived editions from website deployment. Build the offline artifact separately with `npm run standalone`.
- Before deployment review migration diffs, grants and tests. Back up database and objects, test restore, apply compatible additions, deploy the client, then enable the beta for two test accounts. Record environment, migration revision, release commit and test results below. No automatic deployment to production from a feature branch.
- Monitor failed logins, command latency, duplicate award attempts, import failures, database size, image storage, egress and realtime usage. Use opaque request IDs. Review quotas and backup availability before expanding the beta.
- If a release fails, stop affected server writes, disable online mode and restore the prior compatible client. Keep cloud data intact. Apply a forward repair or perform an approved restore after checking data loss risk. Do not silently replace cloud state with guest data.

## 9. Work queue and developer split

The full Supabase run of B02–B05 is open to anyone with a container runtime. B06 needs the B03–B05 stack. Keep the offline and browser fixtures green.

| ID | Suggested owner | Depends on | Deliverable and exit test |
| --- | --- | --- | --- |
| B01 | Codex · on main | V5.8 | Typed adapters, graph/player separation, stable IDs and reload coverage in `be373de`. See section 11. |
| B02 | Codex · on main | V5.8 | Configuration, admission, profiles, preferences and RLS in `01d92f1`. Unapproved account denied in embedded tests. Local Supabase run pending. |
| B03 | Claude · on main | B01, B02 | Map, task and progress tables plus graph RPCs. Reject stale edits and cross-map edges. Round-trip PDF maps and stable phase-step IDs. Embedded tests pass. Local Supabase run pending. See section 11. |
| B04 | Claude · on main | B03 | Atomic completion, undo, goal, purchase and season functions. Match local rules and force concurrent retries in tests. Embedded tests and parity pass. Truly simultaneous sessions are untested until the local Supabase run. See section 11. |
| B05 | Codex · on main | B01–B02 for read-only access, B03–B04 for full integration | Session adapter, profile edits, cloud tasks and sign-out tested with simulated provider endpoints. Live Google and Supabase checks pending. |
| B06 | Both | B03–B05 | Import preview, private proof uploads, reconciliation and export. Repeat import without duplicating data. |
| B07 | Both | B04, B05 | Friend acceptance, opt-in summaries, squad access, invite links, live cats and reconnect. Two-account demonstration passes. |
| B08 | Release | B06, B07 | Staging, restore drill, permission review and invite-only rollout. Record results and rollback owner. |
| B09 | Later | B08 | Real group chat, direct messages, reactions, moderation and richer leaderboards. |

**B01 acceptance fixture** — One phase with two identically named playable steps, a linked quest with a checklist and a boss. Player A completes a step and a quest, then reorders the steps and checklist. Reload the serialized snapshot, let B complete a different step and reopen A's work. Both accounts keep the correct credit. The test runs without a cloud project.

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
- **Next at that checkpoint** — Claim B01 and agree on stable task IDs and the graph/player fixture. Completed in the session below.
- **Publication** — [Handoff on main](https://github.com/ZEROBYTE007/QuestLine/blob/main/docs/BACKEND-HANDOFF.md) · [Commit history](https://github.com/ZEROBYTE007/QuestLine/commits/main/docs/BACKEND-HANDOFF.md). Pull main before claiming B01.

### 2026-12-17 · B01 · Codex · codex/b01-player-progress

- Started from clean main at f705240. Fast-forward check found no newer commits. Working locally without cloud credentials.
- Identified phase step IDs, indexed deadlines, award references and checklist flags as the reorder-sensitive fields. Keep positional IDs only at the V5.8 compatibility boundary.
- Added typed graph and player records, local and in-memory sessions, and a common task transition in `src/store/progress.js`. The first TypeScript run flagged the proof-only return and missing properties on the narrow Squad type. Reused the existing edit permission helper and checked for a returned game before committing player state. TypeScript passed on resuming the session.
- **First test pass** — The two-player reload test caught different snapshot shapes after JSON serialization. The legacy timer test caught a focus link pointing to the old position. Return commands through the same projection as reads and translate both active and historical focus targets to stable IDs. All five initial tests and the existing suite then passed.
- **Studio follow-up** — Added checklist edit and cross-map tests. Renaming one of two identically labeled rows initially moved its ID to the other row. Reserve unchanged rows before matching moves and renames. All seven focused tests then passed. The existing editor and quest completion path assign IDs lazily, without rewriting every save at startup.
- **Final change** — Added mixed-save coverage and validation for duplicate IDs, missing item IDs, collisions with legacy aliases and invalid graph revisions. The existing V5.8 save keys and standalone edition remain in place. The app is still frontend-only.
- **Code checkpoint** — `be373de80b0801dfb6c33900b5e8f690da6a2930`. Run `git show --stat be373de` for all 12 implementation and test files. See section 4 for the adapter contract. This log and README are a separate documentation commit. Last shared base was `f705240`. No push, PR or deployment in this session.
- **Final verification on Windows** — `npm run test:b01` passed 8/8 as part of `npm test`. The full suite passed, including V5.8 Studio, PDF, migration, seasons and storage. `npm run build` passed TypeScript and the PWA build with Vite's existing large-chunk warning. `npm run standalone` passed compilation and DOM smoke tests in an isolated build copy. The standard script writes to the tracked V5.8 HTML, so use a disposable copy for pre-release tests. `git diff --exit-code -- dist/Questline-V5.8.html` passed.
- **Remaining boundaries** — No credentials, environment variables, SQL migrations, real users, device tests or cloud services. A and B are in-memory aliases. A local textarea cannot tell apart a manual swap of two identical labels. Graph edits use explicit IDs. Current mock sessions are not a security boundary.
- **Rollback** — Return to clean main at the shared base to run the original app. B01 introduces only optional local fields and requires no database rollback. Keep private backups before testing save imports.
- **Handoff at this checkpoint** — B02 was open. The next developer needed to reproduce eight tests and verify that only approved accounts can load their own profiles. See the B02 session below.

### 2026-12-17 · B02 · Codex · codex/b02-supabase-admission

- **Start and scope** — Asia/Kolkata, Windows, Node 24.18.1 and npm 11.16.0. Started from clean B01 commit `678b6ab` and reproduced all eight tests before branching. Last published base at this checkpoint was `f705240`. Implementation commit `01d92f1` stays local. No hosted project, credentials, real accounts, deployment or PR.
- **Setup** — Added the pinned packages from section 7, updated the lockfile, initialized the Supabase CLI project and restricted the API to `public`. Added the offline template and kept local environment files ignored. The CLI generated JSONC. Its configuration validator reported a complete configuration with no errors or warnings.
- **Admission** — [Migration 001](../supabase/migrations/20261217000100_beta_admission.sql) records the administrator's decision, database login, time and reason per Auth UUID. A private helper looks up the latest decision for the current subject. [Migration 002](../supabase/migrations/20261217000200_player_profiles.sql) creates profiles, preferences and the administrator operation. Approval locks the subject row and provisions both records atomically. Revocation keeps saved data. Reapproval restores access. Hard account deletion also removes the admission history, pending a retention decision before launch.
- **Policy decisions** — Login alone grants nothing. Both RLS and column grants restrict edits. Generated codes, ownership, UTC day boundaries, avatar references and wardrobe stay server-controlled. Handles follow onboarding's normalized format. Preferences start private with presence and invitations off. Sharing still requires B07. B04 must revisit direct goal updates before rewards go live. B05 owns the client and sign-in.
- **Verification** — `npm ci` in a separate copy, `npm run test:b01` (8/8), `npm run test:b02` (2/2 including ten SQL checks), `npx supabase config validate`, `npm test`, `npm run build` and isolated `npm run standalone` passed. npm warned about the existing esbuild install script and a deprecated dependency. Vite reported large chunks. The tracked V5.8 HTML is unchanged.
- **SQL evidence** — The [shared test](../supabase/tests/database/b02.test.sql) used real PostgreSQL grants and policies in memory with a minimal Auth fixture. Guests could not query either table. C could neither read nor self-approve. A and B saw only their own records even after A chose public visibility. Revoking B blocked reads and edits with unchanged claims. Reapproval, audit history, invalid input and deletion checks passed. Test accounts rolled back. No HTTP or real Auth session was tested.
- **Outstanding check** — `npx supabase start` stopped because neither Docker nor Podman was installed. `npm run test:b02:local` targeted loopback port 54322 and received a connection refusal. Neither migration has been applied to a persistent database. The next developer with a container runtime should follow the [Supabase guide](../supabase/README.md), verify ten checks on the actual local stack and record the result here. If a check fails, keep the failure output free of keys and fix it before enabling online access.
- **Rollback and transfer** — Switching to `codex/b01-player-progress` and reinstalling its dependencies restores B01 locally. The embedded database is disposable. On a machine running Supabase, stop the stack with `npx supabase stop` and preserve any developer data. Use a forward repair for applied migrations. Section 1 explains how to import both tasks from `Questline-B02.bundle` without changing main.
- **Next database work** — B03 is unassigned. Branch from this checkpoint. Add roadmap, node, step and per-player progress storage. Reuse the admission check on every protected operation and test map membership separately. First prove that two approved players can read one permitted graph, see only their own progress and reject a stale graph save or a cross-map edge.

### 2026-12-17 · B01 and B02 publication · Codex

- **GitHub** — Started from the tested B02 checkpoint [67b2d7a](https://github.com/ZEROBYTE007/QuestLine/commit/67b2d7a4ef334c1e674fb58e640d5976d8148e07). GitHub main was at `f705240` with no intervening commits. Both tasks are included in [main](https://github.com/ZEROBYTE007/QuestLine/tree/main). Section 1 now uses the ordinary clone and pull workflow. The earlier bundles are optional offline snapshots.
- **Checks** — Repeated `npm run test:b01` and `npm run test:b02` successfully. The example environment file contains no key. Publishing the code leaves V5.8, local saves and hosted infrastructure unchanged.
- **Next** — Verify the [full local Supabase stack](../supabase/README.md#verify-the-local-stack), record the result, then branch from updated main for B03.

### 2026-12-17 · B03 · Claude · claude/b03-roadmap-progress · embedded tests pass, in review

- **Start** — Asia/Kolkata, Windows 11, Node 24.18.1 and npm 11.16.0. Pointed the existing checkout's `origin` at `https://github.com/ZEROBYTE007/QuestLine.git`, fetched main at `fba089a` (same as the last published commit) and branched `claude/b03-roadmap-progress` from it. `npm ci`, then `npm test` passed on main before any change, including B01 8/8 and B02 2/2 with ten SQL checks. `npm run dev` served the app on port 3000 (HTTP 200 for `/` and `/src/main.tsx`).
- **B02 local stack, still blocked** — `docker`, `podman`, `psql` and a global `supabase` are absent. WSL2 is the default but has no distribution. Virtualization is on, but the Windows account is not an administrator, so Docker Desktop could not be installed in this session. `npx supabase start` was not attempted. B02 and B03 have not been applied to a real Supabase stack.
- **Schema** — Added [migration 003](../supabase/migrations/20261217000300_roadmaps_and_progress.sql). It adds shared content (`roadmaps`, `roadmap_members`, `nodes`, `node_steps`, `edges`) and per-player rows (`map_progress`, `task_progress`, `item_checks`, `task_plans`), with a receipt table `private.commands`. RLS is on and all privileges are revoked before narrow grants. Composite `(map_id, id)` foreign keys and target triggers keep every edge, task, check and plan inside its own map. Triggers also check node kind: XP tasks are live phase steps or quest/boss nodes, and checklist items belong to quests or bosses. The map owner is `roadmaps.owner_id` and has no member row. The migration applies after B02 and does not edit earlier migrations.
- **Functions** — See the B03 contract in section 4. Validation stages the draft in temporary tables, then retires, restores and upserts in one transaction. Limits match the PDF importer: 300 nodes, 900 edges, title 2000, prompt and notes 8000, 5500 steps per node and 10000 per map, 6 MB payload. `save_graph` locks the map row and checks the receipt before the revision, so a retried successful save returns its first result instead of `STALE_VERSION`. `get_map` runs as the caller, so RLS also guards reads.
- **Decisions** — (1) Node, step and map IDs must be UUIDs. V5.8 positional or concatenated IDs are remapped during import in B06. Edge IDs are server-generated and returned in `edgeIds`, because templates use concatenated edge IDs. (2) Retire, never delete, so historical completions keep their target. (3) Dates are stored as absolute `date` values. The client converts to day offsets. (4) Deleting the owner's Auth account cascades to their maps until B07 defines ownership transfer. (5) Alternatives rejected: per-node patch RPCs (no atomic whole-graph revision), and JSON blobs per map (no FK protection across maps or per-player RLS).
- **Tests** — [b03.test.sql](../supabase/tests/database/b03.test.sql) has 13 TAP checks. They run in PGlite through the shared [pglite.mjs](../supabase/pglite.mjs) fixture and are written to run under `supabase test db`. Accounts: A owner, B editor or player, C signed in without approval, D approved outsider, plus anonymous. The checks cover access, privacy, read-only content, stale saves, cross-map edges and items, identity changes, reorder, rename, retire and restore with credit kept, invalid drafts, idempotent replay, revocation and deletion. [b03.test.mjs](../supabase/b03.test.mjs) also imports the real sample PDF through PDF.js, `draftFrom`, `roadmap`, `identifySteps` and `splitMap`. It stores the map and private plans, compares `get_map` with the original after normalizing defaults, and rebuilds it with `joinMap`. A template map then has a phase step completed by B. The owner reorders and renames those steps, and B keeps the credit on the same step ID while A's map stays unchanged. The B02 runner now uses the shared fixture, with unchanged assertions. The fixture grants default table, function and sequence privileges to every API role, so a missing revoke fails a test.
- **Failures and fixes** — Check 9 first expected FK error 23503 for a cross-map checklist row. The target trigger fires first with 23514. Both are schema rejections, so the expectation now names 23514. The first PDF round trip expected private notes from `create_map`. Notes and sources are stored through `task_plans`, which the test now does, as the importer must. Mutation checks: removing the stale-revision check and removing the identity check each made the suite fail, then the code was restored.
- **Commands** — `npm run test:b02` 2/2. `npm run test:b03` 2/2 with 13 SQL checks. `npm test` exit 0, including B01 8/8, B02, B03, render, PDF and UI fixtures. `npx tsc --noEmit`, `npm run build` (writes only ignored files) and `npx supabase config validate` (valid, no warnings) passed. `npm run standalone` passed in a disposable copy, and `git diff --exit-code -- dist/` confirmed the tracked HTML is unchanged. `git diff --check` was clean. Skipped: `npm run test:b02:local` and `npm run test:b03:local`, which need a container runtime.
- **Configuration** — No environment variable names or values changed. No credentials, hosted project, real accounts or personal data were used.
- **Known limits** — Not yet verified on a real Supabase stack, PostgREST or Auth. The function and temporary-table pattern should be confirmed there. No client calls these functions yet (B05). Completion, undo and XP writes are B04. Membership, invitations, forks and ownership transfer are B07. `get_map` returns only the caller's progress. Peer summaries belong to B07.
- **Rollback** — Code: switch to main. Database: the migration only adds objects. On a disposable local stack, run `npx supabase db reset` (never on a shared database). Elsewhere, write a forward migration that drops the B03 functions and tables.
- **Publication** — Committed and pushed as branch `claude/b03-roadmap-progress` on origin with the owner's approval, and opened as a pull request against main. Nothing is merged or deployed.
- **Next** — (1) Review and merge the PR. (2) On a machine with Docker, follow the [Supabase guide](../supabase/README.md#verify-the-local-stack): `npx supabase start`, `npx supabase migration up`, `npm run test:b02:local` (expect 10 ok) and `npm run test:b03:local` (expect 13 ok), and record the result here. (3) B04 can then add completion functions that write `task_progress` through the same receipt and admission helpers.

### 2026-12-17 · B04 · Claude · claude/b04-rewards · embedded tests pass, in review

- **Start** — Asia/Kolkata, Windows 11, Node 24.18.1 and npm 11.16.0. B03 was still uncommitted, so `claude/b04-rewards` was created from `fba089a` with the B03 working tree on top. B04 needs B03's tables. Last published commit is still `fba089a`. The container blocker from the B03 entry is unchanged.
- **Reference rules** — Read `src/store/progress.js` (`transitionTask`), `season.ts` (`rollToDay`, `startNextSeason`, `banked`, `availableXP`), `profile.ts` (`awardProfile`, `goalPayout`, `equip`, titles, wardrobe), `activity.ts` and `components/map/tasks.ts` (`phaseOf`, `tasks`, step XP split). These are the parity reference named in section 2.
- **Schema** — Added [migration 004](../supabase/migrations/20261217000400_rewards_and_seasons.sql), which adds:
  - The tables `player_totals`, `xp_events`, `wallet_events`, `season_results`, `daily_activity`, `proofs` and `catalog` (seeded with the 14 wardrobe items).
  - A `task_progress.award_id` column referencing the award.
  - A trigger that creates totals when a profile is created, plus a backfill for existing profiles.
  - `private.clock`, a test-only frozen time.
  - A redefined `get_map`, adding task `version` and `award`.

  It also revokes `update (goal)` on `preferences`, replaced by `set_goal`. The migration only adds objects, apart from that column revoke and the `get_map` replacement.
- **Functions** — See the B04 contract in section 4. Lock order for every command: totals row, roadmap row (shared, against concurrent graph saves), map progress, task progress. The request receipt is claimed after the totals lock, so a retry returns its first result. A repeat of the current state is a no-op before the version check. That is how two simultaneous completions with different request IDs end with one award.
- **Decisions** — (1) Day boundaries use the player's server-controlled time zone. The local date is stored, and day numbers in responses are days since 1970-01-01, like the app's `day()`. (2) Totals roll forward lazily on the player's next command or `get_player`, mirroring the local roll on load and focus. (3) The `goal:<date>` wallet key makes the daily payout unique even across seasons. (4) Text and link proofs only. Image proofs wait for B06 private Storage. (5) A done task without an award (future imports) is treated as banked, so reopening it never removes XP. (6) Rejected alternatives: computing totals from the ledgers on every read (slow for leaderboards, and the cache is reconciled in tests instead), and per-map locking (the daily cap and goal span all maps, so the lock must be per player).
- **B02 test change** — The B02 SQL test edited `goal` directly, which B04 intentionally forbids. It now edits other preference columns and asserts that a direct goal update is denied with 42501. Its ten checks still pass. The B02 session entry above already said B04 must revisit direct goal updates.
- **Tests** — [b04.test.sql](../supabase/tests/database/b04.test.sql) has 14 TAP checks:
  - Access for guests, logins and outsiders, and direct-write denial on every reward table, the goal, the catalog, the clock and private functions.
  - Phase XP split, retries, duplicates, stale versions and request conflicts.
  - Checklist restore on undo, proof rules and goal payment.
  - The worked example: 480 + 40 XP gives 20, and the zero-XP capped completion is still recorded.
  - Banked review, the 1.25 rounding (50 → 63), the seventh-goal bonus and streak restore.
  - Missed days, day 90, a single season start, an absence spanning seasons, recap, purchases, locked and retired tasks, ledger reconciliation and deletion.

  [b04.test.mjs](../supabase/b04.test.mjs) also bundles the real local modules. For seeds 4, 9 and 13 it plays 400 random moves for two players on one template map (with an optional quest and a text-proof challenge): completions, undos, request replays, duplicate requests with new IDs, day jumps up to 95 days, goal changes, purchases and season starts. After every move it compares the full player state with the local game and reconciles the ledgers. A one-off run of 21 seeds (8,400 moves) found no rule difference. Seeds 2 and 8 only missed the guard that requires a same-day undo.
- **Failures and fixes** — Three were in the tests, none in the migration rules. (1) A rejected command also rolled back its own day rollover, so the parity harness now rolls with `get_player` after an expected rejection. (2) The season-history check had the wrong expectation: a challenge counts as a boss locally, so the count is 2. (3) The isolation check read B's totals before B was active. Totals roll lazily, so it now calls `get_player` first.
- **Mutation checks** — 14 rule removals were each caught by the suite: daily cap, rounding, banked review, desired-state no-op, version check, seventh-goal bonus, one goal per day, streak restore, streak reset after a gap, proof requirement, phase remainder split, cat movement, one result per skipped season and purchase charge. The migration was then restored and compared byte for byte.
- **Commands** — `npm run test:b02` 2/2. `npm run test:b03` 2/2. `npm run test:b04` 4/4. `npm test` exit 0. `npx tsc --noEmit`, `npm run build` and `npx supabase config validate` passed. `npm run standalone` passed in a disposable copy, and `git diff --exit-code -- dist/` was clean. `git diff --check` was clean. Skipped: `npm run test:b02:local`, `test:b03:local` and `test:b04:local`, which need a container runtime.
- **Configuration** — No environment variable names or values changed. No credentials, hosted project, real accounts or personal data were used.
- **Known limits** — PGlite has a single session, so the per-player lock was verified only by design review and sequential duplicate tests. A two-session race test belongs to the local Supabase run, for example two `psql` sessions completing one task at once. Not yet run on real Supabase, PostgREST or Auth. No client calls these functions yet (B05). Imported historical XP and legacy balances are B06. Friend-visible summaries and leaderboards are B07. `private.clock` must stay empty outside tests: add a release check in B08.
- **Rollback** — Code: switch to main. Database: migration 004 only adds objects, except the revoke of `update (goal)` and the `get_map` replacement. A forward repair would restore the grant and the B03 `get_map` body. On a disposable local stack only, `npx supabase db reset`.
- **Publication** — With the owner's approval, B03 was committed on `claude/b03-roadmap-progress` and B04 on `claude/b04-rewards` stacked on it. Both were pushed to origin and opened as stacked pull requests, B03 against main and B04 against the B03 branch. Merge B03 first. Nothing is merged or deployed.
- **Next** — (1) Review and merge the B03 PR, then the B04 PR. (2) On a machine with Docker, run `npx supabase start`, `npx supabase migration up`, then `npm run test:b02:local`, `test:b03:local` and `test:b04:local`, expecting 10, 13 and 14 ok. Then race two sessions on one completion and confirm a single award. (3) B05 can start the online adapter. It maps the B01 `TaskCommand` to `complete_task` and `reopen_task` with `expected_version` from `get_map`.

### 2026-12-17 · B05 · Codex · codex/b05-cloud-session · local

- **Starting point** — Checked the GitHub heads. Main was `fba089a`, B03 was `969f2b8` and B04 was `f8389dc`. Created the B05 branch from B04 so the session could load actual roadmap and reward data. The working directory also contains earlier cat changes. The B05 handoff patch excludes those changes, their dependencies, generated HTML and all browser fixtures containing saved data. No push, PR, merge or hosted migration was performed.
- **Work** — Added [migration 005](../supabase/migrations/20261217000500_cloud_session.sql), the [Auth layer](../src/backend/session.ts), [cloud adapter](../src/backend/cloud.ts), optional task versions in the shared contract and the [mode entry](../src/entry.ts). Connected Welcome and Profile settings to a separate [online view](../src/online/CloudApp.tsx). Added name and handle editing, roadmap lists, task completion, text and link evidence, undo, refreshed totals and browser sign-out. The online entry never imports the local writer. The standalone build forces online mode off.
- **Configuration** — Added two loopback return URLs. Used the existing `VITE_ONLINE_ENABLED`, `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` names. The SDK exchanges the code once after the callback URL is cleaned. User verification, per-request identity checks and disposal of stale adapters prevent late responses from replacing the current account. The server owns authorization, task versions and reward calculations.
- **Checks** — `npm run test:b05` passed four tests including seven SQL assertions. A and B were approved and C lacked approval. Replayed a completion after discarding its first response and confirmed only one 50 XP award. Tested sign-out, mismatched identities and revocation. `npm run test:b05:browser` exercised two isolated Edge contexts with simulated OAuth and HTTP, the real SDK and embedded PostgreSQL. Checked callback cleanup, a conflicting edit, mobile completion visibility, undo, independent sign-out and unchanged guest and demo saves. Screenshots are generated under `build/b05-browser/`. The fixture sorts browser storage keys before comparing values because key iteration order can change.
- **Verification and fixes** — Fixed an incorrect UI import path, a map icon shadowing the JavaScript Map constructor, and the CommonJS test bundle export reference. `npm test`, `npm run build`, `npm run standalone` and `npx supabase config validate` passed. Vite warned about the size of the main bundle. No Docker or Podman runtime and no real OAuth configuration were available. SDK fixture checks cannot establish live provider, PostgREST or simultaneous database session behavior.
- **Handoff** — Until B05 is published, use a clean checkout of the B04 commit and a copy of the separate patch. Run `git switch -c codex/b05-review f8389dc`, `git apply --check Questline-B05.patch`, then `git apply Questline-B05.patch`. Follow the [test and sign-in guide](../supabase/README.md) and keep any personal files outside the checkout. To roll back the web preview, disable the flag and rebuild. The migration is additive. Keep existing player data intact.
- **Next** — Review the B03–B05 stack. Run the four local SQL suites expecting 10, 13, 14 and 7 checks, then the outstanding B04 two-session race. Verify a real Google login, approval, edit in browser A, refresh in browser B, sign-out and suspension. B06 starts with private local import preview and evidence storage. Automatic peer updates, invitations and friend summaries remain in B07.

### 2026-12-17 · B05 publication · Codex

- **GitHub** — Published [B05 cloud sessions](https://github.com/ZEROBYTE007/QuestLine/commit/7cf2c61a321a3ae18b6630bb4296ebd84556c7f0) and [2D and 3D cats](https://github.com/ZEROBYTE007/QuestLine/commit/4d467701afcd44de394c814ba6359a4d2fec7f8b) separately on `codex/b05-cloud-session`. This branch builds on B04 at `f8389dc`. Section 1 replaces the earlier patch instructions. Main remains at `fba089a`. No deployment, hosted migration or provider setup took place.
- **Verification** — Reran `npm test`, `npm run build` and `node standalone-test.cjs` before publishing. All passed. The offline and browser fixture results in the previous entry still apply.
- **First live check** — Review the stack, run the SQL suites and two-session race, configure a development Supabase project with migrations 001–005 and Google sign-in, then enable the web flag on an HTTPS preview. Verify admission, profile changes across browsers, completion, undo, sign-out and suspension with approved test accounts. This preview supports administrator-assigned maps and manual refresh.
- **Friends beta** — B06 covers importing local roadmaps, private uploads and export. B07 covers invitations, consent, squads and live progress. B08 covers staging, permission checks, restore and rollout. Chat and expanded leaderboards in B09 can follow the beta.

### 2026-12-17 · Security hardening · Claude · claude/security-hardening · local, unpublished

- **Start** — Asia/Kolkata, Windows 11, Node 24.18.1. Branched `claude/security-hardening` from `codex/b05-cloud-session` at `2862e6d` with a clean tree. Last published commit is `2862e6d`. The owner asked for a full security audit: keys, environment variables, admin routes, authentication, access control, XSS, rate limits, API endpoints, CORS, headers, debug mode, dependencies, exposed files, the database, password hashing and Git history.
- **Audit results** —
  - *Secrets*: the working tree and all of `git log --all -p` were searched for Supabase secret and publishable keys, JWTs, private keys, and AWS, GitHub, Google, Stripe, OpenAI and Slack tokens. No real secret found. The only matches are the fake fixtures `sb_publishable_local_fixture` and `sb_publishable_b05_fixture`. No `.env`, key, dump or PDF file was ever committed.
  - *Environment*: the app reads only `VITE_ONLINE_ENABLED`, `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY` and the build flag `QUESTLINE_STANDALONE`. All are public by design, and the session layer rejects any key that is not `sb_publishable_`.
  - *Database*: RLS is on for all 22 tables, including the new `private.limits`. `anon` has no table or function access. `service_role` has no table grants. All 49 functions pin `search_path`. Administrator operations (`set_beta_admission`, `add_map_member`) are not callable from the API. User-writable columns have length and format checks.
  - *Not applicable*: there are no admin web routes, no password storage (Google sign-in, with Supabase Auth hashing internally), no custom API server or CORS configuration, and no debug flag. Production builds have no source maps and no `console.log`.
- **Changes** —
  - [Migration 006](../supabase/migrations/20261217000600_security_hardening.sql): a per-player command limit, described in section 4.
  - [security.test.sql](../supabase/tests/database/security.test.sql): nine checks, plus [security.test.mjs](../supabase/security.test.mjs) for the Auth settings and a tracked-secret scan. Added `test:security` to `npm test` and `test:security:local`.
  - [config.jsonc](../supabase/config.jsonc): local Auth now has explicit rate limits, a 1-hour JWT, refresh-token rotation with a 10-second reuse window, and Email and SMS sign-in off (Google only).
  - [V5.jsx](../src/V5.jsx): the roadmap.sh reference link is validated with `link()` before rendering, because a restored backup can carry any value.
  - [vite.config.ts](../vite.config.ts): the dev server binds `127.0.0.1` instead of `0.0.0.0`. `localhost` was rejected because on Windows it bound only `::1` and broke the `127.0.0.1:3000` sign-in return URL.
  - [CloudApp.tsx](../src/online/CloudApp.tsx): added a message for `RATE_LIMITED`.
  - The B04 parity harness raises the limit, because it plays hundreds of moves in seconds.
  - Docs: [security guide](SECURITY.md), README and the Supabase runbook.
- **Decisions** — (1) The limit is in `claim_command` because every RPC write already goes through it. Rejected: an Edge Function gateway (new infrastructure) and per-function counters (easy to miss one). (2) Real time (`clock_timestamp()`) is used, not `private.clock`, so frozen test time cannot disable the limit. (3) Headers and CSP are documented rather than committed, because no host is chosen and a meta-tag CSP would break the dev server and the single-file edition. (4) The `vite-plugin-pwa` 2.0 upgrade that clears 4 moderate build-time `npm audit` findings is left for a separate tested change. None of them ship to users.
- **Verification** — `npm test` exit 0: B01 8/8, B02 2/2, B03 2/2, B04 4/4, B05 4/4, security 3/3, and the frontend suites. `npx tsc --noEmit`, `npm run build` and `npx supabase config validate` (valid, no warnings) passed. `npm run standalone` passed in a disposable copy, and the tracked `dist` HTML is unchanged. The dev server answered on `127.0.0.1` and `localhost` and refused the LAN address. The built assets contain no secret key names. Twelve injected faults were each caught by the security test: an API-callable admin function, an anon grant, RLS off, an extra column grant, a service-role grant, an open policy, a mutable `search_path`, a view, a set clock, the old unlimited `claim_command`, retries counting against the limit, and a lowered limit. The "Failed to set initial Realtime auth token" line in the B05 output was already there before these changes. Skipped: `test:security:local` and the other local suites, which need a container runtime.
- **Configuration** — No environment variable names changed. No credentials, hosted project, real accounts or personal data were used.
- **Known limits** — Commands that fail validation roll back their receipt, so they are not counted. Direct table writes (checks, plans, settings) are bounded by RLS and constraints but not rate-limited. The hosted dashboard settings and headers in the [security guide](SECURITY.md) must be applied by the owner. `private.commands` grows without a retention policy (B08).
- **Rollback** — Code: switch back to `codex/b05-cloud-session`. Database: migration 006 only adds `private.limits` and an index, and replaces `claim_command`. A forward repair would restore the 003 body. To relax the limit instead, raise `private.limits.commands_per_minute`.
- **Next** — Review and publish this branch after B05. On a machine with Docker, also run `npm run test:security:local`, expecting 9 ok. Before B08, apply the hosted settings and headers from the security guide, and run its release checklist.

### 2026-12-17 · Asia/Kolkata · Codex · Starting main after a pull

- **Starting point** — [73945fa](https://github.com/ZEROBYTE007/QuestLine/commit/73945fa61648feca03442e93a2383727e9a63015) on `main` includes the B03–B05 work and hardening recorded above. Start new work from `main`.
- **Reproduction** — Installed the previous `fba089a` lockfile in a temporary directory, then loaded the updated source without reinstalling. Vite could not resolve `three` in `catEngine.ts`. The new lockfile already included the dependency.
- **Change** — Added a `predev` check in `package.json` and `scripts/check-dev.cjs`. It reports missing packages with the recovery commands and leaves installation under developer control. Updated the README and checkout instructions. No database, environment or saved data changes.
- **Verification** — On Windows with Node 24.18.1, the old install reported missing `three` before starting Vite. After `npm ci`, the same check passed and Vite resolved the 3D import. The welcome screen and demo loaded through `npm run dev` without console errors. `npm test`, `npm run build` and `node standalone-test.cjs` passed. The original Mac and live Google and Supabase services were outside this test.
- **Next** — On the affected Mac, stop Vite, pull `main`, run `npm ci` and restart with `npm run dev`. Open the printed address and verify that the welcome screen or saved game loads.

### 2026-12-20 · Asia/Kolkata · Codex · Companion catalog and paw · local

- Started on `main` at `1375fcb`. The ten names in `src/data/companions.ts` are stable coat IDs. Removed the four older designs, their renderers and their shop entries. Local saves and restored backups switch from Tuxedo to Tux, Tabby to Pebble, Panda to Pip and Ginger to Honey. Only the coat changes. Nicknames, accessories, gold and purchase history stay intact.
- Imported 30 optimized Blender clips, 30 vector loops and stills into `public/companions`. Cat Studio and onboarding share the portrait renderer with the online profile. The online entry stays independent of the local game store. The gallery paw is the header and app mark.
- The catalog migration inserts the ten free coats, sets Honey as the default, updates existing profile coat IDs and retires the four old catalog entries. The online picker uses the existing authenticated `purchase_item` command and reloads the session. Another browser sees the equipped coat after Refresh. The online rendering preference stays on the device for each account. Local profiles keep both choices in the save.
- Map and Studio share the perspective grid and player placement rules. Group spacing adapts to the number of players. The camera turns slightly on pointer movement when animations are enabled. The mobile map opens on the player's phase. No environment changes are needed.
- The catalog now contains 20 rows, including exactly ten free coats. The seeded B04 simulation targets an affordable paid item for the first debit because the larger free selection could otherwise skip every debit. The B05 fixture uses simulated sign-in and a local database. It equips Maple, refreshes another session for the same player and checks the 2D sleeping pose.
- Ran the app tests, production build, standalone preview and Brave checks. The initial single-file build skipped TypeScript asset mapping. The build now includes all 30 model files and checks their count. Use `node build-local.mjs --preview` and `node standalone-test.cjs --preview` to reproduce the separate offline copy. Run `node --test tests/companions.test.mjs` for asset and loop checks.
- No hosted migration, deployment, Google login or push. Before staging, back up the catalog and existing profile coat IDs. Apply `20261220000100_companion_catalog.sql` together with the client update. Verify an older profile and a second session see the expected coat with unchanged gold. For rollback, restore the prior catalog, default and coat IDs from the backup along with the previous client. Reconcile any selections made since the backup first. B06–B08 remain separate work.

### 2026-12-21 · Asia/Kolkata · Codex · Companion verification · local

- The offline Brave run covered all 60 combinations of companion, pose and style. It also checked a saved selection after reload, reduced motion and rendering without WebGL. Desktop and phone-sized layouts were checked in an isolated browser profile.
- Adjusted the shadows and map platforms to match the paw position in each pose. Rebuilt the production app and the separate `build/Questline-Companions.html` preview. The archived releases under `dist` are unchanged.
- `npm test` passed, including an embedded PostgreSQL upgrade from the four earlier coats. The test purchases the old coats and accessories before migration and compares the entire wallet ledger and remaining balances afterward. Ginger changes to Honey. The migration makes no debit or refund.
- The client and catalog migration are still local. Staging rollout and the checks in the previous entry remain pending.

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
