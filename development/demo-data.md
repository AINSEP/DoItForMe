# Lantern Kelp demo workspace

The Lantern Kelp Cooperative, people, places, contacts and records are fictional. CRM addresses use the reserved `example.invalid` domain. The seed generates its files locally and does not sign in to providers, start an engine, or send notifications. All demo Library files are shared with the in-app assistant so it can work through the same records as the user.

## Create and open a profile

```bash
corepack enable
pnpm install --frozen-lockfile
demo_profile=$(mktemp -d /tmp/difm-demo.XXXXXX)
pnpm run seed:demo --user-data "$demo_profile"
pnpm --filter difm-desktop run build:web
(
  cd apps/desktop
  DIFM_DEV_PORT=5275 DIFM_DEV_OPEN=0 DIFM_USER_DATA_DIR="$demo_profile" \
    node --disable-warning=ExperimentalWarning ../../evals/fixtures/calendar-host.mjs
)
```

Open `http://localhost:5275`. The Calendar fixture host supplies a fictional primary calendar through the same provider interface as the normal app. To open the same profile without the fake provider, use `DIFM_DEV_PORT=5275 DIFM_DEV_OPEN=0 DIFM_USER_DATA_DIR="$demo_profile" pnpm run dev`. Stop the host before reseeding or switching launch modes.

The seed always refuses the standard, legacy and configured app profiles, including symlink aliases. It requires an empty directory by default. `--force` permits adding fixtures to a different, non-empty profile. Keep a backup of any such profile before adding sample records. A completed profile has a `lantern-kelp-demo.json` manifest. When that manifest is present, a forced run reports that the data is already there. After a failed initial seed, use a fresh directory. The marker contains only the sample record IDs and seed timestamp.

## What to open

| Surface | Sample data |
| --- | --- |
| Docs | 15 editable records. **Lantern Kelp Pilot Kickoff** has dated commitments, a map and a handoff table. **Moonpool Volunteer Handbook** and **East Ramp Access Playbook** exercise lengthy documents. **Informe de acceso a la rampa** is a Spanish sample. |
| Sheets | Eight editable workbooks. **Lantern Kelp Pilot Budget** has a six-category bar chart, currency formatting and formulas. **Lantern Kelp Outreach CRM** has 2,000 contacts and a header. **Crate Order Totals** has four deliberately blank formula cells. |
| Slides | Six decks with 5, 6, 8, 10, 12 and 20 slides. Themes, image slides, speaker notes and two-column layouts vary. |
| PDFs | Ten files. **Moonpool Studio Lease.pdf** has blank signature and date fields on page 3. **Moonpool Receiving Scan.pdf** is an image-only page with receiving code KELP-4827. **Moonpool Volunteer Access Form.pdf** has editable fields on all three pages. |
| Folders | **DEMO · Lantern Kelp Cooperative** contains **Pilot Workspace** and **Seasonal Archive**, with 312 dated archive files in 12 nested lists. **Archive Index** references all 312 in one list. **Incoming Handoff** includes five files for a bulk move and a separate text source for Action Items. |
| Media | Three illustrated site maps and three synthetic WAV cues. Find the WAVs in the Library’s All tab or in Pilot Workspace → Media Desk. |
| To-dos and tasks | 110 To-dos across local due dates, all three priorities and several active or completed states, plus 10 recorded meeting decisions. Work Inbox also has tasks awaiting the user. |
| Calendar | A 3 PM gate handoff and 9 AM desk opening on the seed date, an upcoming pickup, an all-day maintenance hold, and two weekly meeting series. The fake provider presents 13 dated occurrences per series. |
| Action Items and Inbox | Four pending source-cited proposals. The Phone runs tab has four historical requests from **Moonpool Demo Desk**, with attachment links and completed or failed outcomes. **Lantern crate count from the desk** includes the scanned receiving log. |
| Schedules | Four paused desktop reminders across daily, weekday, weekly and one-time timing. |
| Studio and Trash | **Moonpool Check-in Board** has a tablet mockup. **Desk Check-ins by Shift** is a saved Playground chart. **Retired Moonpool Kiosk** is recoverable from Trash. Activity has a completed Design read. |
| Dashboard | The same seeded tasks, approvals, Calendar events, PDF fields, Inbox runs and schedule fault appear as links to their source records. |
| Memory and pages | Four saved memories, including one pinned entry, and two candidates. **Moonpool Desk Queue** is a pinned live task view. **East Ramp Readiness** is an unpinned checklist. |

Dates are relative to the local date at seed time. Start a fresh profile when revisiting scenarios involving “today” or “tomorrow.”

## Real-engine stress library

The files named `evals/scenarios/demo-*.json` use the existing harness and run against a fresh seeded profile for each engine and attempt. Dock cases can open a specific seeded record from the manifest. Main chat cases ask the assistant to find the record from its title or task context. The harness checks persisted changes, generated files, rendered state or navigation and enforces the per-engine duration budget. Approval cases check the recorded approval decision and resulting state. For example, the signature-handoff case expects blank fields and the signing screen, while the finalize case starts with a fictional human-applied mark and requires approval before producing a certified copy.

List a group without opening the app or an engine:

```bash
pnpm run evals --stress --page demo-pdfs --list
```

The owner or coordinator can remove `--list` on the engine-connected Mac. Use the per-case default data mode. The fake Calendar records external event writes in the case directory, including when the real assistant asks for approval.

## Coverage, journeys and held-out workflows

```bash
pnpm run evals --coverage
pnpm run evals --list
pnpm run evals --stress --list
pnpm run evals --holdout --list
pnpm run journeys --list
pnpm run journeys --section folders,pdfs,cross-page
```

Use the two list variants to keep the development and held-out workflows separate. Start a real run only at the owner or coordinator's request. The harness creates a fresh profile for each case. Calendar write scenarios turn off the job-application type only in the isolated fake-provider profile. That type normally prevents assistant writes to integrations.

The browser journeys run locally on request and write per-step results to `development/journeys`. They use bundled Chromium without sending assistant prompts. Eval artifacts include a redacted `trace.md` for each attempt, with engine-visible summaries when provided. The fixture gate seeds a throwaway profile, extracts its record names and checks the playbook independently of scenario files.
