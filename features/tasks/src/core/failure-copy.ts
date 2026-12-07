/** Expected task adapter and recovery notices. The host reports the underlying cause separately. */
const taskFailureCopy = {
  csv: 'Choose a valid CSV tracker.',
  watchBaseline: 'The source could not be read now. The next successful check will set the baseline.',
  watchStart: 'The watch could not start. Try again from Watches.',
  runCancel: 'The task turn ended or could no longer be observed.',
} as const;

export function catalogTaskCopy(code: keyof typeof taskFailureCopy) {
  return taskFailureCopy[code];
}
