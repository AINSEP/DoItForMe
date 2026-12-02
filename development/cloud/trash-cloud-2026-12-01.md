# Unified Trash — cloud/trash

Implemented from `origin/main` at `0ceb095`. The owner browser-mode checks below are unverified. The Cloud implementation uses the repository's `npm run gates` command for lint, typechecking, and compilation. No automated test suites or browser walkthrough ran.

Administration → Trash uses the installed Jini Admin Trash screen as the design reference. The desktop and browser hosts share the same Trash service, retention policy, command approvals, and database adapters. DIFM's document, spreadsheet, slide deck, and media items live in Library. Pinned views supply custom sidebar pages. Plugin-owned data includes installed packages, local overrides, plugin notes, saved answers, and tasks.

Restored schedules are paused. Restored plugin packages are disabled. They can be re-enabled from their existing management pages. Older schedules that were already marked deleted and dismissed Action Items are imported with the first launch time as their deletion timestamp because their original tables stored no deletion time. Previously hard-deleted data cannot be recovered from those tables. Credential and integration restoration requires the owner's Trash page. Account disconnect and permission revocation continue to take effect immediately.

## Start browser mode

Use a disposable data directory. The same directory is required across the restart steps.

```sh
export DIFM_USER_DATA_DIR="$(mktemp -d /tmp/difm-trash-owner.XXXXXX)"
DIFM_DEV_OPEN=0 npm run dev
```

Open the loopback address printed by the launcher. Use a configured Codex or Claude agent for the FAB checks. Keep production credentials and records outside this profile.

## Administration → Trash

- [ ] Open **Administration → Trash** and check the **Trash** heading, retention text, empty state, loading state, and **Refresh**. Confirm selection actions are disabled with zero rows.
- [ ] Trash two records. Check each **Title** and its slug or record ID subtitle, **Kind**, **Deleted at** in browser local time, **Deleted by**, and **Days left**. Hover the days value to see the original purge date.
- [ ] Click an individual row checkbox. Confirm the selection count and that **Restore** and **Delete permanently** become available. Toggle it off. Use the header checkbox to select every row, verify its mixed state with only one row selected, and clear all.
- [ ] Click a **Deleted by** entry. In **Deletion audit**, check the item title, audit ID, item ID, kind, date, actor, and AI run or source and command operation IDs when present. Use **Close** and Escape to dismiss it.
- [ ] Select rows and click **Restore**. Check the success count and live records, including original IDs, links, inputs, and history. Verify restored rows disappear from Trash.
- [ ] Trash a pinned custom page, then pin another view with the same title. Restore the first page alongside an unrelated item. The unrelated item should restore while the conflicting item stays selected with its error. Rename or unpin the active page and retry **Restore**.
- [ ] Select two disposable rows and click **Delete permanently**. Review the listed titles, kinds, IDs, and total in the approval card. Use **Decline** and repeat using Escape. Both choices should retain the rows. Open the card again and confirm with **Delete permanently**. Only the approved selection should disappear.
- [ ] With at least two disposable rows in Trash, select one and click **Empty Trash**. The approval should show all of the rows. Decline, reopen, and approve. Confirm the empty state and disabled actions.
- [ ] With an approval open, use another app tab to restore an approved target or add an item to Trash. Confirm an outdated proposal cannot purge a changed collection.
- [ ] Import a file twice with two names. Purge one copy and verify the other still opens. Purge the remaining copy and verify it is absent from Library and Trash. With the host stopped, confirm that its unreferenced SHA-256 blob is gone from the disposable profile’s `library` directory.

## Original deletion controls

For each item, cancel or dismiss any confirmation first, then repeat and complete it. Verify the item disappears from its usual list or search, appears once in Trash with the correct kind, and reopens after restore.

| Workspace | Browser controls and fields to check |
| --- | --- |
| Library | Import a document or PDF, a CSV or XLSX sheet, a PPTX slide deck, an image or video, and an arbitrary file. Open each item dialog, use **Move to Trash**, then **Cancel** or accept the browser confirmation. Check **Close** and reopen the restored item to verify the original file and metadata. If available in an older profile, include a migrated linked document and check its Notes link. |
| Notes | Open a saved note. Click **Move to Trash**, click **Keep note**, then repeat and click **Confirm move to Trash**. Verify its title, tags, body, and backlinks after restore. |
| Tasks and To-dos | Open a regular task and a To-do. Click **Move to Trash** and exercise both browser confirmation outcomes. Verify restored status, steps, drafts, activity, and file attachments. Check that an active or waiting-for-review task cannot be trashed through the button. |
| Action Items | Dismiss a pending item. Check for an **Action item** row, restore it, and verify it can be reviewed and turned into a To-do. Check Dismiss on a chat-generated item through the assistant and its existing approval card. |
| Views and custom pages | Use **New view** to create a view. Test **Move to Trash** on the saved view and on a pinned view. Verify the pinned sidebar entry and its route return after restoring the **Custom page** row. |
| Schedules | Delete a disposable schedule with prior run history through **Move to Trash**. Exercise both browser confirmation outcomes. Restore and verify its name, schedule inputs and run history, and paused state. Resume it explicitly. |
| Memory | Use **Move to Trash**, **Cancel**, and **Confirm move to Trash** on an accepted memory item. Try **Reject** on a candidate and restore it to the review queue. Add a duplicate fact after trashing the original, confirm restore reports the conflict, move the duplicate to Trash, then restore the original. |
| Chats | Use a conversation's **Move … to Trash** icon in chat history. Check browser cancel and accept, then restore and reopen its transcript. Repeat from the FAB with **Move chat to Trash**. Verify the control is disabled during an active turn. |
| Agent Plugins | In a plugin inspector, open **Data**. Test **Move task data to Trash**, **Cancel**, and **Confirm move to Trash** with plugin tasks and a scoped saved answer. In the override editor choose **Use package version** or **Delete local copy** and restore its override. Clear plugin notes and save, then restore the original notes. For a disposable non-bundled package use **Move plugin to Trash**, **Cancel**, and **Confirm move to Trash**. Verify restore returns a disabled package. |
| Secrets and API Keys | Use a disposable credential. In **Secrets**, check **Move to Trash**, **Cancel**, and **Confirm move to Trash**. Repeat for an API key using its remove confirmation. In Trash confirm that only the label and metadata appear. Restore from Administration and verify the credential is masked in Secrets and usable only through its normal authorized connection. |
| Integrations | Add a disposable user-configured server and check **Move server to Trash**, browser cancel, and browser accept. Restore it from Administration and use **Check connection** to see its existing tool grants. |

## Settings and automatic purge

- [ ] Open **Settings → Workspace → Trash retention**. Check **Automatically delete after** offers **7 days**, **30 days**, **60 days**, **90 days**, and **Never**. The default is **30 days** in a new profile.
- [ ] Choose each value. Verify **Trash retention saved**, reload the browser tab, and verify the value persists. Trash a fresh item at each setting. The older rows should keep their previous purge dates. Items added under **Never** should display **Never**, even after changing the setting again.
- [ ] Stop the disposable host. Using a local SQLite editor, set the `purge_at` value of a disposable file's `trash_items` row in `app.db` to one minute in the past. Keep a second future-dated item and an item with a null purge date. Restart the same profile. The expired item should disappear at startup. The other two should remain.
- [ ] Leave the host open for the daily sweep. Confirm a row that expires while the host is open is removed by the next daily sweep. Repeat with a disposable chat in `chats.db` to check both stores.

## FAB chat

- [ ] Open the FAB from a workspace page. Ask for recently deleted items and verify **trash.list** displays matching records. Ask “Bring back the doc I deleted yesterday.” Use a single disposable document deleted on yesterday’s browser-local calendar date. Confirm **trash.restore** brings it back. Repeat with two matches and verify the assistant asks which one you mean.
- [ ] Ask the FAB to move a shared document or a note to Trash. Open its deletion audit and verify **AI run** and the run ID. Restore the record from Trash.
- [ ] Ask the FAB to permanently delete one selected disposable item and then to empty Trash. In each case check the title, description, item list, **Decline**, **Confirm this request**, and Escape. Verify that the data stays in Trash until affirmative approval.
