# Questline V5.8

**[Open the AWS preview](https://preview-odom--questline.amplify.app/)** or [go directly to Online profile](https://preview-odom--questline.amplify.app/?online=1). The hosted beta uses AWS Amplify in Mumbai and email verification codes. Online players need approval. Local play, the demo and Daily Challenges work without a login.

## Run after cloning or pulling main

Use Node.js 22.13 or later with npm. Stop any running dev server with Ctrl+C. In the folder containing `package.json`, run the following commands after your first clone and whenever a pull changes `package-lock.json`.

```sh
npm ci
npm run dev
```

Open the URL Vite prints. If startup reports a missing package such as `three`, repeat the two commands above. Git updates the lockfile, while `npm ci` installs the matching packages, including the 3D cat renderer. Browser saves stay on their original host and port.

## Online preview and tests

Run `npm test` for the offline suite, including the AWS migration and legacy database contracts. The [AWS preview guide](docs/AWS.md) covers setup, browser checks, approval, deployment and free plan limits. Plain `npm run dev` starts the local app. The [Supabase setup](supabase/README.md) remains available for legacy development.

In the AWS preview, choose **Sign in or sign up** on Welcome, or open **Social** or **Profile → Friends** after creating a local profile. Verify your email and, once approved, reserve your unique @username. Your display name is separate. Signing in leaves your device saves separate. The AWS session is shared across tabs on the same site in this browser. Use **Sign out** on a shared device.

Usernames have 3–24 letters, digits or underscores and ignore capitalization. After beta approval, signup and **Profile → Edit profile** check availability as you type. Tap a suggestion to try it. Display names can repeat. A username is reserved for you only when you save it.

On **Profile**, enter a friend's @username and choose **Send request**. They can accept right there. **Copy invite link** makes a private single-use invitation valid for seven days. Opening it while signed in automatically connects approved players. Once connected, select a friend and choose **Invite to this quest**. Your friend can join from the request panel. Both players can turn on **Share my progress** to see their cats on the same map. Each player completes their own tasks.

**Arena** compares season XP, today's XP or goal completion. **This quest** keeps the race on your current map when someone switches goals. Select a friend to see their activity year, skill radar, rank history and shared topic checklists. Sharing uses device-reported progress. A refresh button updates the view immediately. See the [preview guide](docs/AWS.md) for privacy and timing.

Open [Questline V5.8](dist/Questline-V5.8.html) for the single-file edition. The [V5.7 edition](dist/Questline-V5.7.html) remains available. Open the file in a recent desktop browser. The app runs without a server or an API key.

## First visit

New profiles start in Light mode. The monochrome accent switches from black to white in Dark mode. Select System to follow device changes. Older Blue preferences move to monochrome. Gold, Sage and Rose stay as selected.

Choose **Start my own Questline** to name your profile and cat, pick a starter coat, set your appearance and choose a daily XP goal. Start with a template, a goal, a blank phase, a PDF or a blueprint. Creating the first roadmap saves the profile and starts a Solo journey at level 1 with zero XP. You can edit it in Studio. The first Map visit offers a short tour.

Reach your daily goal of 100, 250 or 400 XP to earn 50 gold once that day. The daily XP cap is 500. Change your goal under **Profile → Settings → Appearance**. Open **Help & support** in Settings to replay the tour or read the glossary.

Choose **Explore the demo** to try a sample map and local social features. The Demo button in the header returns you to your own progress or the welcome screen. Settings also lets you switch modes. Only the demo includes sample players, example stats, simulated messages and local multiplayer.

## Cat Studio

Choose Honey, Pebble, Tux, Mocha, Lumi, Maple, Onyx, Mist, Momo or Pip during setup or under **Profile → Cat Studio → Cats**. All ten are free. Select a cat to preview it, then choose **Equip** to keep it. Older saves automatically switch from Tuxedo to Tux, Tabby to Pebble, Panda to Pip and Ginger to Honey. Custom names, accessories, gold and purchase history stay with the player.

Map and Studio use a perspective dot grid. In 3D mode, move the pointer over a companion to see it from a different angle. Turning off animations or enabling reduced motion keeps the cats still.

Choose **Idle**, **Resting** or **Sleeping** to preview a pose. **Auto** cycles through all three. The online beta has a companion picker on the account page. After applying the [catalog migration](supabase/migrations/20261220000100_companion_catalog.sql), equipping a cat syncs the choice across devices on refresh. The online 2D or 3D setting is saved separately on each device.

The app uses the optimized files in `public/companions`. The external Blender project is only needed when changing the artwork. To build a separate offline copy without replacing the archived V5.8 release, run `node build-local.mjs --preview` and `node standalone-test.cjs --preview`, then open `build/Questline-Companions.html`.

Switch between **2D** and **3D** in Cat Studio or **Profile → Settings → Appearance**. The choice is saved with your profile and keeps your coat and accessories. The app starts in 3D and shows the 2D illustration if WebGL is unavailable.

## Levels, seasons and gold

- **Lifetime XP** raises your level every 500 XP. **Season XP** determines your rank for 90 local calendar days. Select the rank in the header or the season card in Profile to see your progress, rank thresholds and past results.
- The 20 divisions start at Bronze III. Silver starts at 900 XP, Gold at 2,800, Platinum at 6,000, Diamond at 11,000, Master at 17,500, Grandmaster at 27,000 and Apex at 36,000. A seven-day streak gives a 25% XP boost within the 500 XP daily cap.
- Day 90 opens the recap once. Play until midnight or choose **Start new season** and confirm. The closing rank goes into the trophy case. Your level, badges, roadmaps, activity, cat, purchases, streak and gold carry over. A manual start keeps today's XP total and gold claim. Returning after midnight automatically advances the season and shows a missed recap.
- To preview the last day, choose **Explore the demo → Map → Demo Controls → Jump to day 90**. This changes only the demo save.
- A daily goal pays 50 gold once per day. Every seventh goal pays an extra 100 gold, even if you missed days. **Profile → Cat Studio** shows bonus progress, the last 30 transactions and the number of daily goals needed to afford a selected item.
- Reopening a quest on the same day and in the same season reverses its XP. Gold and unlocked badges stay earned. Older completions can be reopened for practice without affecting your XP or paying out twice.

## Daily workflow

- Select **Daily XP** to see overdue work, tasks due today and quests finished today, grouped by roadmap. Paused, future-start and archived roadmaps stay out of the list. The daily goal and 500 XP cap are separate.
- **Move to today** reschedules overdue work on roadmaps you can edit. To change a single deadline, use the calendar button in Overdue, Upcoming or Unscheduled. A phase step can have its own date without moving the other steps.
- Click a phase to see its tasks and progress in the drawer and side panel. **Undo** immediately reverses a completion. Reopening later asks for confirmation. Posted proof stays in the feed.
- Open **Manage roadmaps** from Today, the roadmap name or Questline settings. Rename, pause, resume or archive a roadmap. Archived maps retain progress and can be restored. Deletion is permanent, so create another Questline before deleting your last one.
- In Map or Studio, press **Ctrl+F** or **Cmd+F** to find a phase, quest or boss. Filter by type, then use the arrow keys and Enter to jump to a match. Map expands the corresponding phase. Studio opens the editor for the selected node. A disconnected quest opens in Studio.
- Start focus from Today, a quest or the map. Use the header countdown to pause, resume, switch the linked quest or discard the session. Click the linked roadmap to open the quest. Under **Profile → Activity → Focus**, select a day to review completed sessions. The session is recorded against the final linked quest and earns no XP. Enable sounds before starting to hear a chime. The browser must allow audio and be running to play it.
- Selectors follow the active theme and support typing, arrow keys, Home, End, Enter and Escape.

## Social

Sign in to the [AWS preview](https://preview-odom--questline.amplify.app/?online=1) with an approved username. Open **Social** to see your feed, friends’ activity and chat. On a phone, switch between **Feed**, **Activity** and **Chat**. **Friends** at the top opens requests, invitation links, shared roadmaps, privacy controls and account actions.

- Publish an update, achievement, roadmap suggestion, outline or proof photo. Posts are visible to accepted friends, including friends you add later. **Respect** toggles a like. Comment, save a tip or share a post to chat. Only friends of the original author can open it. Removing a post removes its shared copies.
- The activity panel shows real posts and the progress each friend chooses to share. Opening a name brings up their profile. **Message** opens your direct conversation.
- Expand chat to search, filter, pin and create squad chats. Choose up to seven friends. Each participant must be friends with all other members to see the chat. Use the message menu to reply, react, copy, pin, edit your text or delete. **Delete for me** hides a message for you. Only the sender can delete it for everyone.
- Adjust read receipts and typing in **Profile → Settings → Privacy**, and message alerts in **Notifications**. The bell links directly to unread conversations.
- A private note, a completed quest or a local proof does not publish anything by itself. Only content you explicitly share is posted. **Share roadmap outline** publishes phase and task names for a friend to fork as an independent map. Use a roadmap invitation to track each other on the same quest.

The demo uses its own sample data. Signed-out players can sign in from Social. Local demo messages and photos are never imported into online conversations.

## Pick up where you left off

Open **Profile** for the next unfinished task, your weekly report and cloud settings. A normal launch can return to your last roadmap or Daily checklist. Explicit links still take you to the requested screen.

- **Cloud save** is optional on the AWS preview. Sign in, open **Profile → Cloud save** and choose **Enable cloud save**. Use the same account on your next device and choose **Continue from cloud**. The app keeps one private version, up to 384 KiB. If the two copies differ, export the local backup before picking which to keep. Pausing stops future sync on that browser.
- **Notifications** opens from the bell. It groups incoming requests, shared quests, connections, badges, backlog reminders and weekly summaries. You can filter unread items or mark them all read.
- **Weekly report** compares Monday through Sunday with the matching days last week. Select XP, Tasks or Focus and tap a day for details. Older Daily tasks without a completion date count on their scheduled day.
- **Continue** returns to a running or paused focus session, the selected unfinished quest, or the next open checklist item. Archived and paused roadmaps are skipped.

Cloud saves include roadmap content, progress, Daily lists, rewards, your cat and completed focus sessions. Private notebook entries, proofs, uploaded photos and active timers stay in the browser. Local saves remain after sign-out. Use a personal browser and export a full backup to transfer local-only items.

## Daily challenges

Open **Daily** or choose **New Questline → 30-day challenge**. Pick a category or enter your own, name the challenge and add one or more tasks. **Use example** fills in an editable starter list. **Start challenge** gives each of 30 calendar days its own copy, starting today.

- Check off tasks in **Today**. Select a day in the calendar and use **Edit list** to customize today or any future day. Future tasks unlock on their date.
- At local midnight, unfinished tasks move to **Backlog** under their original dates. Missed days never extend the schedule. You can catch up even after day 30. Select an earlier date to reopen a completed task.
- **Finish** unlocks at 80% of all tasks in a challenge. **Accomplishment** unlocks at 100%. The total includes future tasks and reflects changes to the lists. Earned titles stay in **Profile → Badges & titles**. Challenge tasks grant no roadmap XP or gold.
- Use **New challenge** to run multiple lists. They are saved locally and included in full backups. Personal and demo lists are separate.

## Build a roadmap in Studio

1. Choose **New Questline → Start from scratch**, name your goal and create the roadmap. In Studio, select the first phase and change its title. Double-click a card title on desktop to edit it in place.
2. Use **Phase**, **Quest** or **Boss** in the toolbar. A new quest attaches to the selected phase, the selected quest’s phase or the current phase. Select a quest and change **Phase** to move it with its progress. A standalone boss is a milestone. A quest marked **Boss challenge** stays in its phase. Choose any proof, an image, a project link or two lines of takeaways.
3. Edit descriptions, notes, base XP, deadlines, checklists, optional status and learning resources in the inspector. Enter one URL per line. Phases with built-in tasks let you rename those tasks without changing their completion records. Use **Play order** to change the sequence within the outline and playable Map. Existing positions and connections stay in place.
4. Drag cards to move them. Drag from the right or bottom handle to a left or top handle, or use **Connect to** in the inspector. Drag a link endpoint to reconnect it. Select a line or **Disconnect** to review a removal. Deleting a phase keeps its quests. Reassign any disconnected quests to make them available in that phase on Map.
5. Filter the outline by title, description, notes or checklist. Press Enter to jump to the first match. Use the side buttons to toggle each panel. On touch screens the panels slide up over the canvas. Pinch or use the zoom controls, pan on blank canvas, and use **Fit roadmap** or **Focus node** to recover your bearings.
6. **Layout** arranges the whole map and replaces both desktop and mobile positions. Undo the layout to restore both. **Undo** and **Redo** also apply to node and link edits. Use Ctrl/Cmd+Z and Ctrl/Cmd+Shift+Z outside text fields. The editor keeps up to 50 changes in memory. Saving, playing and backup restoration use the normal profile system. Reloading clears undo history.
7. The header reports local save status. **Export** downloads a JSON blueprint. Use **New Questline → Import blueprint** to reopen it. Choose **Restore PDF blueprint** for a PDF-derived export. Use the settings menu beside the roadmap name for templates, duplication and management. The people icon opens play mode.

## Turn a PDF into a Questline

1. Choose **New Questline → Import PDF** or **Studio → Import PDF**. Drop a PDF or choose a file. In demo mode, **Try sample PDF** runs a two-page watercolor syllabus through the same local reader.
2. Compare the original page and the roadmap preview. On a small screen, switch between Original PDF and Roadmap. Select a phase or quest to locate its source. Select a source label to find the matching card. Secondary highlights show related lines, such as steps, notes and resources.
3. Open **Roadmap settings** to adjust the title, category, pages or reading mode. Try **Headings and lists** for a syllabus or **One task per line** for a simple list. Changing how pages are read rebuilds the preview. Undo restores the preceding version.
4. Use a pencil to edit a title, change its position in the sequence, move a quest to another phase or change phase connections. Select a line to disconnect it. Use + to add a phase. Expand a phase to add a quest. The preview layout and drag handles help inspect the source. Studio gives its editable nodes a separate layout with quests under their phases.
5. Inspect **Review** and **Other lines**. Add relevant unassigned text as a new quest or an existing quest’s checklist item. Review flags mark estimates and may miss errors. Only the content in the preview becomes part of your saved roadmap.
6. Choose **Open in Studio**. Review the totals, excluded lines and warnings. Confirm with **Import as shown**. Cancel before confirmation to leave your existing maps unchanged. A new Solo roadmap opens with editable nodes. The demo also offers simulated group play. Use **Map** to play, expand phases and complete or reopen quests.

A topic with no children gets a quest of the same name. Quests start at 40 base XP, with no deadline unless one is detected. Set base XP, checklists, notes, links, optional status, dates and proof requirements in the editor. Select **Boss challenge** to require proof on a quest within its phase. The Studio toolbar can also add independent Boss milestones.

## What the reader supports

PDF.js renders pages and extracts selectable text, positions, font sizes and web link annotations on the device. Deterministic rules interpret structure. No AI or external service generates, rewrites or summarizes the document.

- Diagrams with yellow main topics, light subtopics, frames and blue connectors, some tinted boxes, and simple text arrow lists. Connector placement, direction and group membership are estimates. Missing connections can leave disconnected phases. Check the arrows in preview before accepting them.
- Multi-page outlines, chapter and module headings, numbered topics, indented lists, and some two-column syllabuses. The reader retains repeated quest names under separate phases. Nested steps become a flat checklist. Labeled descriptions, notes, multiple HTTP(S) links and explicit projects or assignments are carried into the editor. Verify boss and proof settings.
- Header-based tables with phase, topic, assignment, checklist, resource and deadline columns. Clearly labeled ISO dates and English dates such as 12 May 2027 can become deadlines. Check ambiguous numeric dates manually. The source wording stays visible in the preview.
- Creative, Fitness, Academics and Tech are the existing app categories. A category is suggested from the title and can be changed independently of the content.

Different colors, overlapping connectors, decorative labels, multiple columns, nonstandard fonts and fragmented text can lead to incorrect grouping. Use the preview to correct the result. Image-only scans need OCR first. Unlock password-protected documents before importing. A document with mixed text and scanned pages reports skipped pages.

The file limit is 25 MB and 60 pages. There are safeguards for long-running jobs, large page images and more than 5,500 extracted lines. A roadmap accepts 300 nodes and 900 connections. Select fewer pages in the preview for large maps. For a document over the file limits, export a smaller PDF first.

## Data and portability

The PDF and page images stay on the device and are released when the preview closes. The map stores the file name, source snippets, page references and imported content. No uploaded PDF is included in this package. The game and social features use local browser state. External resource links open only when selected.

V5.8 stores personal progress in `questline.v5.8` and demo progress in `questline.v5.8.demo`. On first use in each mode, it reads the corresponding V5.7 key, preserving XP, season history, gold, the profile, social data, activity, timers and roadmaps. The V5.7 keys and IndexedDB proof references remain available. If your browser isolates standalone file locations, export a full backup in V5.7 and restore it in V5.8. Returning players with a readable save skip setup. The app looks for V5.6, V5.5, V5.4, V5.3, V5.2, V5.1, V5 and V2 data on the same browser origin. It leaves older keys untouched. V5.6 personal XP becomes both lifetime and current season XP. The demo retains its starting level offset. Gold history and the seven-goal counter begin with V5.7. An unreadable save is copied to a timestamped backup before recovery. If the only copy cannot be protected, saving pauses. If another tab has changed your save, export before reloading.

Proof images are stored in IndexedDB when available. **Profile → Settings → Chat & data → Export local data** downloads a snapshot including the images. A full snapshot is separate from an importable roadmap blueprint. Use **Restore PDF blueprint** in the blueprint dialog for JSON exported from a PDF roadmap.

Navigation uses hashes such as `#/studio` and `#/profile/friends`. Back closes an open dialog first. The selected mode stays active when you reload the current tab. Resetting the personal profile returns to setup without importing an older save again.

To transfer a profile to another device or a different file location, export the full JSON from the previous version first. Open **Restore backup** on the welcome screen or in **Profile → Settings → Chat & data**. Confirm the profile preview to replace only the current mode. When replacing a profile, the restore dialog offers to download a copy of the current data first. Images are included in full backups. Files marked as local references cannot restore missing images. Backups include private progress and chats, so keep them in a safe place. Use **Reset local account** in the same settings section to start again.

The save indicator in the header shows whether local edits are saved. Tabs sharing the same browser storage follow the active session. If there is a conflict, export the unsaved edits before reloading. Avoid editing the same profile simultaneously in different tabs.

Keep using the same browser and file location. Separate file locations and different web origins may not share storage. Export a JSON blueprint from Questline settings to move a roadmap. Blueprints do not include player progress. Clearing site data removes local saves.

## Development

After [setting up the app](#run-after-cloning-or-pulling-main), run the following commands as needed.

```sh
npm test
npm run build
npm run standalone
```

The dev server listens on this computer only and prints its address. To open it from a phone on a trusted network, run `npm run dev -- --host`. The production build writes the PWA into `dist` and preserves standalone editions. Run the standalone command last to recreate the portable HTML and exercise the compiled app in a simulated DOM. The PDF.js engine and its module worker are bundled locally. The portable HTML bundles the reader as a classic worker for browsers that restrict module workers on local files. A restrictive Content Security Policy must permit the local blob module and worker for this feature. See `PDFJS-LICENSE.txt` for the bundled PDF.js license.

The test suite includes V5.7 save migration in both modes, a 300-node layout and blueprint round trip, graph editing, generated two-page syllabuses, branching graphics, URL annotations, review and cancellation. It also exercises rank thresholds, season changes, XP reversals, gold bonuses, migration, the previous game and social flows, generated PDFs, the reader, preview edits, Studio import, local saves, proof requirements, undo and redo, JSON export, XP and cat movement. To check your own sample files, use `node pdf-test.mjs /path/to/example.pdf`. Sample documents stay outside the source tree.
