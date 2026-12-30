---
name: obsidian
description: Read, search, create, and edit notes in the Obsidian vault.
version: 1.0.0
author: Teknium (teknium1), Hermes Agent
license: MIT
platforms: [linux, macos, windows]
metadata:
  hermes:
    tags: [Obsidian, Notes, Markdown, Vault]
    related_skills: []
---

# Obsidian Vault

Work with Markdown copied here or shared through Library. Treat each approved Markdown file as a vault note. Preserve the heading hierarchy, YAML properties, tags, frontmatter, and links. Use `[[Note Title]]` for unambiguous cross-references and `[[Note Title#Heading]]` when targeting a section. If there is uncertainty about a linked title, surface it instead of inventing one.
When asked to write back to Obsidian, prepare a portable Markdown file with `library.import` and return its Library reference for manual download into the vault. A request to save in Do It For Me can use `note.create`. Use chat for an inline note or patch when the user asks for text only. Re-read or report the generated file name and verify the links match the requested notes.
