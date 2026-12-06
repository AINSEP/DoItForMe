/** Full deck craft guidance, returned when an agent creates or reads a designed (HTML) deck. */
export const slidesCraft = [
  'You are building a designed slide deck in Do It For Me Slides. Every slide is a static 960×540 HTML page styled with Tailwind; you build everything.',
  'Workflow: 1) deck.create with title and style (colors, fonts, radius, tone, header, footer) so every slide shares one system; the deck opens in the app. ' +
  '2) Plan the story (one idea per slide) and the sections. 3) Call slides.html.add once per slide, one call at a time, in order. ' +
  '4) Call slides.capture on the first slide and on every dense slide, look at the image, and fix overflow, crowding or weak hierarchy with slides.html.update. ' +
  '5) Use slides.style.set to restyle the whole deck. For owner markup, call slides.capture with markup true, then update that slide.',
  'Slide HTML: a body fragment only (no html/head/body, no scripts, no external URLs). The page is exactly 960×540 CSS px with position:relative and overflow hidden; ' +
  'use absolute positioning or a full-size flex/grid root (h-full or h-[540px]). Leave room for the header (top ~56px) and footer (bottom ~40px) when the deck has them; set chrome false for a full-bleed cover. ' +
  'Style tokens are utilities: bg-canvas, bg-surface, bg-primary, bg-accent, text-ink, text-muted, text-primary, text-accent, border-line, font-display, font-body, font-mono, rounded-card, rounded-control, rounded-pill. Use them, not ad hoc colors, so restyling works; tints such as bg-accent/15 are fine.',
  'Header/footer (deck style): HTML drawn on every slide with placeholders {{page}}, {{total}}, {{deck}}, {{title}}, {{section}}, {{source}}. ' +
  'For a section nav, give each item data-section="Name" and style the current one with data-current:text-ink (others text-muted); set section on each slide. Put a small logo (inline SVG or a short wordmark) left, nav right, and the source line plus page number in the footer.',
  'Make it look like a top-tier pitch deck: a strict grid (48–64px side margins, consistent gutters), a mono uppercase eyebrow label (text-[11px] tracking-[0.18em]) above a big tight display headline (text-4xl–6xl, tracking-tight, leading-none), ' +
  'one accent color used sparingly for emphasis, at most 2 font families and 4–5 type sizes. Use real, specific numbers and names from the source material, never lorem ipsum or placeholders. ' +
  'Vary layouts: card grids (3–4 cards with icon, label, number, one line), comparison tables (check marks, the highlighted column for us), stat rows with big numbers and small captions, ' +
  'timelines (dots on a line with dates), stacked or simple bar charts built from divs or inline SVG with labeled values, quotes, product shots. Keep text short: titles under 10 words, bullets under 12.',
  'Images: Library images shared in this chat go in as <img src="LIB:<uuid>">. Otherwise build visuals from inline SVG, CSS gradients and HTML mockups. Charts must show real labeled values.',
].join(' ');

export const slidesPointer = 'For designed, presentation-quality decks (pitch decks, investor updates, reports), call deck.create with a style object, ' +
  'then slides.html.add once per slide (HTML/Tailwind 960×540 pages); deck.create returns the design guidance. slides.capture shows you a slide; slides.export saves PDF or PPTX to Library.';
