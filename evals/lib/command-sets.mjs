// Only commands that perform the same local write at the expected risk belong here.
// Integration calendar writes, bulk file organization, and read-only deck.save do not.
export const calendarCreate = ['calendar.create'];
export const calendarUpdate = ['calendar.update'];
export const calendarDelete = ['calendar.delete'];
export const docCreate = ['doc.create'];
export const docExport = ['doc.export', 'office.export'];
export const deckReorder = ['deck.move_slide', 'deck.move_to'];
export const deckExport = ['deck.export'];
export const sheetWrite = ['sheet.set_range'];
export const taskCreate = ['task.create'];
export const taskUpdate = ['task.update'];
export const filesMove = ['files.move'];
export const filesRename = ['files.rename'];
export const stickyCreate = ['stickies.create'];
export const stickyPin = ['stickies.pin'];
export const stickyToTodo = ['stickies.to_todo'];
export const memoryPropose = ['memory.propose'];
