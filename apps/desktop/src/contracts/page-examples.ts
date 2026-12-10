/**
 * Labeled examples that teach what each page holds. They are static, translated UI content:
 * never saved, never returned from the AI's read or search commands as user data.
 * Only examples.list returns them, labeled as examples. Main and the renderer share this file.
 * Strings are English catalog keys; Spanish lives in renderer/examples/examples-i18n.ts.
 */
export type PageExample = {
  /** What the example item says, as the user would see a real one. */
  title: string;
  /** One short line of context: where it came from, when it runs, what it's for. */
  note: string;
  /** The chat draft "Use this" opens, so the assistant creates the real item only after the user sends it. */
  prompt: string;
};

export type PageExamples = { caption: string; items: readonly PageExample[] };

const pages = {
  memory: {
    caption: 'What the AI remembers about you: facts, preferences and how-to instructions it uses in every chat.',
    items: [
      { title: 'Prefers US date format (MM/DD/YYYY)', note: 'Learned from a chat', prompt: 'Remember that I prefer US date format (MM/DD/YYYY).' },
      { title: 'Works as a product designer at a small studio', note: 'Added by you', prompt: 'Remember that I work as a product designer at a small studio.' },
      { title: 'Wants short replies, with the details in a file', note: 'Learned from a chat', prompt: 'Remember that I want short replies, with the details in a file.' },
    ],
  },
  'action-items': {
    caption: 'To-dos the AI spotted in your documents. Approve to add them.',
    items: [
      { title: 'Reply to Sam about the consultant agreement by Friday', note: 'Found in an email', prompt: 'Add an action item: reply to Sam about the consultant agreement by Friday.' },
      { title: 'Pay the March electricity bill ($84.20)', note: 'Found in a PDF', prompt: 'Add an action item: pay the March electricity bill ($84.20).' },
      { title: 'Send Priya the budget draft by Monday', note: 'Found in your meeting notes', prompt: 'Scan my meeting notes for to-dos.' },
    ],
  },
  'work-inbox': {
    caption: 'Tasks the AI paused on: it needs your answer or OK.',
    items: [
      { title: 'Renew the gdata.io domain before Jan 4', note: 'Needs your OK to pay', prompt: 'Add a task to my inbox: renew the gdata.io domain before Jan 4.' },
      { title: 'Draft a reply to my landlord, and ask me before sending', note: 'Paused: waiting for your OK', prompt: 'Draft a reply to my landlord and ask me before sending.' },
    ],
  },
  tasks: {
    caption: 'Every task, from the inbox, your to-dos and your schedules.',
    items: [
      { title: 'Renew the gdata.io domain before Jan 4', note: 'Inbox', prompt: 'Add a task: renew the gdata.io domain before Jan 4.' },
      { title: 'Buy printer paper', note: 'To-do', prompt: 'Add a to-do: buy printer paper.' },
    ],
  },
  'tasks-to-do': {
    caption: 'Your own to-do list. Check things off as you go.',
    items: [
      { title: 'Buy printer paper', note: 'No due date', prompt: 'Add a to-do: buy printer paper.' },
      { title: 'Call the landlord about the heater', note: 'Due tomorrow', prompt: 'Add a to-do: call the landlord about the heater, due tomorrow.' },
    ],
  },
  stickies: {
    caption: 'Quick notes on a board, like paper stickies.',
    items: [
      { title: 'Ideas for the team offsite', note: 'Yellow sticky', prompt: 'Add a sticky: ideas for the team offsite.' },
      { title: 'Gift list for December', note: 'Green sticky', prompt: 'Add a sticky: gift list for December.' },
    ],
  },
  schedules: {
    caption: 'Jobs the assistant runs for you on a timetable.',
    items: [
      { title: 'Top 3 stories on yahoo.com, at noon tomorrow', note: 'Runs once', prompt: 'Give me the top 3 stories on yahoo.com at noon tomorrow.' },
      { title: 'Every Monday 9am: summarize unread email', note: 'Weekly', prompt: 'Create a schedule: every Monday at 9am, summarize my unread email.' },
      { title: '1st of each month: download bank statements', note: 'Monthly', prompt: 'Create a schedule: on the 1st of each month, download my bank statements.' },
    ],
  },
  calendar: {
    caption: 'Events from your calendars, plus the jobs on your schedules.',
    items: [
      { title: 'Team standup, Tuesday 10:00', note: 'Calendar event', prompt: 'Add a calendar event: team standup on Tuesday at 10:00.' },
    ],
  },
  folders: {
    caption: 'Folders group your files, like folders on your computer.',
    items: [
      { title: 'Taxes 2026', note: 'Folder with 12 files', prompt: 'Create a folder called Taxes 2026.' },
      { title: 'Receipts', note: 'Folder with 40 files', prompt: 'Create a folder called Receipts.' },
    ],
  },
  library: {
    caption: 'Every file you imported, in one searchable list.',
    items: [
      { title: 'Lease agreement.pdf', note: 'PDF, 6 pages', prompt: 'Help me import a file into the library.' },
      { title: 'Passport scan.jpg', note: 'Image', prompt: 'Help me import a file into the library.' },
    ],
  },
  'library-media': {
    caption: 'Your photos, audio and video files.',
    items: [
      { title: 'Kitchen before renovation.jpg', note: 'Photo', prompt: 'Help me import a photo into Media.' },
      { title: 'Voice memo, Dec 9.m4a', note: 'Audio, 2 minutes', prompt: 'Help me import a voice memo into Media.' },
    ],
  },
  pdfs: {
    caption: 'PDFs to read, fill in and sign.',
    items: [
      { title: 'W-9 form', note: '2 fields left to fill', prompt: 'Help me fill in a PDF form.' },
    ],
  },
  'office-docs': {
    caption: 'Documents you write here, with the assistant’s help.',
    items: [
      { title: 'Meeting notes, Dec 9', note: 'Document', prompt: 'Create a document called Meeting notes, Dec 9.' },
    ],
  },
  'office-sheets': {
    caption: 'Spreadsheets for lists, budgets and numbers.',
    items: [
      { title: 'Monthly budget', note: 'Spreadsheet', prompt: 'Create a spreadsheet called Monthly budget with columns for item, amount and month.' },
    ],
  },
  slides: {
    caption: 'Slide decks for presenting.',
    items: [
      { title: 'Quarterly update', note: '8 slides', prompt: 'Create a slide deck called Quarterly update.' },
    ],
  },
  design: {
    caption: 'Boards for visual designs and layouts.',
    items: [
      { title: 'Landing page ideas', note: 'Board', prompt: 'Create a design board called Landing page ideas.' },
    ],
  },
  views: {
    caption: 'Saved views of your data: tables, lists and charts.',
    items: [
      { title: 'Unpaid invoices', note: 'Table view', prompt: 'Create a view that shows my unpaid invoices as a table.' },
    ],
  },
  activity: {
    caption: 'A log of everything the assistant did for you.',
    items: [
      { title: 'Moved “Lease agreement.pdf” to Receipts', note: 'Files', prompt: 'What did you do for me today?' },
      { title: 'Created the to-do “Buy printer paper”', note: 'Tasks', prompt: 'What did you do for me today?' },
    ],
  },
  trash: {
    caption: 'Deleted items. Restore them, or empty the trash.',
    items: [
      { title: 'Old draft.docx', note: 'Deleted 2 days ago', prompt: 'What is in my trash?' },
    ],
  },
} as const satisfies Record<string, PageExamples>;

export type ExamplePage = keyof typeof pages;

/** Other route IDs that open the same page. */
const aliases: Readonly<Record<string, ExamplePage>> = { inbox: 'work-inbox', 'to-do': 'tasks-to-do', todos: 'tasks-to-do', media: 'library-media' };

export const examplePages = Object.keys(pages) as ExamplePage[];

export function examplePageId(page: string | undefined): ExamplePage | undefined {
  if (!page) return undefined;
  if (page in pages) return page as ExamplePage;
  return aliases[page];
}

export function pageExamples(page: string | undefined): PageExamples | undefined {
  const id = examplePageId(page);
  return id ? pages[id] : undefined;
}
