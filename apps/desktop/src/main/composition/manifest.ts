import * as admin from './slices/admin.ts';
import * as calendar from './slices/calendar.ts';
import * as chat from './slices/chat.ts';
import { bindChat } from './slices/chat.ts';
import * as documents from './slices/documents.ts';
import { bindDocuments } from './slices/documents.ts';
import * as extensions from './slices/extensions.ts';
import { bindExtensions } from './slices/extensions.ts';
import * as learning from './slices/learning.ts';
import { bindLearning } from './slices/learning.ts';
import * as libraryMedia from './slices/library-media.ts';
import { bindLibraryMedia } from './slices/library-media.ts';
import * as meeting from './slices/meeting.ts';
import * as messagingNotify from './slices/messaging-notify.ts';
import * as notesOffice from './slices/notes-office.ts';
import { bindNotesOffice } from './slices/notes-office.ts';
import * as schedules from './slices/schedules.ts';
import * as secretsVault from './slices/secrets-vault.ts';
import { bindSecretsVault } from './slices/secrets-vault.ts';
import * as tasks from './slices/tasks.ts';
import * as viewsDesign from './slices/views-design.ts';

import { bindMessagingNotify } from './slices/messaging-notify.ts';

import { bindTasks } from './slices/tasks.ts';
import { bindViewsDesign } from './slices/views-design.ts';

import { bindAdmin } from './slices/admin.ts';

/** Binder completeness lives here. Start order and cross-slice handoffs live in composition. */
export const slices = {
  admin,
  calendar,
  chat,
  bindChat,
  documents,
  extensions,
  learning,
  bindLearning,
  libraryMedia,
  bindLibraryMedia,
  meeting,
  messagingNotify,
  notesOffice,
  bindNotesOffice,
  schedules,
  secretsVault,
  tasks,
  viewsDesign,
  bindSecretsVault,
  bindMessagingNotify,
  bindExtensions,
  bindTasks,
  bindDocuments,
  bindAdmin,
  bindViewsDesign,
} as const;
