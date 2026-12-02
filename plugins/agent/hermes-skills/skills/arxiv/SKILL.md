---
name: arxiv
description: "Search arXiv papers by keyword, author, category, or ID."
version: 1.0.0
author: Hermes Agent
license: MIT
platforms: [linux, macos, windows]
metadata:
  hermes:
    tags: [Research, Arxiv, Papers, Academic, Science, API]
    related_skills: [pdf]
---

# arXiv Research

Search arXiv by ID, keyword, author, or category. For a known identifier fetch `https://arxiv.org/abs/<id>` using `web.fetch`. For discovery use the configured Web Search plugin or the public arXiv API via `web.fetch`, then verify each selected abstract page. Use the canonical arXiv ID and abstract URL.
Report title, authors, submission date, and the paper's contribution as stated in its abstract. Label newest versions when relevant and distinguish preprints from journal versions. If the user asks for findings, separate the authors' claims from independent conclusions. If retrieval fails report the source or ID that could not be checked.
