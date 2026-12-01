---
name: job-screening
description: Screen job postings against confirmed candidate facts and track the decision before drafting.
---

# Screen job applications

1. Read the Job Application type with `list_task_types`. Check existing tasks before creating duplicates. Record the posting URL and capture the company, role, requisition ID, ATS, deadline, pay, location or schedule, and important terms when available.
2. Read `read_task_answers` for confirmed facts and preferences. Use `read_site_notes` for a known ATS domain. Ask when a preference or a material qualification is unknown.
3. Screen a batch of postings before doing any application preparation. Separate required and preferred qualifications. Pair each decisive requirement with a supported fact, a gap, or a question. Check for part-time hours, limited terms, commission-only compensation, relocation or onsite expectations, citizenship, and ITAR requirements. Quote ambiguous requirements and leave the eligibility decision to the user.
4. Save a Screening artifact and show the decision in chat. Give the reason when recording `skipped`, use `waiting-on-you` for unresolved questions, and move clear matches to `drafting`.
5. Keep credentials, CAPTCHAs, legal attestations, voluntary disclosures, and AI-detection or trick questions for the user. Leave any optional LinkedIn Follow control unchecked. Never submit or advance a control that could submit. Stop at `ready-to-submit` after review. Only the user records submission and its confirmation evidence.
