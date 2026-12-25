# Questline on AWS

[Open the preview](https://preview-odom--questline.amplify.app/) · [Online profile](https://preview-odom--questline.amplify.app/?online=1) · [Amplify console](https://ap-south-1.console.aws.amazon.com/amplifygen3/apps/questline)

## What runs where

| Feature | Storage and access |
| --- | --- |
| Guest, demo, Studio, PDF import, local roadmaps and Daily Challenges | Browser storage for the current origin. Approved players can opt into private cloud save for personal progress. A full backup includes local-only material. |
| Online profile, equipped companion, private roadmaps, personal completion and rewards | Amplify Auth, Data API and managed PostgreSQL in Mumbai (`ap-south-1`). Online access requires a verified email plus approval. |
| Friend requests, progress comparisons and map invitations | Authenticated functions on the same preview database. No public player directory. The visible Social page checks about every 1.6 seconds. Other visible friend, setup and map screens check every 2.5 seconds. Other visible screens check every eight seconds. Hidden tabs pause checks. Full progress is returned only when the server version changes. |
| Older Google and Supabase integration | Available for separate development and regression tests. The Amplify build uses the AWS provider. |
| Production | Unpublished. Amplify creates an environment slot by default. No production release or Git-based deployment was configured. |

The preview is a shareable URL. The beta gate protects player data. Signing in leaves local and demo saves on the device. Daily uses the device calendar. The online rewards system defaults to Asia/Kolkata. There was no live database to import. Existing Supabase and Vercel services and any DNS settings were left alone.

## Free plan

The AWS project was on an active free plan at deployment. [Amplify Basic](https://aws.amazon.com/amplify/pricing/) includes hosting, authentication, a data API and PostgreSQL. Exhausting a Basic allowance pauses that resource until the next cycle. Other AWS services and the lifetime of the AWS project have their own limits. Check **Billing** in [AWS Settings](https://settings.aws.com/) before expanding the deployment. Check **View all projects → Overview → Additional Info → Region** for the selected Region.

The two dedicated Amplify service roles use scoped mode. The inline `QuestLineBuild` policy limits them to the Questline build log, their own backend branch connection and the Amplify database token service. The default `PowerUserAccess` attachment was removed. No developer credentials belong in the frontend.

## Run and test

Use Node.js 22.13 or later and a recent AWS CLI v2 with `amplifygen3`. Open a new PowerShell window in the repository root after installing the CLI. The named AWS profile is `questline`. The ordinary local app requires no AWS login.

```powershell
npm ci
npm test
npm run dev
```

For the local AWS stack, stop the ordinary dev server first and start Docker Desktop. Use the URLs printed by the CLI. The local stack uses a development database and a local mail inbox.

```powershell
$env:AWS_PROFILE = 'questline'
$env:AWS_REGION = 'ap-south-1'
aws amplifygen3 local run
```

| Command | Coverage |
| --- | --- |
| `npm run test:aws` | In-memory PostgreSQL with all AWS migrations, 53 existing assertions, text player IDs and two-player private roadmap isolation. Included in `npm test`. |
| `npm run test:aws:browser` | Builds the AWS variant with a synthetic public configuration. Tests signed-out navigation, empty form validation, themes, Daily and mobile layout. Intercepts requests locally. |
| `npm run test:aws:local` | Optional Docker-only integration with a fictional user, local mail, admission and revocation, XP, retry, undo and sign-out. Writes only to the disposable local stack. |
| `node build-local.mjs --preview` followed by `node standalone-test.cjs --preview` | Validates a temporary portable build without replacing published HTML. |

Install the optional browser harness separately. It uses Edge on Windows or Chrome elsewhere. Set `B05_BROWSER` to a compatible executable if needed.

```powershell
npm install --prefix tests/online --no-save --no-package-lock --ignore-scripts playwright-core@1.55.0
npm run test:aws:browser
```

## Invite friends

1. Open **Social** or **Profile → Friends**. During local setup, choose **Sign in, sign up or invite friends** after entering your name. Verify your email and wait for approval. While this page is visible and connected, it checks for a decision every 15 seconds. **Check again** refreshes access immediately.
2. Choose one unique username and a separate display name. Sign in to reserve the username. Existing accounts use the saved account username. Change either field in **Profile → Edit profile**.
3. In **Profile**, enter a friend's username with or without @ and select **Send request**. They can accept in Profile or Social. Alternatively, choose **Copy invite link**. Send it privately to one person. The first eligible player to open it becomes a friend automatically. It expires in seven days. Turning off friend requests in Privacy cancels unused links. An older player-code link still requires a manual request. All routes require verified, approved players.
4. From **Map → Add friend** or **Arena → Add friend**, accept a request. Select your friend's row and choose **Invite to this quest**. The recipient chooses **Join roadmap**. The shared copy includes the quest structure, titles, tasks, XP values and layout. Notes, proofs, custom prompts and resource links remain private. The original stays on your device. Earlier online roadmaps can also be opened from **Social → Available roadmaps**.
5. On both profiles, choose **Share my progress → Share this profile** to see both cats. Sending a quest invitation can enable sharing after confirmation. Turning sharing off removes your published card. Blocking, unfriending, leaving or ending shared access stops future disclosures on the next read. A copy already opened by another player stays on their device.
6. **Arena** gives each cat a separate lane with equal scores tied. Choose **Season XP**, **Today** or **Goal**. **This quest** filters the list to your roadmap. Select a friend to view their last shared activity, season history, skill radar and which shared topics each of you has completed.

### Signing in and reconnecting

Private notes and proof history live in **Profile → Notes** on the device where you created them. Signing in shares your session across tabs. Local progress stays in that browser unless you enable cloud save. **Today** lists your daily challenges with backlog counts. **Daily** remembers the challenge you selected.

If a connection drops, the friends panel keeps the last list and the username being typed. **Retry** checks immediately and health checks resume automatically. The snapshot lives in memory and is cleared when access ends or the account changes. Progress sharing retries only when enabled.

### Social feed and chat

The Social page reuses the original desktop layout, mobile tabs, message controls and fullscreen chat. The signed-in view uses approved player codes as stable references and displays usernames. The demo and private notebook retain their separate device storage.

Migration `20261225072126_friends_social` adds six RLS tables. The three authenticated RPCs `social_updates`, `social_write` and `social_photo` use caller privileges. The database derives authorship from the current player and checks accepted friendships, membership and admission. Each viewer sees interactions from their own friends and themselves. Private bookmarks, pins and hidden messages are personal. Removing or blocking a friend removes access to that conversation. Reconnecting can restore its history. A shared post refers to the source row, with deletion cascading to chat copies and comments. Reply previews resolve from visible messages only.

The Social view checks for updates about every 1.6 seconds while visible. Other active screens use the existing slower friend refresh to fetch unread counts. Changes trigger an immediate refresh. Hidden tabs pause polling. The server skips unchanged feed and chat payloads. The initial view covers 20 posts and 50 messages in the open chat. Earlier items can be loaded up to 80 posts and 250 messages. The feed returns up to 500 recent visible comments. Search and filters apply to loaded items. Photos are loaded separately as they enter the viewport.

The beta caps each author at 80 posts including 12 compressed JPEGs of up to 96 KiB encoded each, 500 comments, 100 created chats and 2,000 messages within their accessible history. The write checks also limit bursts to 60 new entries of each type per minute. The app uses the existing Amplify backend without adding an external messaging service or media bucket. Free plan capacity is shared with all other features. Monitor database usage before increasing access.

### Cloud save and inbox

The existing Amplify Gen 3 backend stores one row per player in `public.player_continuity`. The migration `20261224171255_private_player_continuity` uses the existing admission check and owner-only row policies. The API functions run with caller permissions. A snapshot is limited to 384 KiB and the 128 most recent read receipts are kept separately in the same row. Reading notifications does not advance the save revision.

Once enabled on a personal browser, changes are batched after a short pause. A write includes the last known revision and an operation ID for retry. A stale revision stops saving until you review both versions. An unchanged paired copy can load newer progress at launch. A session already in progress offers a review instead. A backup export is available before replacing either copy. Closing the app before an upload completes can leave changes on that browser until it reconnects.

The app checks metadata on sign-in, when returning to a visible page and every 30 seconds while paired or viewing the activity center. Notifications are in-app only. Weekly comparisons and resume suggestions run in the browser. Neither uses a scheduler, new AWS service or outbound email. Sync is independent of the separate permission to share progress with friends.

### Username rules

A username contains 3–24 ASCII letters, digits or underscores. A leading @ is optional. Display names may repeat. The app checks formatting and reserved names locally. Once the player has signed in and received beta approval, the form waits 375 ms after typing and calls `username_availability` once for a name and up to three suggestions. Only approved users can call it. No email, player ID or other profile information is returned.

The database checks the unique handle at save time and blocks protected names on changes, including direct profile updates. Existing handles remain valid. Protected names include Questline, support and staff roles, common numeric lookalikes, and generated account placeholders. A username alone never confers administrative access.

### What progress sharing publishes

The opt-in card uses one personal device save per account. Accepted friends see the cat outfit, level, XP, season, streak, goal, active roadmap title and phase, task totals, 365 days of activity counts, category stats, up to 20 prior season summaries and up to 10 Daily Challenge names and counts. Daily task text stays private. Detailed completion markers require a matching shared edition and current membership on both sides. A pending friend request provides no progress access. A new topic layout in Studio requires a new invitation.

Players report their own progress from a local save. The race is for comparing progress among friends. It never grants server XP or purchases. Progress changes sync shortly after editing, with the last shared time shown in the friend profile. A different device can replace the source only by explicitly starting sharing. Use **Sharing with friends → Stop sharing** to remove the snapshot. Existing online saves are available separately from **Social → Manage previous online saves**. Home task changes do not overwrite those earlier saves.

## Preview administration

Open the [admin dashboard](https://preview-odom--questline.amplify.app/?online=1&admin=1) in the same browser profile as Questline, or select **Admin dashboard** from that profile. Sign in with your verified administrator email if prompted. After an access change, the player can choose **Check again**. Reload once for a newly deployed version.

- **Pending** lists verified requests first. Use **Approve** to grant access. **Reject** blocks a request until an admin approves it.
- Search by email, display name or handle. **Suspend** pauses access until restored. **Revoke access** withdraws admission until a new approval. Both preserve progress.
- **Open registration** admits verified players on their next online visit, including pending requests. Explicit rejections, suspensions and revocations still apply. **Make private** requires approval again for new players. Current approvals stay in effect.
- Total players counts verified identities. Registrations counts verified identities created in the last seven days. Active players counts currently approved players who visited online mode in that window, starting when tracking was installed.
- Only the database operator can assign administrators in `private.admins` by verified player ID. Both admin membership and active admission are required. Never put administrator emails or IDs in migrations. Dashboard decisions record the acting player in the private event log.

To test locally with Docker and the browser harness installed, run `npm run test:admin:local` on a disposable private stack. It uses two fictional inboxes to test approval, player restrictions, suspension, restoration, revocation, mobile onboarding, a friend link, acceptance and a shared roadmap.

### Operator fallback for ordinary players

Use the named AWS profile for administrative commands. Refresh expired credentials with `aws login --profile questline --region ap-south-1`. Keep AWS login separate from Questline player email verification.

1. When ready to admit someone, have them verify their own email from **Online profile**. The app shows **Approval needed** until an administrator approves that identity.
2. Confirm the exact email, verified status and user ID in the preview. Replace the sample address with the intended player's address.

```powershell
$env:AWS_PROFILE = 'questline'
$env:AWS_REGION = 'ap-south-1'
aws amplifygen3 backend user get --env preview --email player@example.com
```

3. To approve, use the verified ID from the previous step. Keep the validation guard and use a short audit reason. The private function rejects unverified approvals. Use `false` in place of `true` and a reason for revocation to withdraw access.

```powershell
$playerId = Read-Host 'Verified preview player ID'
if ($playerId -notmatch '^[A-Za-z0-9_-]{1,128}$') { throw 'Check the player ID' }
aws amplifygen3 db query --env preview "select private.set_beta_admission('$playerId', true, 'Approved for private preview')"
```

4. The player can choose **Check again**, then **New online roadmap**. Use **Refresh** to pick up changes from another session. The owner can enter one quest per line. The database enforces permissions and calculates rewards.

## Update the preview

The CLI uploads the working tree, including uncommitted source changes. Review the diff and untracked files first. Keep `.secrets/`, `amplify.local.json`, local env files, generated builds, fixtures and archived standalone releases out of the upload. The deployment supplies the backend URL and public key. Never put administrator keys, player sessions or passwords into Vite variables.

```powershell
$env:AWS_PROFILE = 'questline'
$env:AWS_REGION = 'ap-south-1'
git status --short
git diff --check
npm test
npm run test:aws:browser
aws amplifygen3 migration list --env preview
aws amplifygen3 deploy --env preview
```

Amplify runs `npm ci` and `npm run build`, then publishes only `build/aws`. Vite accepts the emulator key on loopback and checks the hosted key's declared public type for Amplify endpoints. The Rollup limit of 32 parallel file operations prevents the hosted file descriptor error seen during the first builds.

Keep committed migrations byte-for-byte intact. Add a new migration for a schema change. Migration steps can succeed before a web build fails, so inspect the applied list before retrying. If a web release regresses, redeploy the last working source with the full applied migration history and a compatible schema. A frontend rollback alone cannot undo database changes.

## Verification record

Preview deployment `s6td5vfvsb` applied `20261225072126_friends_social` on 25 December 2026. The site and backend both returned HTTP 200. All six Social tables had RLS enabled, with 19 policies, no anonymous table access and three authenticated caller-privilege RPCs. Registration remained closed. A signed-out mobile browser loaded the new page and AWS client bundles and verified Social sign-in, invitation and account routes without sending email. Two separate local Amplify browser sessions tested the feed, photos, roadmap outlines, likes, saved tips, comments, direct and squad messages, unread alerts, quote updates, reactions, pins, deletion and narrow layouts. Additional PostgreSQL tests covered unrelated users, forged authors, retries and blocked contacts. Production was unchanged.

Preview deployment `dtfj646e30` applied `20261224171255_private_player_continuity`. Both health checks returned HTTP 200. The preview database confirmed three row policies, no anonymous table or save-read function access and a closed registration gate. A signed-out mobile browser checked the inbox, a weekly report from a completed Daily task, chart switching, the cloud sign-in prompt and Profile resume. On the local Amplify stack, two independent browser sessions verified private cloud saves, read receipts, automatic updates, conflict resolution and restoring progress on launch. No production deployment was made.

Preview deployment `wo9oi3q0zf` published the navigation, Daily, friends and startup improvements with no new migrations. The site and backend responded with HTTP 200. Signed-out checks on the hosted preview covered mobile onboarding, username validation, Profile → Notes, invitations, Arena, admin sign-in and importing the sample PDF in the demo. Two isolated local players tested automatic approval checks, mobile acceptance, a failed refresh with a draft in progress, retry, shared quests, revocation and cross-tab sign-out. Production was unchanged.

On 24 December 2026, preview deployment `g3jk8g6lbv` applied `20261224162256_username_availability`. The site and backend returned HTTP 200. Read-only checks verified the reserved name rules, profile trigger, anonymous denial and closed registration. A signed-out mobile smoke test checked reserved and malformed names. Local two-player tests covered the live check, delayed responses, suggestions, duplicate display names and renaming while connected.

On 24 December 2026, preview deployment `9rwiktl7nw` applied `20261224160206_friend_links_and_updates`. Site and backend health checks returned HTTP 200. The invite table has row-level security and denies direct reads to players. Only authenticated callers can use the new functions. Registration remained closed and both administrators stayed active.

Two local test players verified the Profile widget, automatic request and acceptance updates, username collisions and changes, opening a single-use invitation across tabs, rejecting a repeat opening, and cross-tab sign-out. The signed-out mobile smoke test on the preview checked both invite formats, reload and cancellation. No production release was made.

On 24 December 2026, preview deployment `rlrlm3rqlc` applied `20261224085003_race_board` and received all preview traffic. The site and backend health checks returned HTTP 200. Both administrators remained active, registration stayed closed, and the race table and its read and write functions denied anonymous access. No production deployment was made.

Two test players on the local Amplify stack verified friend acceptance, joining a shared roadmap, changing cats, advancing independently, comparing different goals, and pausing progress sharing. A signed-out mobile browser on the hosted preview verified onboarding, the sign-in form, the empty Arena, invitations and the admin sign-in page. No email was sent during the hosted test.

On 24 December 2026, preview deployment `txx8k3nb9q` applied `20261224080700_friends` and passed build, deployment, site and backend health checks. Both existing administrators remained active and registration remained closed. The three new tables had row-level security enabled. Anonymous users could execute neither friend RPC.

A fresh mobile browser on the hosted site verified the local username flow, in-app email form, empty Arena, invite link and admin sign-in without sending email. Two fictional players on the local Amplify stack exercised verification, approval, account setup, link sharing, acceptance, roadmap membership and revocation. No production release was made.

On 24 December 2026, deployment `droz5v07f6` served the preview after the Daily and appearance update from `e7b26ab` and the category and heading fixes. The build, migration check and deployment succeeded. The existing migration was skipped. The site and backend health checks returned HTTP 200. All 18 public tables had row-level security enabled on the fresh schema. An anonymous bootstrap request returned no data.

The signed-out browser tests and database isolation checks use local fixtures. The live preview opened and created a demo checklist. Hosted email delivery, real account approval and authenticated sessions across devices remain untested by request. The Vite build still warns about large chunks.

See the [Agent Toolkit setup guide](https://docs.aws.amazon.com/agent-toolkit/latest/setup.md) for configuring another workstation. For this sign-in flow, AWS describes a 12-hour credential window renewable for 90 days without signing in through the browser again. The toolkit configuration allows the `questline` profile. To use another project, run `aws login --profile <name>`, append the name to the space-separated `AWS_MCP_PROXY_PROFILES` list in each MCP configuration file, then restart the agent app. Review the optional skill update hook in Codex with `/hooks`.
