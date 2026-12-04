import assert from 'node:assert/strict';
import { buffer } from 'node:stream/consumers';
import { PDFDocument } from 'pdf-lib';

const title = (label) => `Journey ${label}`;
const input = (scope, name) => scope.getByRole('textbox', { name, exact: true });
const button = (scope, name) => scope.getByRole('button', { name, exact: typeof name === 'string' });
const tab = (scope, name) => scope.getByRole('tab', { name, exact: true });
const text = (scope, name) => scope.getByText(name, { exact: true });
const date = (offset) => {
  const day = new Date();
  day.setDate(day.getDate() + offset);
  return [day.getFullYear(), day.getMonth() + 1, day.getDate()].map((part) => String(part).padStart(2, '0')).join('-');
};
const show = (locator) => locator.filter({ visible: true }).first().waitFor({ state: 'visible' });
const hide = (locator) => locator.first().waitFor({ state: 'hidden' });
const dialog = (page) => page.locator('[role="dialog"]:visible,dialog[open]').last();
const main = (page) => page.locator('main');
const quote = (s) => "'" + s.replaceAll("'", "''") + "'";
const settings = (page, name) => tab(main(page), name).click();

async function closeBoth(page, open, scope = () => dialog(page), close = 'Close') {
  await open();
  const region = scope();
  await show(region);
  await button(region, close).click();
  await hide(region);
  await open();
  await show(region);
  await page.keyboard.press('Escape');
  await hide(region);
}

async function createNamed(page, { open, field, name, submit }) {
  await button(main(page), open).click();
  await input(dialog(page), field).fill(name);
  await button(dialog(page), submit).click();
  await hide(dialog(page));
}

function taskRow(read, name) {
  return read('SELECT status, type_id, fields FROM tasks WHERE title=?', [name])[0];
}

async function createTodo(page, name) {
  await button(main(page), 'New task').click();
  const form = dialog(page);
  await input(form, 'Title').fill(name);
  await form.getByRole('combobox', { name: 'Priority' }).selectOption({ label: 'High priority' });
  await input(form, 'Due date').fill(date(2));
  await text(form, 'More options').click();
  await form.getByRole('combobox', { name: 'Status' }).selectOption({ label: 'In progress' });
  await input(form, 'Source URL').fill('https://example.invalid/receipt');
  await input(form, 'Owner').fill('Journey operator');
  await input(form, 'Source').fill('Shift notes');
  await input(form, 'Source location').fill('Line 2');
  await input(form, 'Source quote').fill('Prepare the desk.');
  await button(form, 'Create task').click();
  await hide(form);
}

const newDoc = (page, name) => createNamed(page, { open: 'New document', field: 'Name', name, submit: 'Create' });
const visitFolder = (page, name) => button(page.getByRole('navigation', { name: 'Folder tree' }), name).first().click();
const folderPanel = (page, name) => page.getByRole('complementary', { name, exact: true });

export const journeys = {
  dashboard: async ({ page, calendar, step, go }) => {
    await step('Read the live dashboard and follow its Calendar event link', async () => {
      const event = calendar().events.find(({ summary }) => summary === 'Moonpool desk opening');
      assert.ok(event?.id);
      await show(page.getByRole('heading', { name: /To-dos due today/ }));
      const item = main(page).getByRole('link', { name: 'Moonpool desk opening', exact: true });
      await show(item);
      assert.match(await item.getAttribute('href'), /^#\/calendar/);
      await item.click();
      await page.waitForURL(/#\/calendar/);
      await show(main(page).getByText('Moonpool desk opening', { exact: true }));
      await go('dashboard');
      await show(item);
    });
    await step('Open a seeded schedule fault from the Dashboard', async () => {
      await go('dashboard');
      await show(page.getByRole('heading', { name: /Schedule errors in the last 24 hours/ }));
      const item = main(page).getByRole('link', { name: /East Ramp weekly audit/ });
      await item.click();
      await page.waitForURL(/#\/schedules/);
      await show(main(page).getByText(/training desk did not return the lighting checklist/i));
    });
  },
  chat: async ({ page, step }) => {
    await step('Rename a chat and verify it in the conversation list', async () => {
      await button(main(page), 'Rename chat').click();
      const edit = main(page).locator('input:visible').first();
      await edit.fill(title('chat'));
      await edit.press('Enter');
      await show(text(main(page), title('chat')));
    });
    await step('Open the context menu and close it with Escape', async () => {
      await button(main(page), 'Add context').click();
      await show(page.getByRole('menu'));
      await page.keyboard.press('Escape');
      await hide(page.getByRole('menu'));
    });
  },
  'work-inbox': async ({ page, step }) => {
    await step('Filter the task queue to waiting To-dos', async () => {
      await main(page).getByRole('combobox', { name: 'Type' }).selectOption({ label: 'To-dos' });
      await main(page).getByRole('combobox', { name: 'Status' }).selectOption({ label: 'Waiting on you' });
      await show(button(main(page), 'Reconcile damaged crates for Moonpool pilot'));
      assert.equal(await main(page).getByRole('row').filter({ hasText: 'Ready for you to submit' }).count(), 0);
    });
    await step('Open a completed phone run and read the scan attachment', async () => {
      await main(page).getByRole('link', { name: 'Phone runs', exact: true }).click();
      await main(page).getByRole('link', { name: 'Lantern crate count from the desk' }).click();
      await show(text(main(page), 'Moonpool Receiving Scan.pdf'));
      assert.match(page.url(), /phoneRun=/);
    });
  },
  'action-items': async ({ page, read, step }) => {
    await step('Read source evidence and approve exactly one proposed To-do', async () => {
      const panel = page.getByRole('complementary', { name: 'Selected proposal' });
      await button(main(page), /Confirm the east gate handoff/).click();
      await button(panel, 'Details').click();
      await show(page.getByRole('heading', { name: 'Confirm the east gate handoff' }));
      await button(panel, 'Evidence').click();
      await show(panel.getByRole('link', { name: 'Moonpool Shift Handoff Minutes.txt' }));
      await button(panel, 'Approve and create To-do').click();
      const review = dialog(page);
      if (await review.count()) await button(review, /^(Approve|Create To-do|Confirm)$/).click();
      assert.equal(read("SELECT state FROM action_items WHERE title='Confirm the east gate handoff'")[0]?.state, 'approved');
      assert.equal(taskRow(read, 'Confirm the east gate handoff')?.type_id, 'to-do');
    });
    await step('Dismiss a different proposal and check that its task was not created', async () => {
      await button(main(page), /Recount the Dry Store inventory/).click();
      await button(page.getByRole('complementary', { name: 'Selected proposal' }), 'Dismiss proposal').click();
      if (await dialog(page).count()) await button(dialog(page), /^(Dismiss|Confirm|Move to Trash)$/).click();
      await hide(button(main(page), /Recount the Dry Store inventory/));
      assert.equal(taskRow(read, 'Recount the Dry Store inventory'), undefined);
    });
  },
  calendar: async ({ page, calendar, step }) => {
    const open = () => button(main(page), 'New event').click();
    await step('Close New event from the X and Escape', () => closeBoth(page, open));
    await step('Create an all-day event and check the provider record', async () => {
      await open();
      const form = dialog(page);
      await input(form, 'Title').fill(title('calendar hold'));
      await input(form, 'Start').fill(date(2));
      await input(form, 'End date (exclusive)').fill(date(3));
      await form.getByRole('combobox', { name: 'Notify guests' }).selectOption({ label: 'No notifications' });
      await button(form, 'Review changes').click();
      await hide(dialog(page));
      await show(text(main(page), 'Calendar saved.'));
      const record = calendar().events.find((event) => event.summary === title('calendar hold'));
      assert.equal(record?.start.date, date(2));
      assert.equal(record?.end.date, date(3));
    });
    await step('Switch views and return to the current date', async () => {
      for (const [view, className] of [['Week', 'timeGridWeek'], ['Day', 'timeGridDay'], ['List', 'listWeek'], ['Month', 'dayGridMonth']]) {
        await button(main(page), view).click();
        await show(main(page).locator(`.fc-${className}-view`));
      }
      await button(main(page), 'Next period').click();
      await button(main(page), 'Previous period').click();
      await show(main(page).locator('.fc-day-today'));
    });
  },
  schedules: async ({ page, read, step }) => {
    const open = () => button(main(page), 'New schedule').click();
    await step('Close the schedule form by X and Escape', () => closeBoth(page, open));
    await step('Schedule a local reminder and verify stored timing', async () => {
      await open();
      const form = dialog(page);
      await input(form, 'Name').fill(title('schedule'));
      const pick = (name) => form.getByRole('combobox', { name, exact: true });
      await pick('Job').selectOption({ label: 'Reminder' });
      await pick('Repeat').selectOption({ label: 'Daily' });
      await input(form, 'Local time').fill('18:35');
      const message = form.getByRole('textbox', { name: /reminder|message/i }).first();
      await message.fill('Check the training desk.');
      await button(form, 'Create schedule').click();
      await hide(form);
      await show(text(main(page), title('schedule')));
      const [row] = read("SELECT input FROM scheduler_schedules WHERE json_extract(input,'$.name')=?", [title('schedule')]);
      const saved = JSON.parse(row.input);
      assert.equal(saved.timing.time, '18:35');
      assert.equal(saved.job.input.text, 'Check the training desk.');
    });
    await step('Open history for a seeded paused schedule', async () => {
      const row = main(page).locator('.difm-schedule-row').filter({ hasText: 'Dry Store closeout' });
      await button(row, 'Show schedule history').click();
      await show(main(page).getByText(/No runs recorded|Dry Store closeout/));
    });
  },
  memory: async ({ page, read, step }) => {
    await step('Save a preference and pin it', async () => {
      await button(main(page), 'Add memory').click();
      await main(page).getByRole('combobox', { name: 'Kind' }).selectOption({ label: 'Preference' });
      await main(page).getByRole('combobox', { name: 'Scope' }).selectOption({ label: 'All runs' });
      await input(main(page), 'Memory text').fill(title('memory preference'));
      await button(main(page), 'Save memory').click();
      const card = main(page).getByRole('listitem').filter({ hasText: title('memory preference') });
      await button(card, 'Pin').click();
      assert.deepEqual(read('SELECT kind,state,pinned FROM memory_entries WHERE text=?', [title('memory preference')]),
        [{ kind: 'preference', state: 'accepted', pinned: 1 }]);
    });
    await step('Inspect candidates without converting them to accepted memories', async () => {
      await button(main(page), 'Candidates').click();
      await show(main(page).getByText(/welcome desk closes at 18:00/));
      assert.equal(read("SELECT count(*) AS n FROM memory_entries WHERE state='candidate'")[0].n, 2);
    });
  },
  pdfs: async ({ page, read, step, go }) => {
    await step('Complete all PDF form fields and verify the exported form values', async () => {
      await text(main(page), 'Moonpool Volunteer Access Form.pdf').click();
      const form = page.getByRole('complementary', { name: 'Form fields' });
      if (!(await form.count())) await button(main(page), 'Sign').click();
      for (const [label, value] of Object.entries({ VolunteerName: 'Journey Volunteer', Email: 'volunteer@example.invalid',
        PreferredShift: 'Morning', ReviewerName: 'Journey Reviewer' })) {
        const field = input(form, label);
        await field.fill(value);
        await field.press('Tab');
        assert.equal(await field.inputValue(), value);
      }
      await form.getByRole('checkbox', { name: 'StepFree' }).check();
      assert.equal(await form.getByRole('checkbox', { name: 'StepFree' }).isChecked(), true);
      await button(main(page), 'Next page').click();
      await show(text(main(page), '2 / 3'));
      const action = button(main(page), 'Save edited copy');
      const [download] = await Promise.all([page.waitForEvent('download'), action.click()]);
      const pdf = await PDFDocument.load(await buffer(await download.createReadStream()));
      const saved = pdf.getForm();
      assert.equal(saved.getTextField('VolunteerName').getText(), 'Journey Volunteer');
      assert.equal(saved.getTextField('Email').getText(), 'volunteer@example.invalid');
      assert.equal(saved.getTextField('PreferredShift').getText(), 'Morning');
      assert.equal(saved.getTextField('ReviewerName').getText(), 'Journey Reviewer');
      assert.equal(saved.getCheckBox('StepFree').isChecked(), true);
    });
    await step('Open the lease from Folders and place a signing field', async () => {
      await go('folders');
      await visitFolder(page, 'Leases');
      await button(main(page), 'Moonpool Studio Lease.pdf').dblclick();
      await show(button(main(page), 'Sign'));
      if (!(await page.getByRole('tab', { name: 'Fields' }).count())) await button(main(page), 'Sign').click();
      await button(main(page), 'Next page').click();
      await button(main(page), 'Next page').click();
      await main(page).getByRole('checkbox', { name: 'Required for new fields' }).uncheck();
      await button(main(page), 'Initial').click();
      const placement = button(main(page), 'Place on this page');
      await placement.click({ position: { x: 200, y: 220 } });
      await hide(placement);
      const [row] = read("SELECT d.revision FROM pdf_signing_drafts d JOIN library_items l ON l.id=d.source_id WHERE l.name='Moonpool Studio Lease.pdf'");
      assert.ok(row?.revision > 1);
    });
    await step('Sign the fictional lease and verify the certified Library copy', async () => {
      await button(main(page), 'Start signing').click();
      const adopt = () => button(main(page), 'Adopt signature').click();
      await closeBoth(page, adopt);
      await adopt();
      const form = dialog(page);
      await input(form, 'Full name').fill('Zibbi Quillfin');
      await input(form, 'Initials').fill('ZQ');
      await form.getByRole('checkbox', { name: 'Save signature for reuse' }).uncheck();
      await button(form, 'Adopt').click();
      await hide(form);
      const fields = main(page).getByRole('group', { name: 'Signing fields on page 3' });
      await button(fields, /^Sign here for/).click();
      await button(dialog(page), 'Apply signature').click();
      await button(fields, /^Date signed for/).click();
      await button(dialog(page), 'Apply value').click();
      const finish = button(main(page), 'Finish signing').filter({ visible: true }).first();
      await finish.scrollIntoViewIfNeeded();
      await finish.click();
      await button(dialog(page), 'Save signed copy').click();
      await show(button(main(page), 'Open the signed copy'));
      const [audit] = read("SELECT a.signed_id FROM pdf_signing_audit a JOIN library_items p ON p.id=a.source_id JOIN library_items s ON s.id=a.signed_id WHERE p.name='Moonpool Studio Lease.pdf'");
      assert.ok(audit?.signed_id);
    });
  },
  'office-docs': async ({ page, read, step }) => {
    await step('Close the new document dialog by X and Escape', () => closeBoth(page, () => button(main(page), 'New document').click()));
    await step('Write a document, save it and read the saved body', async () => {
      await newDoc(page, title('desk document'));
      const editor = main(page).locator('[contenteditable=true]').first();
      await editor.fill('Leave a large-print map at the desk.');
      await editor.press('Tab');
      await button(main(page), 'Save document').click();
      await show(text(main(page), 'Changes saved.'));
      await show(text(main(page), 'Leave a large-print map at the desk.'));
      const [item] = read('SELECT e.content FROM office_items o JOIN embedded_editors e ON e.key=o.resource WHERE o.title=?', [title('desk document')]);
      assert.match(item?.content ?? '', /Leave a large-print map at the desk/);
    });
  },
  'office-sheets': async ({ page, read, step }) => {
    await step('Close the workbook dialog by X and Escape', () => closeBoth(page, () => button(main(page), 'New workbook').click()));
    await step('Create a workbook and verify its persisted resource', async () => {
      await createNamed(page, { open: 'New workbook', field: 'Name', name: title('stock sheet'), submit: 'Create' });
      await show(page.getByRole('heading', { name: title('stock sheet') }));
      const [item] = read('SELECT kind,resource FROM office_items WHERE title=? AND trashed=0', [title('stock sheet')]);
      assert.equal(item?.kind, 'Spreadsheet');
      assert.ok(item.resource);
    });
  },
  slides: async ({ page, read, step }) => {
    await step('Close the deck dialog by X and Escape', () => closeBoth(page, () => button(main(page), 'New deck').click()));
    await step('Create a deck and verify its editable slide', async () => {
      await createNamed(page, { open: 'New deck', field: 'Deck title', name: title('briefing deck'), submit: 'Create deck' });
      const [item] = read("SELECT draft FROM office_slide_decks WHERE json_extract(draft,'$.title')=?", [title('briefing deck')]);
      assert.ok(JSON.parse(item.draft).slides.length > 0);
    });
    await step('Edit a slide title and notes, then export the updated deck', async () => {
      const surface = main(page);
      await surface.getByRole('combobox', { name: 'Theme', exact: true }).selectOption({ label: 'Fern' });
      await input(surface, 'Slide title').fill('Handoff briefing');
      await input(surface, 'Speaker notes').fill('Read the desk checklist aloud.');
      await button(surface, 'Save slide').click();
      await show(text(surface, 'Saved'));
      const [download] = await Promise.all([page.waitForEvent('download'), button(surface, 'Export PDF').click()]);
      const pdf = await PDFDocument.load(await buffer(await download.createReadStream()));
      const [item] = read("SELECT draft FROM office_slide_decks WHERE json_extract(draft,'$.title')=?", [title('briefing deck')]);
      const saved = JSON.parse(item.draft);
      assert.equal(saved.theme, 'fern');
      assert.equal(saved.slides[0].content.title, 'Handoff briefing');
      assert.equal(saved.slides[0].content.notes, 'Read the desk checklist aloud.');
      assert.equal(pdf.getPageCount(), saved.slides.length);
    });
  },
  tasks: async ({ page, step }) => {
    await step('Filter All Tasks and change the visible layout', async () => {
      const section = main(page);
      await section.getByRole('combobox', { name: 'Type' }).selectOption({ label: 'Meeting Decisions' });
      await show(button(section, 'Record the access plan for Moonpool pilot'));
      await button(section, 'Board').click();
      await show(button(section, 'Record the access plan for Moonpool pilot'));
      await button(section, 'List').click();
      await show(section.getByRole('columnheader', { name: 'Task' }));
    });
  },
  'tasks-to-do': async ({ page, read, step }) => {
    await step('Close the task dialog by X and Escape', () => closeBoth(page, () => button(main(page), 'New task').click()));
    await step('Create a fully specified To-do and verify its fields', async () => {
      await createTodo(page, title('prepare handoff'));
      await show(page.getByRole('heading', { name: title('prepare handoff') }));
      const row = taskRow(read, title('prepare handoff'));
      assert.equal(row?.status, 'in-progress');
      assert.equal(row.type_id, 'to-do');
      const fields = JSON.parse(row.fields);
      assert.equal(fields.priority, 'high');
      assert.equal(fields['due-date'], date(2));
      assert.equal(fields.owner, 'Journey operator');
      assert.equal(fields['source-quote'], 'Prepare the desk.');
    });
  },
  'tasks-job-application': async ({ page, step }) => {
    await step('Open the empty Job Applications board and new-task form', async () => {
      await show(page.getByRole('heading', { name: 'Job Applications' }));
      await closeBoth(page, () => button(main(page), 'New task').click());
    });
  },
  'tasks-meeting-decision': async ({ page, step }) => {
    await step('Open a saved meeting decision and inspect the source citation', async () => {
      await button(main(page), 'Record the access plan for Moonpool pilot').click();
      await show(main(page).getByText(/they agreed|shift leads agreed/i).first());
    });
  },
  folders: async ({ page, read, step }) => {
    await step('Close the folder drawer by X and Escape', () => closeBoth(page, () => button(main(page), 'New folder').click(),
      () => folderPanel(page, 'New folder'), 'Close panel'));
    await step('Create a destination and drag a file from Incoming Handoff', async () => {
      await visitFolder(page, 'Pilot Workspace');
      await button(main(page), 'New folder').click();
      await input(folderPanel(page, 'New folder'), 'Folder name').fill(title('dispatch'));
      await button(folderPanel(page, 'New folder'), 'Create folder').click();
      await visitFolder(page, 'Incoming Handoff');
      const row = button(main(page), 'Dry Store handoff.txt');
      const destination = button(page.getByRole('navigation', { name: 'Folder tree' }), title('dispatch')).first();
      await row.dragTo(destination);
      await visitFolder(page, title('dispatch'));
      await show(row);
      assert.equal(read(`SELECT f.name FROM file_folders f JOIN file_placements p ON p.folder_id=f.id
        JOIN library_items l ON p.item_key='library:'||l.id WHERE l.name='Dry Store handoff.txt' AND f.name=${quote(title('dispatch'))}`).length, 1);
    });
    await step('Label the moved file and verify the label survives navigation', async () => {
      await button(main(page), 'Actions for Dry Store handoff.txt').click();
      const details = folderPanel(page, 'Dry Store handoff.txt');
      await input(details, 'Label').fill('journey-ready');
      await button(details, 'Add label').click();
      await show(button(details, 'Remove label journey-ready'));
      await button(details, 'Close panel').click();
      await visitFolder(page, 'Incoming Handoff');
      await visitFolder(page, title('dispatch'));
      await show(main(page).getByRole('listitem').filter({ hasText: 'journey-ready' }));
    });
  },
  'library-media': async ({ page, step }) => {
    await step('Filter to images, view the map, and close its details by both methods', async () => {
      await tab(main(page), 'Images').click();
      await button(main(page), /East Ramp access map.png/).first().click();
      await show(main(page).getByRole('img'));
      await closeBoth(page, () => button(main(page), 'Show file details').click(),
        () => page.getByRole('complementary', { name: 'File details' }), 'Close details panel');
    });
  },
  library: async ({ page, read, step }) => {
    await step('Find a text file and add a label through the viewer', async () => {
      await main(page).getByRole('searchbox', { name: 'Search library' }).fill('Moonpool pickup checklist');
      await button(main(page), /Moonpool pickup checklist.txt/).first().click();
      await show(main(page).getByText(/move into the packet after the East Ramp check/i));
      await button(main(page), 'Show file details').click();
      const details = page.getByRole('complementary', { name: 'File details' });
      await tab(details, 'Labels').click();
      await input(details, 'Label').fill('journey-library');
      await button(details, 'Add label').click();
      await show(button(details, 'Remove label journey-library'));
      const [row] = read("SELECT tags FROM library_items WHERE name='Moonpool pickup checklist.txt'");
      assert.ok(JSON.parse(row.tags).includes('journey-library'));
      await tab(details, 'Actions').click();
      await input(details, 'Name').fill('Journey pickup checklist.txt');
      await button(details, 'Rename').click();
      await show(page.getByRole('heading', { name: 'Journey pickup checklist.txt' }));
      assert.equal(read("SELECT id FROM library_items WHERE name='Journey pickup checklist.txt'").length, 1);
    });
  },
  design: async ({ page, read, step }) => {
    await step('Close the new board dialog by X and Escape', () => closeBoth(page, () => button(main(page), 'New board').click()));
    await step('Create a board and verify it in the design store', async () => {
      await createNamed(page, { open: 'New board', field: 'Board title', name: title('design board'), submit: 'Create board' });
      await show(main(page).getByText(title('design board')).first());
      assert.ok(read('SELECT id FROM design_boards WHERE title=?', [title('design board')])[0]?.id);
    });
  },
  views: async ({ page, read, step }) => {
    await step('Close the view dialog by X and Escape', () => closeBoth(page, () => button(main(page), 'New view').click()));
    await step('Create a view from JSON and verify its rendered content', async () => {
      await button(main(page), 'New view').click();
      const draft = { spec: { title: title('live view'), root: 'root', nodes: [{ id: 'root', component: 'Markdown', props: { text: 'Journey view content' } }] }, bindings: [], params: {} };
      await input(dialog(page), 'View JSON').fill(JSON.stringify(draft));
      await button(dialog(page), 'Create view').click();
      await hide(dialog(page));
      assert.equal(read("SELECT id FROM editable_views WHERE json_extract(draft,'$.spec.title')=?", [title('live view')]).length, 1);
    });
  },
  custom: async ({ page, read, step }) => {
    await step('Close the new custom page dialog by X and Escape', () => closeBoth(page, () => button(main(page), 'New page').click()));
    await step('Pin the seeded readiness view and check the new sidebar entry', async () => {
      const row = main(page).getByRole('listitem').filter({ has: page.getByRole('link', { name: 'East Ramp Readiness', exact: true }) });
      await button(row, 'Pin').click();
      await show(page.locator('nav,aside').getByRole('link', { name: 'East Ramp Readiness', exact: true }));
      assert.equal(read("SELECT pinned FROM editable_views WHERE json_extract(draft,'$.spec.title')='East Ramp Readiness'")[0]?.pinned, 1);
    });
  },
  'view-*': async ({ page, step }) => {
    await step('Read the populated live task table on the pinned view', async () => {
      await show(main(page).getByText('Open desk To-dos').first());
      await show(main(page).getByText('Confirm accessible entry for Moonpool pilot').first());
    });
  },
  playground: async ({ page, read, step }) => {
    await step('Preview and save a chart using pasted data', async () => {
      await input(main(page), 'Chart title').fill(title('shift chart'));
      await main(page).locator('textarea[name=paste]').fill('Shift,Count\nMorning,18\nAfternoon,26');
      await button(main(page), 'Preview chart').click();
      await show(main(page).locator('.difm-playground-preview svg text').filter({ hasText: /^0$/ }));
      await button(main(page), /^(Save chart|Save to Playground|Save)$/).click();
      const [item] = read("SELECT spec FROM saved_visualizations WHERE json_extract(spec,'$.chart.title')=?", [title('shift chart')]);
      assert.deepEqual(JSON.parse(item.spec).chart.rows.map(({ value }) => value), [18, 26]);
    });
    await step('Open Saved and find the demo chart', async () => {
      await tab(main(page), 'Saved').click();
      const back = main(page).getByRole('link', { name: 'Back to saved charts' });
      if (await back.isVisible()) await back.click();
      await show(text(main(page), 'Desk Check-ins by Shift'));
    });
  },
  plugins: async ({ page, step }) => {
    await step('Review the installed plugin package and close its drawer by X and Escape', async () => {
      const open = () => button(main(page), 'Details for Action Items').click();
      await open();
      await show(dialog(page).getByRole('treeitem', { name: 'plugin.json' }));
      await tab(dialog(page), 'Notes').click();
      assert.equal(await tab(dialog(page), 'Notes').getAttribute('aria-selected'), 'true');
      await button(dialog(page), 'Close').click();
      await hide(dialog(page));
      await closeBoth(page, open);
    });
  },
  'agent-plugins': async ({ page, step }) => {
    await step('Read the bundled playbook skill through Agent Plugins', async () => {
      await main(page).getByRole('searchbox', { name: 'Search plugins' }).fill('How Do It For Me works');
      const open = () => button(main(page), 'Details for How Do It For Me works').click();
      await open();
      await show(dialog(page).getByRole('treeitem', { name: 'skills' }));
      await button(dialog(page), 'Close').click();
      await closeBoth(page, open);
    });
  },
  skills: async ({ page, step }) => {
    await step('Browse installed skills and inspect the add-skill destination', async () => {
      await show(text(main(page), 'meeting-action-items'));
      await tab(main(page), 'Import from Hermes').click();
      await show(main(page).getByRole('tabpanel'));
      await tab(main(page), 'Add a skill').click();
      const add = main(page).getByRole('link', { name: 'Add an agent plugin' });
      assert.equal(await add.getAttribute('href'), '#/agent-plugins?tab=add');
    });
  },
  integrations: async ({ page, read, step }) => {
    await step('Save a local test connection and inspect the Always allow inventory', async () => {
      await input(main(page), 'Name').fill(title('MCP connection'));
      await main(page).getByRole('combobox', { name: 'Transport' }).selectOption({ label: 'Streamable HTTP' });
      await main(page).getByPlaceholder('https://example.com/mcp').fill('http://127.0.0.1:1/mcp');
      await button(main(page), 'Add server').click();
      await show(text(main(page), title('MCP connection')));
      const [row] = read("SELECT config FROM mcp_servers WHERE json_extract(config,'$.label')=?", [title('MCP connection')]);
      assert.equal(JSON.parse(row.config).transport, 'http');
      await tab(main(page), 'Always allow').click();
      await show(text(main(page), 'No tools are always allowed'));
      await tab(main(page), 'External MCP').click();
      await show(text(main(page), title('MCP connection')));
    });
  },
  settings: async ({ page, read, step }) => {
    await step('Persist Spanish, confirm translated tabs, then restore English', async () => {
      await settings(page, 'Language');
      await main(page).getByRole('radio', { name: /Español/ }).check();
      await show(page.getByRole('heading', { name: 'Idioma' }));
      assert.equal(read("SELECT value FROM app_settings WHERE key='locale'")[0]?.value, '"es"');
      await main(page).getByRole('radio', { name: /English|Inglés/ }).check();
      await show(page.getByRole('heading', { name: 'Language' }));
      assert.equal(read("SELECT value FROM app_settings WHERE key='locale'")[0]?.value, '"en"');
    });
    await step('Switch appearance and verify the theme preference', async () => {
      await settings(page, 'User Interface');
      const schemes = main(page).getByRole('group', { name: 'Color scheme' });
      await button(schemes, 'Dark').click();
      await page.waitForFunction(() => document.documentElement.dataset.theme === 'dark');
      assert.equal(read("SELECT value FROM app_settings WHERE key='theme'")[0]?.value, '"dark"');
      await button(schemes, 'Light').click();
      await page.waitForFunction(() => document.documentElement.dataset.theme === 'light');
    });
    await step('Visit settings tabs and check controls appear in their own panels', async () => {
      for (const name of ['User Interface', 'Instructions', 'Memory', 'Notifications', 'Voice', 'Messaging', 'Workspace', 'Privacy', 'Info', 'AI agent']) {
        await settings(page, name);
        await show(main(page).getByRole('tabpanel', { name, exact: true }));
      }
    });
  },
  browser: async ({ page, read, step, go }) => {
    const origin = 'https://catalog.example.invalid';
    const isolated = main(page).getByRole('region', { name: 'Isolated browser', exact: true });
    const shared = main(page).getByRole('region', { name: 'Browser tab', exact: true });
    const preferred = main(page).getByRole('combobox', { name: 'Preferred browser provider' });
    const preview = main(page).getByRole('heading', { name: 'Preview an action mode' }).locator('..');
    const choose = (name) => settings(page, name);
    const setting = (key) => read('SELECT value FROM action_mode_settings WHERE key=?', [key])[0]?.value;
    const permissions = () => read("SELECT target FROM action_mode_permissions WHERE mode='isolated-browser'");
    const install = () => button(isolated, 'Install optional runtime').click();
    const previewSite = async (result) => {
      await preview.getByLabel('Website origin').fill(origin);
      await button(preview, 'Preview').click();
      await show(preview.getByRole('status').filter({ hasText: result }));
    };
    await go('settings');
    await choose('How the AI can act');
    await step('Review and dismiss the browser runtime download', async () => {
      await closeBoth(page, install);
      await show(button(isolated, 'Install optional runtime'));
      assert.equal(await button(isolated, 'Remove downloaded runtime').count(), 0);
    });
    await step('Enable isolated browsing and install the runtime', async () => {
      await isolated.getByRole('switch', { name: 'Isolated browser' }).click();
      await show(isolated.getByRole('switch', { name: 'Isolated browser', checked: true }));
      await install();
      await button(dialog(page), 'Download and install').click();
      await button(isolated, 'Remove downloaded runtime').waitFor({ state: 'visible', timeout: 600_000 });
      assert.equal(setting('isolated-browser'), 'true');
    });
    await step('Allow a website and confirm the app can route to it', async () => {
      await preferred.selectOption('isolated-browser');
      await isolated.getByLabel('Website origin').fill(origin + '/products');
      await button(isolated, 'Allow site').click();
      await show(button(isolated, 'Revoke access to ' + origin));
      assert.deepEqual(permissions(), [{ target: origin }]);
      await previewSite(/Isolated browser.*Permission saved/);
    });
    await step('Switch the preferred provider and keep it after reload', async () => {
      await preferred.selectOption('browser-tab');
      await page.waitForFunction(() => document.querySelector('select:has(option[value="isolated-browser"])')?.value === 'browser-tab');
      assert.equal(setting('browser'), 'browser-tab');
      await page.reload();
      await show(preferred);
      assert.equal(await preferred.inputValue(), 'browser-tab');
      const toggle = shared.getByRole('switch', { name: 'Browser tab' });
      await toggle.click();
      await show(shared.getByRole('switch', { name: 'Browser tab', checked: false }));
      assert.equal(setting('browser-tab'), 'false');
      await toggle.click();
      await show(shared.getByRole('switch', { name: 'Browser tab', checked: true }));
      assert.equal(setting('browser-tab'), 'true');
    });
    await step('Revoke a site and remove the downloaded runtime', async () => {
      await preferred.selectOption('isolated-browser');
      await button(isolated, 'Revoke access to ' + origin).click();
      await show(text(isolated, 'No permissions saved.'));
      assert.deepEqual(permissions(), []);
      await previewSite(/Isolated browser.*Permission needed/);
      await button(isolated, 'Remove downloaded runtime').click();
      await show(button(isolated, 'Install optional runtime'));
      await isolated.getByRole('switch', { name: 'Isolated browser' }).click();
      await show(isolated.getByRole('switch', { name: 'Isolated browser', checked: false }));
      assert.equal(setting('isolated-browser'), 'false');
    });
  },
  secrets: async ({ page, read, step }) => {
    const open = () => button(main(page), 'Add secret').click();
    await step('Close the secure entry dialog by X and Escape', () => closeBoth(page, open));
    await step('Save a fictional custom key and verify only its label', async () => {
      await open();
      const label = title('testing key');
      await input(dialog(page), 'Key name').fill(label);
      await dialog(page).getByPlaceholder('Paste your key').fill('synthetic-ui-journey-value');
      await button(dialog(page), 'Save').click();
      await show(dialog(page).getByText(label).first());
      await button(dialog(page), 'Close').click();
      assert.equal(read('SELECT count(*) AS n FROM secrets_vault WHERE label=?', [label])[0].n, 1);
    });
  },
  activity: async ({ page, step }) => {
    await step('Filter attempts and switch to the tool-gap inventory', async () => {
      await show(text(main(page), 'design.board.list'));
      await text(main(page), 'Filters').click();
      await input(main(page), 'Tool').fill('design.board.list');
      await button(main(page), 'Apply filters').click();
      await button(main(page), 'Clear filters').click();
      await tab(main(page), 'Tool gaps').click();
      await show(text(main(page), 'No matching tool gaps.'));
      await tab(main(page), 'Attempts').click();
      await show(text(main(page), 'design.board.list'));
    });
  },
  trash: async ({ page, read, step }) => {
    await step('Restore a seeded Design board and verify it left Trash', async () => {
      const item = main(page).getByRole('row', { name: /Retired Moonpool Kiosk/ });
      await item.getByRole('checkbox').check();
      await button(main(page), 'Restore').click();
      if (await dialog(page).count()) await button(dialog(page), /^(Restore|Confirm)$/).click();
      await hide(item);
      assert.equal(read("SELECT id FROM trash_items WHERE title='Retired Moonpool Kiosk'").length, 0);
      assert.equal(read("SELECT id FROM design_boards WHERE title='Retired Moonpool Kiosk'").length, 1);
    });
  },
};

export async function crossPage({ page, read, step, go }) {
  await step('Carry a new To-do through Calendar, Folders and back', async () => {
    await go('tasks-to-do');
    const name = title('cross-page follow-up');
    await createTodo(page, name);
    await show(page.getByRole('heading', { name }));
    await go('calendar');
    await show(page.getByRole('heading', { name: 'Calendar' }));
    await go('folders');
    await visitFolder(page, 'Incoming Handoff');
    await show(button(main(page), 'Volunteer arrival instructions.txt'));
    await go('tasks-to-do');
    await show(button(main(page), name));
    assert.equal(JSON.parse(taskRow(read, name).fields)['due-date'], date(2));
  });
}
