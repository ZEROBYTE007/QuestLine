# Questline on AWS

[Open the preview](https://preview-odom--questline.amplify.app/) · [Online profile](https://preview-odom--questline.amplify.app/?online=1) · [Amplify console](https://ap-south-1.console.aws.amazon.com/amplifygen3/apps/questline)

## What runs where

| Feature | Storage and access |
| --- | --- |
| Guest, demo, Studio, PDF import, local roadmaps and Daily Challenges | Browser storage for the current origin. Use a full backup to move your local game to a different browser or host. |
| Online profile, equipped companion, private roadmaps, personal completion and rewards | Amplify Auth, Data API and managed PostgreSQL in Mumbai (`ap-south-1`). Online access requires a verified email plus approval. |
| Friend requests, progress comparisons and map invitations | Authenticated functions on the same preview database. No public player directory. The race refreshes every 30 seconds on visible social and map screens, on tab return or manually. |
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

1. Open **Social** or **Profile → Friends**. During local setup, choose **Sign in, sign up or invite friends** after entering your name. Verify your email and wait for approval. **Check again** refreshes access.
2. For a new online profile, confirm the suggested name and username, or choose your own. A device ID identifies a local save. Use the **Online ID** or an exact online @username for requests.
3. Choose **Copy invite link** and share it yourself. The link carries only the sender’s online ID in the fragment. The recipient signs in, reviews the prefilled ID and selects **Send request**. The other player refreshes Friends and accepts or declines. Neither a link nor a request grants beta access.
4. From **Map → Add friend** or **Arena → Add friend**, accept a request. Select your friend's row and choose **Invite to this quest**. The recipient chooses **Join roadmap**. The shared copy includes the quest structure, titles, tasks, XP values and layout. Notes, proofs, custom prompts and resource links remain private. The original stays on your device. Earlier online roadmaps can also be opened from **Social → Available roadmaps**.
5. On both profiles, choose **Share my progress → Share this profile** to see both cats. Sending a quest invitation can enable sharing after confirmation. Turning sharing off removes your published card. Blocking, unfriending, leaving or ending shared access stops future disclosures on the next read. A copy already opened by another player stays on their device.
6. **Arena** gives each cat a separate lane with equal scores tied. Choose **Season XP**, **Today** or **Goal**. **This quest** filters the list to your roadmap. Select a friend to view their last shared activity, season history, skill radar and which shared topics each of you has completed.

### What progress sharing publishes

The opt-in card uses one personal device save per account. Accepted friends see the cat outfit, level, XP, season, streak, goal, active roadmap title and phase, task totals, 365 days of activity counts, category stats, up to 20 prior season summaries and up to 10 Daily Challenge names and counts. Daily task text stays private. Detailed completion markers require a matching shared edition and current membership on both sides. A pending friend request provides no progress access. A new topic layout in Studio requires a new invitation.

Players report their own progress from a local save. The race is for comparing progress among friends. It never grants server XP or purchases. Progress changes sync shortly after editing, with the last shared time shown in the friend profile. A different device can replace the source only by explicitly starting sharing. Use **Sharing with friends → Stop sharing** to remove the snapshot. Existing online saves are available separately from **Social → Manage previous online saves**. Home task changes do not overwrite those earlier saves.

## Preview administration

Open the [admin dashboard](https://preview-odom--questline.amplify.app/?online=1&admin=1) in the same tab as your online profile, or select **Admin dashboard** from that profile. Sign in with your verified administrator email if prompted. After an access change, the player can choose **Check again**. Reload once for a newly deployed version.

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

On 24 December 2026, preview deployment `rlrlm3rqlc` applied `20261224085003_race_board` and received all preview traffic. The site and backend health checks returned HTTP 200. Both administrators remained active, registration stayed closed, and the race table and its read and write functions denied anonymous access. No production deployment was made.

Two test players on the local Amplify stack verified friend acceptance, joining a shared roadmap, changing cats, advancing independently, comparing different goals, and pausing progress sharing. A signed-out mobile browser on the hosted preview verified onboarding, the sign-in form, the empty Arena, invitations and the admin sign-in page. No email was sent during the hosted test.

On 24 December 2026, preview deployment `txx8k3nb9q` applied `20261224080700_friends` and passed build, deployment, site and backend health checks. Both existing administrators remained active and registration remained closed. The three new tables had row-level security enabled. Anonymous users could execute neither friend RPC.

A fresh mobile browser on the hosted site verified the local username flow, in-app email form, empty Arena, invite link and admin sign-in without sending email. Two fictional players on the local Amplify stack exercised verification, approval, account setup, link sharing, acceptance, roadmap membership and revocation. No production release was made.

On 24 December 2026, deployment `droz5v07f6` served the preview after the Daily and appearance update from `e7b26ab` and the category and heading fixes. The build, migration check and deployment succeeded. The existing migration was skipped. The site and backend health checks returned HTTP 200. All 18 public tables had row-level security enabled on the fresh schema. An anonymous bootstrap request returned no data.

The signed-out browser tests and database isolation checks use local fixtures. The live preview opened and created a demo checklist. Hosted email delivery, real account approval and authenticated sessions across devices remain untested by request. The Vite build still warns about large chunks.

See the [Agent Toolkit setup guide](https://docs.aws.amazon.com/agent-toolkit/latest/setup.md) for configuring another workstation. For this sign-in flow, AWS describes a 12-hour credential window renewable for 90 days without signing in through the browser again. The toolkit configuration allows the `questline` profile. To use another project, run `aws login --profile <name>`, append the name to the space-separated `AWS_MCP_PROXY_PROFILES` list in each MCP configuration file, then restart the agent app. Review the optional skill update hook in Codex with `/hooks`.
