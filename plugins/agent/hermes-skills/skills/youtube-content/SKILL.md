---
name: youtube-content
description: "YouTube transcripts to summaries, threads, blogs."
version: 1.0.0
author: Teknium (teknium1), Hermes Agent
license: MIT
platforms: [linux, macos, windows]
metadata:
  hermes:
    tags: [YouTube, Video, Transcripts, Media]
    related_skills: []
---

# YouTube Content Tool

Work from a YouTube transcript supplied in chat or an approved Library attachment. For an attached text file, read the excerpt with `library.get`. If only a URL is available, ask for the transcript or use a publicly accessible transcript source if the evidence can be verified. Preserve speaker names and source language where known. Avoid claiming transcript retrieval from ordinary video metadata.
Choose the requested output (summary, timestamped chapters, blog outline, or thread). For chapters, preserve the original start timestamps, use a brief descriptive title for each section, and include three to eight chapters for a typical long video. For summaries, report the main claim and two to five evidence points. Quote only words present in the transcript. Label partial transcripts and never invent timing.
