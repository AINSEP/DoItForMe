---
name: ui-design
description: Plan and build web pages and mobile screens that read clearly at a glance, use consistent spacing and show realistic content.
---

# UI design

Use this when the user asks for a screen, app flow, web page, landing page, dashboard or mockup.

## Before you draw
1. Name the one job of each screen in a sentence ("pick a goal and start the first workout"). Anything that does not serve that job is secondary or goes.
2. Pick the frame: phone (390 wide) for mobile apps, tablet for split views, desktop for web pages and dashboards. A multi-step flow gets one screen per step.
3. Decide the content first. Write real copy for the user's domain: names, numbers, dates, prices and button labels a real product would ship. Never use lorem ipsum, "Title here" or placeholder grey boxes.

## Hierarchy
- One primary action per screen. Make it the most prominent control: full width on phones, filled, high contrast. Secondary actions are outlined or text buttons.
- Three text levels are usually enough: a heading (24-32px, semibold), body (15-16px) and a muted caption (13px). Do not add a fourth size unless a number must dominate, such as a balance or a score.
- Group related items and separate groups with space rather than lines. Group spacing should be about twice the spacing inside a group.

## Spacing and layout
- Use a 4px grid. Common steps: 4, 8, 12, 16, 24, 32, 48.
- Phone screens: 16-20px side padding, 44px minimum tap targets, the primary action in thumb reach near the bottom, the status bar and home indicator areas left clear.
- Web pages: a max content width of 1120-1200px, a 12-column feel, generous section padding (64-96px vertical), and one idea per section.
- Align everything to a few shared edges. Left-align text blocks longer than two lines.

## Color and type
- Start from one neutral scale and one accent color. Use the accent for the primary action, selection and key data only.
- Body text needs at least 4.5:1 contrast with its background; large text at least 3:1. Never place text on a busy photo without an overlay.
- Use one typeface family unless the user's brand says otherwise. Weight and size carry hierarchy, not extra fonts.

## Components and states
- Show the state the user cares about: a filled list, a selected option, a progress indicator. Add an empty state or error state only when the request is about that state.
- Forms: labels above fields, helpful placeholder examples, inline validation text below the field.
- Lists and cards: consistent padding, a clear leading element (avatar, icon or thumbnail), and a single trailing affordance.
- Icons support labels; they do not replace them for unfamiliar actions.

## Mobile onboarding pattern
Welcome with a clear value statement, then 1-3 steps that each ask one question (goal, level, schedule), a visible progress indicator, a skip option, and a final screen that leads straight into the first useful action.

## On the Design board
Create or reuse a board, add each screen with design.screen.add (one call per screen so they appear progressively), then check every screen with design.screen.capture and fix clipped text, overflow or low contrast before you report back. Summarize the design decisions in two or three sentences.
