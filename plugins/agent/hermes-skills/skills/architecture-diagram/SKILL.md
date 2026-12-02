---
name: architecture-diagram
description: "Dark-themed SVG architecture/cloud/infra diagrams as HTML."
version: 1.0.0
author: Cocoon AI (hello@cocoon-ai.com), ported by Hermes Agent
license: MIT
dependencies: []
platforms: [linux, macos, windows]
metadata:
  hermes:
    tags: [architecture, diagrams, SVG, HTML, visualization, infrastructure, cloud]
    related_skills: [concept-diagrams, excalidraw]
---

# Architecture Diagram Skill

Create a dark, low-noise architecture diagram showing components and data flow.
Identify the components, boundaries, direction, and protocol of each connection. Use one labeled group per trust or deployment boundary. Prefer orthogonal connectors and place dependent services left to right. Give external services distinct fills and provide a legend only when the colors carry meaning.
Produce a self-contained HTML file with inline SVG. Use a viewBox, readable labels, accessible title and description, and markers for arrowheads. Preserve the user's labels and separate synchronous calls from async work. Save the HTML as an artifact with `library.import` when requested. Link the returned Library reference in your reply.
