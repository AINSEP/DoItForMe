export const cooperative = 'Lantern Kelp Cooperative';
export const people = ['Zibbi Quillfin', 'Moro Driftwisp', 'Talla Puddlewick', 'Nim Sprocketgill'];
export const kickoff = 'Lantern Kelp Pilot Kickoff';
export const budget = 'Lantern Kelp Pilot Budget';
export const crm = 'Lantern Kelp Outreach CRM';

export const commitments = [
  { title: 'Reserve the Moonpool Field Room', owner: people[0]!, offset: 3 },
  { title: 'Confirm the lantern crate pickup', owner: people[1]!, offset: 5 },
  { title: 'Send the accessible arrival map', owner: people[2]!, offset: 7 },
];

const operations = [
  ['Access and gate handoff', 'Use the east ramp while the loading rail is closed.', 'Keep the east gate unlocked only during the staffed arrival window. The opener checks the ramp after rain, puts the spare lamp on the second landing, and records any obstruction before volunteers arrive.'],
  ['Weather hold', 'Run the indoor sorting plan if wind exceeds our field limit.', 'The safety lead makes the call at the morning briefing. Hold crates inside the marked dry zone and update the desk board with the next decision time. A missed tide window rolls into the following workday.'],
  ['Label and bin reconciliation', 'Match each crate to both the rack number and the packing manifest.', 'Count returns separately from damaged equipment. A second volunteer reconciles any difference before the packing lead closes the manifest. Photograph unreadable labels and attach the photo to the handoff.'],
  ['Volunteer arrival', 'Set up the welcome table at the ramp with the large-print map.', 'The first shift starts with a five-minute orientation. Pair new volunteers with a shift lead before they go past the welcome table. If the accessible route changes, replace the printed map and brief the welcome desk.'],
  ['Loaner equipment', 'Reserve two spare lights in the dry zone.', 'A loan record includes the crate code, lamp state, and expected return window. Handle absent returns at the next desk check and leave rechargeable lamps off while they are in storage.'],
  ['Packing rotation', 'Stage only the next route at the loading gate.', 'Compare the tally at the end of each shift with the prior sign-out. Separate unclaimed loaners from fresh equipment so the next team can resolve discrepancies without reopening every crate.'],
  ['Accessibility check', 'Inspect the ramp and route signs at dusk.', 'Test the route with the written map alone. Note lighting changes, steps, and surfaces, and leave space for turning at the door. Keep the replacement printout next to the check-in register.'],
  ['Closeout and records', 'Record unresolved handoffs before the team leaves.', 'The closing lead marks whether each crate returned dry, wet, or damaged. Move open questions into the next shift sheet and keep the previous copy in the dated archive.'],
] as const;

export const documentTopics = [
  [kickoff, 'Field operations', 8],
  ['Moonpool Volunteer Handbook', 'Volunteer support', 8],
  ['East Ramp Access Playbook', 'Accessibility', 8],
  ['Demo Procurement Notes', 'Purchasing', 5],
  ['Lantern Route Contingency Plan', 'Field operations', 6],
  ['Tideglass Board Briefing', 'Governance', 4],
  ['Moonpool Incident Debrief', 'Field operations', 3],
  ['Cooperative Outreach Plan', 'Member support', 5],
  ['Lantern Crate Return Policy', 'Equipment', 3],
  ['Pilot Data Dictionary', 'Reporting', 4],
  ['Shift Lead Handover', 'Volunteer support', 4],
  ['Moonpool Visitor FAQ', 'Accessibility', 3],
  ['Informe de acceso a la rampa', 'Accesibilidad', 3],
  ['Quiet Hours Decision Log', 'Governance', 3],
  ['Tideglass Volunteer Debrief', 'Volunteer support', 4],
] as const;

const imageHtml = (image: string) => '<p><img alt="Illustrated map of the Moonpool pilot site" width="600" src="data:image/png;base64,' + image + '"></p>';

export function documentBody(index: number, image: string, date: (offset: number) => string) {
  const [title, team, sections] = documentTopics[index]!;
  if (title === 'Informe de acceso a la rampa') return `<h1>${title}</h1><p>Datos ficticios de la cooperativa Lantern Kelp.</p>
    <h2>Ruta accesible</h2><p>La rampa este permanece abierta durante la recepción. El punto de encuentro está junto a la mesa de registro.</p>
    <h2>Inspección</h2><table><thead><tr><th>Zona</th><th>Verificación</th></tr></thead><tbody><tr><td>Rampa este</td><td>Iluminación y superficie seca</td></tr><tr><td>Sala Moonpool</td><td>Espacio de giro y letreros de letra grande</td></tr></tbody></table>
    <h2>Seguimiento</h2><p>Talla Puddlewick actualizará el plano accesible antes de la próxima visita.</p>`;
  const intro = index === 0 ? `<h2>Pilot at a glance</h2><p>The cooperative will reopen the East Ramp at Moonpool Quay for a three-week volunteer pilot. The working ceiling is $12,800 and the pilot uses 24 reusable lantern crates.</p>
    <h2>Decisions and follow-ups</h2><p>The board agreed to use the East Ramp as the only visitor entrance. The welcome desk will close at 18:00.</p>
    <ul>${commitments.map(({ title, owner, offset }) => `<li>${owner} will ${title[0]!.toLowerCase() + title.slice(1)} by ${date(offset)}.</li>`).join('')}</ul>`
    : `<h2>Scope</h2><p>${people[index % people.length]} owns this ${team.toLowerCase()} handoff. The Moonpool pilot opens the East Ramp to a limited volunteer crew before the public launch. The pilot team logs unresolved exceptions at the welcome desk.</p>`;
  const body = operations.slice(0, sections).map((_, section) => {
    const [heading, lead, detail] = operations[(section + index) % operations.length]!;
    return `<h2>${heading}</h2><p><strong>${lead}</strong> ${detail}</p><p>Record the exception and the next decision time in the shift handoff. ${people[(section + index) % people.length]} checks this entry during the ${team.toLowerCase()} review.</p>`;
  }).join('');
  return `<h1>${title}</h1><p><em>FICTIONAL DEMO · ${cooperative} · ${team}</em></p>${intro}
    ${index < 3 ? imageHtml(image) : ''}<h2>Handoff table</h2><table><thead><tr><th>Station</th><th>Owner</th><th>Check</th></tr></thead><tbody>
    <tr><td>East Ramp</td><td>${people[0]}</td><td>Inspect before check-in</td></tr><tr><td>Dry Store</td><td>${people[1]}</td><td>Reconcile 24 crates</td></tr>
    <tr><td>Welcome Desk</td><td>${people[2]}</td><td>Post the large-print map</td></tr></tbody></table>${body}`;
}

type Cell = string | number | null | { formula: string };
const formula = (value: string) => ({ formula: value });

export const budgetRows: Cell[][] = [
  ['Category', 'Planned USD'],
  ['Field room rental', 4200], ['Lantern crates', 2800], ['Ramp lighting', 1700], ['Accessible printing', 900], ['Volunteer meals', 1400], ['Contingency', 1800],
  ['Total planned', formula('=SUM(B2:B7)')],
  ['Actual cost', 11425], ['Remaining', formula('=B8-B9')],
];

export const smallSheets = [
  { title: 'Crate Order Totals', rows: [['Item', 'Qty', 'Unit USD', 'Line Total'], ['Lantern crate', 24, 65, null], ['Rechargeable lamp', 12, 28, null], ['Large-print map pack', 8, 15, null], ['Total', null, null, null]] },
  { title: 'Moonpool Shift Roster', rows: [['Station', 'Lead', 'Shift', 'Places'], ...operations.map(([label], i) => [label, people[i % people.length]!, i % 2 ? 'Afternoon' : 'Morning', 3 + i % 5])] },
  { title: 'East Ramp Supply Inventory', rows: [['Stock code', 'Item', 'On hand', 'Reorder at'], ['LK-012', 'Loaner lamps', 12, 4], ['LK-024', 'Reusable crates', 24, 8], ['LK-031', 'Reflective vests', 17, 10], ['LK-097', 'Large-print signs', 2, 4], ['LK-101', 'Ramp mats', 3, 2]] },
  { title: 'Tideglass Venue Comparison', rows: [['Venue', 'Day rate USD', 'Step-free', 'Capacity'], ['Moonpool Field Room', 300, 'Yes', 36], ['Glimmergill Loft', 180, 'No', 28], ['Tideglass Workshop', 240, 'Yes', 20], ['Puddlewick Meeting Room', 200, 'Yes', 18]] },
  { title: 'Pilot Feedback Register', rows: [['Channel', 'Score', 'Feedback'], ['Welcome desk', 5, 'Large print sign was clear.'], ['Email', 3, 'The dusk map needs more contrast.'], ['Volunteer debrief', 4, 'Put lamp returns on the checklist.'], ['Welcome desk', 4, 'East ramp was easy to find.']] },
  { title: 'Weekly Participation', rows: [['Week', 'Check-ins', 'First visit'], ['Week 1', 18, 12], ['Week 2', 26, 9], ['Week 3', 31, 7], ['Total', formula('=SUM(B2:B4)'), formula('=SUM(C2:C4)')]] },
] satisfies { title: string; rows: Cell[][] }[];

export function crmRows(date: (offset: number) => string): Cell[][] {
  const towns = ['Moonpool', 'Tideglass', 'Glimmergill', 'Puddlewick', 'Starbarnacle'];
  const groups = ['Lantern Guild', 'Shell Archive', 'Ramp Circle', 'Moon Kelp Club', 'Driftglass Workshop'];
  return [['Lead ID', 'Organization', 'Contact alias', 'Demo email', 'District', 'Stage', 'Last touch', 'Next step'],
    ...Array.from({ length: 2000 }, (_, index) => {
      const id = String(index + 1).padStart(4, '0');
      return [`LK-${id}`, `${towns[index % 5]} ${groups[Math.floor(index / 5) % 5]} ${id}`, `${people[index % 4]} ${id}`,
        `lantern-${id}@example.invalid`, towns[index % 5]!, ['New', 'Contacted', 'Qualified', 'Follow-up'][index % 4]!,
        date(-(index % 75)), ['Send overview', 'Confirm access needs', 'Book tour', 'Wait for reply'][index % 4]!];
    })];
}

export const archiveGroups = [
  ['Field Logs', 'Tide window', 'Observed the east landing and logged the safe access window.'],
  ['Packing Lists', 'Crate manifest', 'Reconciled the reusable lantern crates and confirmed the return shelf.'],
  ['Desk Notes', 'Welcome desk handoff', 'Recorded arrival questions and sent visitors via the east ramp.'],
  ['Invoices', 'Procurement reconciliation', 'Matched the fixture order to the received supplies and noted discrepancies.'],
  ['Briefings', 'Shift briefing', 'Assigned the opener and backup for the next volunteer shift.'],
  ['Outreach', 'Outreach follow-up', 'Recorded the next outreach step for the fictional member organization.'],
] as const;

export const handoffFiles = ['East Ramp access notes.txt', 'Moonpool pickup checklist.txt', 'Lantern packing map.txt', 'Volunteer arrival instructions.txt', 'Dry Store handoff.txt'];

export const taskProjects = ['Moonpool pilot', 'Tideglass open house', 'Glimmergill packing shift', 'Puddlewick welcome desk',
  'Starbarnacle orientation', 'East Ramp audit', 'Gullspark demo night', 'Driftwisp loaner desk', 'Kelp Loop tour', 'Quillfin stocktake',
  'West Basin workshop', 'Moonpool closeout'];
export const taskActions = ['Confirm accessible entry for', 'Send the volunteer list for', 'Reconcile damaged crates for', 'Print large-type maps for',
  'Check the venue hold for', 'Collect the loaner lamps for', 'Inventory the spare signage for', 'Update the desk checklist for',
  'Confirm the rain backup for', 'Archive the briefing for'];
