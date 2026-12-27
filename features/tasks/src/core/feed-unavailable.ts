import { catalogTaskCopy } from './failure-copy.ts';

export class FeedUnavailable extends Error {
  constructor(cause: unknown) { super(catalogTaskCopy('feedUnavailable'), { cause }); }
}
