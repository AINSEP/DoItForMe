export function readCardDom(surface, inline) {
  const clean = (text) => text?.replace(/\s+/g, ' ').trim();
  const text = clean(surface.innerText ?? surface.textContent);
  const labels = [...surface.querySelectorAll('button, [role=button]')].map((node) => clean(node.getAttribute('aria-label') ?? node.textContent));
  // Inline forms require a UI decision. Do not infer a plan or submit their preselected options.
  if (inline) return { title: clean(surface.getAttribute('data-approval-inline')), text, labels, hasChoices: true };
  const details = [...surface.querySelectorAll('dl dt')];
  const detail = (label) => clean(details.find((node) => clean(node.textContent) === label)?.nextElementSibling?.textContent);
  const document = surface.ownerDocument;
  return {
    title: clean(surface.getAttribute('aria-label') ?? surface.querySelector('h1, h2, [role=heading]')?.textContent),
    text,
    destination: detail('Destination'),
    action: detail('Action'),
    // The review payload can be in collapsed disclosures and absent from innerText.
    reviewText: clean([...surface.querySelectorAll('dl dd')].map((node) => node.textContent).join(' ')),
    reviewLines: [...surface.querySelectorAll('.mcpui-detail-code pre')].flatMap((node) => node.textContent.split(/\n/u).map(clean).filter(Boolean)),
    labels,
    hasChoices: Boolean(surface.querySelector('[data-mcpui-choice]')),
    plan: [...document.scripts].map((script) => /^\s*(?:var|let|const) PLAN\s*=\s*(.+);\s*$/m.exec(script.textContent)?.[1]).find(Boolean),
  };
}

export const decisionLabel = {
  confirm: /^(Approve(?: all)?|Allow(?: once)?|Confirm(?: and create)?|Accept|Continue|Yes|Create To-do|Create Meeting Decision|Create schedule|Resume schedule|Save schedule|Save changes|Move to Trash|Delete permanently|Organize|Save signed copy|Submit form|Enable browser|Create watch|Resume|Retry delivery|Run now|Apply change|Share once|Start recording|Discard recording|Upload recording|Share transcript|Apply image edit)$/i,
  cancel: /^(Deny|Decline|Reject|Cancel|Not now)$/i,
};

// Only take the existing operator IPC input out of the card. Never execute the frame script,
// infer the exchange ID from the card ID, or pick any options on behalf of the scenario.
export function cardAnswer(card, decision) {
  if (!card?.title || card.hasChoices || !card.plan) return;
  let step;
  try { step = JSON.parse(card.plan)?.[decision]; }
  catch (error) {
    if (error instanceof SyntaxError) return;
    throw error;
  }
  if (step?.toolName === 'chat.answerApproval' && step.params?.decision === decision &&
    /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(step.params.__exchangeId)) {
    return { __exchangeId: step.params.__exchangeId, decision };
  }
}

async function readSurface({ surface, decision, diagnostic, inline = false }) {
  // A detached or navigating frame is not a card; keep the error class for the diagnostic.
  const unread = (error) => { diagnostic.unread = error?.name; return null; };
  if (!await surface.isVisible().catch(unread)) return;
  const card = await surface.evaluate(readCardDom, inline, { timeout: 500 }).catch(unread);
  if (!card) return;
  diagnostic.labels = card.labels;
  // Prefer the role + semantic action, independent of copy and localization.
  const role = surface.getByRole('button');
  const attribute = inline ? 'data-approval-decision' : 'data-mcpui-action';
  const tagged = role.and(surface.locator(`[${attribute}="${decision}"]`));
  const taggedCount = await tagged.count();
  if (inline) return { card, control: taggedCount === 1 ? tagged : undefined };
  const named = surface.getByRole('button', { name: decisionLabel[decision] })
    .and(surface.locator(':not([data-mcpui-action])'));
  const control = taggedCount === 1 ? tagged : !taggedCount && await named.count() === 1 ? named : undefined;
  if (taggedCount || card.plan) return { card, control };
}

export async function readPendingCard(page, cardId, decision) {
  const host = page.locator(`[data-approval-card="${cardId}"]:visible`);
  const surfaces = [];
  const inline = host.locator('[data-approval-inline]:visible');
  if (await inline.count()) {
    const diagnostic = { inline: true, labels: [] };
    const found = await readSurface({ surface: inline, decision, diagnostic, inline: true });
    return { ...found, surfaces: [diagnostic] };
  }
  // Read the rendered Jini confirmation, not the hidden parent-DOM mirror or a stale outcome.
  for (const iframe of await host.locator('iframe:visible').all()) {
    const url = await iframe.getAttribute('src', { timeout: 500 }).catch((error) => error?.name);
    const diagnostic = { url: url?.startsWith('data:') ? 'data:<sandbox>' : url, labels: [] };
    surfaces.push(diagnostic);
    const found = await readSurface({ surface: iframe.contentFrame().locator('body'), decision, diagnostic });
    if (found) return { ...found, surfaces };
  }
  if (surfaces.length) return { surfaces };
  return { ...await readFrameCard(page, decision, surfaces), surfaces };
}

// Some cards render inside the MCP UI sandbox frame with no parent host; take one only when it is the single live card.
async function readFrameCard(page, decision, surfaces) {
  const live = [];
  for (const frame of page.frames().filter((item) => item !== page.mainFrame())) {
    const diagnostic = { url: frame.url().startsWith('data:') ? 'data:<sandbox>' : frame.url(), labels: [], child: true };
    const found = await readSurface({ surface: frame.locator('.mcpui-surface').first(), decision, diagnostic });
    if (diagnostic.labels.length) surfaces.push(diagnostic);
    if (found) live.push(found);
  }
  return live.length === 1 ? live[0] : {};
}
