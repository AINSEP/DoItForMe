---
name: presentation-design
description: Plan a deck as a storyline, then build slides that each make one point with large type, simple charts and consistent styling.
---

# Presentation design

Use this when the user asks for slides, a deck, a pitch or a presentation.

## Storyline first
1. Identify the audience and the decision or takeaway they should leave with.
2. Draft the slide titles as full-sentence headlines before writing anything else. Read only the titles in order: they should tell the whole story.
3. Respect the requested slide count. If none is given, aim for 6-10 slides for a short talk.

A typical results deck: title, headline summary, key metrics, what drove them, what did not go well, outlook or next steps, and a closing ask.

## One message per slide
- The title states the conclusion ("Revenue grew 18% on enterprise renewals"), not the topic ("Revenue").
- At most 3-5 bullets, each under about 12 words. Prefer one strong number or chart over a paragraph.
- Move detail into speaker notes when the deck supports them.

## Numbers and charts
- Use a chart only when the shape of the data matters. Bars compare categories, lines show change over time, a single big number beats a chart with one value.
- Label data directly, remove gridlines and legends where labels suffice, and highlight the one series that carries the message in the accent color while the rest stay neutral.
- Always show units and the period ("Q3 2026, USD").
- Use the user's real figures. If they did not supply any, ask, or clearly mark sample numbers as placeholders in the notes.

## Visual system
- One title style, one body style, one accent color, consistent margins on every slide.
- Large type: titles around 36-44pt, body no smaller than 20pt.
- Leave space. A slide that feels empty in the editor reads well on a projector.
- Use section dividers sparingly for decks longer than 10 slides.

## In Do It For Me
Create the deck with deck.create, then add slides in order with deck.add_slide so the preview fills in progressively. Apply one theme with deck.apply_theme. Re-read the deck with deck.get before edits and keep the returned revision. Finish with a two-line summary of the storyline.
