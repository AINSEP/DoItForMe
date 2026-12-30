# Tasks: one general pattern for "do it for me"

2026-11-30 · Draft for owner review. Based on how the owner applies to jobs today with Claude Code and Claude in Chrome (session `applying-to-jobs-be`, files in `~/Desktop/Applying to Jobs/`).

## The pattern

Job applying is one example of a general loop:

```
Intake → Screen → Draft → Approve → Do (browser/tools) → STOP before anything irreversible → Human finishes → Log status + proof
```

What carries over to any task:

- **Rules:** hard rules the agent must follow (e.g. "never click Submit").
- **Facts:** the only trusted source about the user (the résumé, for jobs).
- **Saved answers:** reusable answers to common questions (contact, work authorization).
- **Site notes:** quirks per website (iCIMS iframes, Workday needs an account).
- **Human-only steps:** passwords, CAPTCHAs, legal "I accept", trick questions, and the final Submit/Pay/Send.
- **A durable record:** state that survives restarts and context resets (today that's a markdown handoff file).

## Two ideas

- A **task type** (a "playbook") describes one kind of work. It holds the intake fields, screening criteria, steps, drafts it produces, human gates and status list. Job Application is the first. Task types come from plugins, so "Apply to Jobs" is an agent plugin that ships a task type, its skills (e.g. cover-letter voice) and its site notes.
- A **task** is one instance: "Apply to UCLA Program Analyst, req 12345".

## Storage (all tables in `app.db`, none per task)

| Table | Holds |
|---|---|
| `task_types` | id, name, plugin id, field schema (JSON), status list, gate rules |
| `tasks` | id, type, title, status, fields (JSON, validated against the type), source URL, created/updated |
| `task_dependencies` | task id and prerequisite task id (one row per link) |
| `task_steps` | task id, step, state (todo/doing/waiting-on-you/done/failed), attempt, notes |
| `task_artifacts` | task id, kind (cover letter, answer, PDF), draft or approved, file reference |
| `task_events` | task id, time, what happened, evidence (screenshot or confirmation URL) |
| `saved_answers` | question key, answer, scope (global or per task type) |
| `site_notes` | domain, notes, last updated |
| `facts` | profile facts with their source (e.g. résumé), user-editable |

Secrets (logins) never go here. The agent never types passwords: the user logs in.

## Statuses (shared by every task type)

`new → screening → skipped(reason) | drafting → waiting on you → in progress → ready for you to submit → submitted (confirmed) → follow-up/interview → done`

A task type may rename these (e.g. "Applied") but maps them onto this shared list, so the Work views can show every task together.

## Task dependencies

A task is ready when every task it waits for has status `done`. A task with no prerequisites is ready. Readiness is separate from a task's own status and its playbook's run requirements. A prerequisite marked submitted or skipped still blocks readiness.

Moving a prerequisite to Trash keeps the link and blocks readiness. Restoring it makes its current status count again. Permanent deletion leaves the prerequisite ID in the link with no task record or title attached. It blocks readiness until someone explicitly removes or replaces the link. Purging the waiting task removes its outgoing links. Reopening a done prerequisite makes its dependents wait again. The next agent start checks the new status. A run already in progress can finish.

When completing a prerequisite makes its dependent ready, the same transaction records one readiness activity entry. Saving a done prerequisite again leaves the activity unchanged. Reopening and then completing it can record a new readiness transition. Restoring a previously completed prerequisite or explicitly removing a link recalculates readiness. A readiness transition never starts a run.

## Interrupted task runs

An interrupted run keeps completed steps and saved drafts. Its active step is marked failed, open external-read receipts become unknown, and the task returns to Drafting or another status allowed by its playbook. The existing interruption activity is recorded in the same transaction. On restart, an older task whose latest attempt was interrupted can still show In progress. Startup corrects its status and keeps its existing interruption entry.

A person can start a fresh attempt after checking what the previous run did. An interrupted run blocks its task goal until a person resumes it. Startup applies the same rule before considering any reserved goal continuations.

## Nav

- **Work:** an inbox of everything waiting on you, across all task types.
- **Tasks:** All Tasks and To-dos. All Tasks is filterable by type and status.
- **Custom:** an enabled plugin gets a page for each task type it contributes, such as Job Applications or Meeting Decisions.

## Lessons from job applying built in

- A hard stop before any submitting button, enforced by the app, not only the prompt. The WorkOS accident is the reason.
- Confirm "submitted" from proof (a dashboard screenshot or confirmation page), never "likely submitted".
- Screen in bulk before opening any form.
- Drafts appear in chat for approval and are saved as artifacts, so they survive context resets.
- Per-site quirks are saved and reused.

## Open questions

1. Should "Work" and "Tasks" be separate nav sections, or one section with an inbox view?
2. Should job tracking import the current markdown handoff table as the first data?
