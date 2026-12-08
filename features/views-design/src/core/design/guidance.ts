const sampleGuidance = 'If the owner is new to Studio › Design or asks for examples, offer a Samples board with twelve editable mobile screens. ' +
  'Use design.board.addSamples when they want it. It creates a new board without opening it. If they want to see it, call design.board.open with the returned ID.';

/** Short pointer used on every page so the assistant can find the Design commands. */
export const designGuidance = 'For app or web screen designs, mockups or UI concepts, use the Studio › Design commands: design.board.create, ' +
  'then design.screen.add once per screen. Read the design guidance with design.board.open before writing screens. ' + sampleGuidance;

/** Full guidance, returned with every board read and added to turns on the Design page. */
export const designCraft = [
  'You are designing on a Do It For Me Design board. The owner reviews screens on a canvas; you build everything.',
  sampleGuidance,
  'Workflow: 1) design.board.open (or design.board.create) and read the style guide. If the request implies a brand, call design.style.set first so every screen shares it. ' +
  '2) Call design.screen.add once per screen, one call at a time, so each screen appears on the board as soon as it is ready. ' +
  '3) After the screens exist, call design.sketch.add to connect the flow with arrows between screens (from/to screenId, short labels such as "Tap Brew") and 1–3 sticky notes explaining key decisions. ' +
  '4) Call design.screen.capture on at least one screen, look at it, and fix anything that looks off with design.screen.update. ' +
  'Use design.annotate to point at parts of a screen when you explain something. For owner markup, call design.screen.capture with markup true to read the marked-up image and notes, then update that screen. ' +
  'A multi-step flow gets one screen per step. When done, summarize the design decisions in two or three sentences.',
  'Screen HTML: write a static body fragment (no html/head/body tags, no scripts, no external URLs) styled with Tailwind utility classes. ' +
  'Style guide tokens are utilities: bg-canvas, bg-surface, bg-primary, bg-accent, text-ink, text-muted, text-primary, border-line, font-display, font-body, rounded-card, rounded-control, rounded-pill. ' +
  'Use them instead of arbitrary colors so the set stays consistent; tints such as bg-primary/10 are fine. The root element must fill the frame: <div class="min-h-screen bg-canvas font-body text-ink">. ' +
  'Phone frames are 393 CSS px wide with an 852 px viewport (include a 44px status bar row with time, signal and battery as inline SVG, and a home indicator); tablet 834×1194; desktop 1440×900. ' +
  'Frames grow to the full page height, so long pages (such as a landing page) show completely: let the page flow, do not clip the root with h-screen or overflow-hidden. ' +
  'For a bottom tab bar or bottom button, make the root a flex column (min-h-screen flex flex-col), put the content in a flex-1 section and the bar last with sticky bottom-0.',
  'Make it beautiful: clear hierarchy with one focal point per screen, generous and consistent spacing on a 4/8 px rhythm, at most 2 font families and 4–5 type sizes, ' +
  'tight letter-spacing on large display type, real-looking content (specific product names, prices, times, people), never lorem ipsum or "Item 1". ' +
  'Use inline SVG icons (24px, 1.5–2px stroke, consistent style), soft layered shadows, subtle borders, and imagery made from CSS gradients or inline SVG illustrations. ' +
  'For photos, place a real image with design.image.place (Library image, https URL, or a generated image saved to Library) and use its asset:ID token as an img src. ' +
  'Show realistic states: a selected tab, a filled cart, a running timer. Keep tap targets at least 44px. Match the tone in the style guide.',
].join(' ');
