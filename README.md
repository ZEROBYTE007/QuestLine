# Questline V5.7

The single-file edition is in `dist/Questline-V5.7.html`. Open the file in a recent desktop browser. The app runs without a server or an API key.

## First visit

Choose **Start my own Questline** to name your profile and cat, pick a starter coat, set your appearance and choose a daily XP goal. Start with a template, a goal, a blank phase, a PDF or a blueprint. Creating the first roadmap saves the profile and starts a Solo journey at level 1 with zero XP. You can edit it in Studio. The first Map visit offers a short tour.

Reach your daily goal of 100, 250 or 400 XP to earn 50 gold once that day. The daily XP cap is 500. Change your goal under **Profile → Settings → Appearance**. Open **Help & support** in Settings to replay the tour or read the glossary.

Choose **Explore the demo** to try a sample map and local social features. The Demo button in the header returns you to your own progress or the welcome screen. Settings also lets you switch modes. Friends, messages and multiplayer interactions are simulated on this device.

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

## Turn a PDF into a Questline

1. Choose **New Questline → Import PDF** or **Studio → ⋯ → Import PDF**. Drop a PDF or choose a file.
2. Compare the original page and the roadmap preview. On a small screen, switch between Original PDF and Roadmap. Select a phase or quest to locate its source. Select a source label to find the matching card.
3. Open **Roadmap settings** to adjust the title, category, pages or reading mode. Try **Headings and lists** for a syllabus or **One task per line** for a simple list. Changing how pages are read rebuilds the preview. Undo restores the preceding version.
4. Use a pencil to edit a title, change its position in the sequence, move a quest to another phase or change phase connections. Select a line to disconnect it. Use + to add a phase. Expand a phase to add a quest. The preview layout and drag handles help inspect the source. Studio gives its editable nodes a separate layout with quests under their phases.
5. Inspect **Review** and **Other lines**. Add any relevant unassigned text to a phase. Review flags mark estimates and may miss errors. Only the content in the preview becomes part of your saved roadmap.
6. Choose **Open in Studio**. If a review appears, confirm with **Import as shown**. A new Solo roadmap opens with editable nodes. Set a different play mode from the existing lobby. Use **Map** to play, expand phases and complete or reopen quests.

A topic with no children gets a quest of the same name. Quests start at 40 base XP, with no deadline unless one is detected. Set base XP, checklists, notes, links, optional status, dates and proof requirements in the editor. Select **Boss challenge** to require proof on a quest within its phase. The Studio toolbar can also add independent Boss milestones.

## What the reader supports

PDF.js renders pages and extracts selectable text, positions, font sizes and web link annotations. The importer uses document structure, with no topic dictionary for phase or quest names.

- Diagrams with yellow main topics, light subtopics, frames and blue connectors, including the tested roadmap.sh layouts. Automatic reading estimates order and links.
- Outlines with headings, numbered sections, nested bullets and simple tables with explicit headers such as Week, Activity and Deadline. Clearly labelled dates in YYYY-MM-DD format can become deadlines. Other date formats may need manual entry.
- Creative, Fitness, Academics and Tech are the existing app categories. A category is suggested from the title and can be changed independently of the content.

Different colors, overlapping connectors, decorative labels, multiple columns, nonstandard fonts and fragmented text can lead to incorrect grouping. Use the preview to correct the result. Image-only scans need OCR first. Unlock password-protected documents before importing. A document with mixed text and scanned pages reports skipped pages.

The file limit is 25 MB and 60 pages. There are safeguards for long-running jobs, large page images and more than 5,500 extracted lines. A roadmap accepts 300 nodes and 900 connections. Select fewer pages in the preview for large maps. For a document over the file limits, export a smaller PDF first.

## Data and portability

The PDF and page images stay on the device and are released when the preview closes. The map stores the file name, source snippets, page references and imported content. No uploaded PDF is included in this package. The game and social features use local browser state. External resource links open only when selected.

V5.7 stores personal progress in `questline.v5.7` and demo progress in `questline.v5.7.demo`. Returning players with a readable save skip setup. The app looks for V5.6, V5.5, V5.4, V5.3, V5.2, V5.1, V5 and V2 data on the same browser origin. It leaves older keys untouched. V5.6 personal XP becomes both lifetime and current season XP. The demo retains its starting level offset. Gold history and the seven-goal counter begin with V5.7. An unreadable save is copied to a timestamped backup before recovery. If the only copy cannot be protected, saving pauses. If another tab has changed your save, export before reloading.

Proof images are stored in IndexedDB when available. **Profile → Settings → Chat & data → Export local data** downloads a snapshot including the images. A full snapshot is separate from an importable roadmap blueprint. Use **Restore PDF blueprint** in the blueprint dialog for JSON exported from a PDF roadmap.

Navigation uses hashes such as `#/studio` and `#/profile/friends`. Back closes an open dialog first. The selected mode stays active when you reload the current tab. Resetting the personal profile returns to setup without importing an older save again.

To transfer a profile to another device or a different file location, export the full JSON from the previous version first. Open **Restore backup** on the welcome screen or in **Profile → Settings → Chat & data**. Confirm the profile preview to replace only the current mode. When replacing a profile, the restore dialog offers to download a copy of the current data first. Images are included in full backups. Files marked as local references cannot restore missing images. Backups include private progress and chats, so keep them in a safe place. Use **Reset local account** in the same settings section to start again.

The save indicator in the header shows whether local edits are saved. Tabs sharing the same browser storage follow the active session. If there is a conflict, export the unsaved edits before reloading. Avoid editing the same profile simultaneously in different tabs.

Keep using the same browser and file location. Separate file locations and different web origins may not share storage. Export a JSON blueprint from Questline settings to move a roadmap. Blueprints do not include player progress. Clearing site data removes local saves.

## Development

Use Node.js 22.13 or later with npm. From the extracted project directory run the following commands as needed.

```sh
npm ci
npm run dev
npm test
npm run build
npm run standalone
```

The dev server prints its local address. The production build writes the PWA into `dist` and preserves standalone editions. Run the standalone command last to recreate the portable HTML and exercise the compiled app in a simulated DOM. The PDF.js engine and its module worker are bundled locally. The portable HTML bundles the reader as a classic worker for browsers that restrict module workers on local files. A restrictive Content Security Policy must permit the local blob module and worker for this feature. See `PDFJS-LICENSE.txt` for the bundled PDF.js license.

The test suite exercises rank thresholds, season changes, XP reversals, gold bonuses, migration, the previous game and social flows, generated PDFs, the reader, preview edits, Studio import, local saves, proof requirements, undo and redo, JSON export, XP and cat movement. To check your own sample files, use `node pdf-test.mjs /path/to/example.pdf`. Sample documents stay outside the source tree.
