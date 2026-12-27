import { test } from 'node:test';
import { assertAdminKit } from '@jini-ai/admin/react/kit';
import { presentationKit } from './admin-presentation.tsx';

// The provider refuses a kit with a missing binding when it mounts, so name it here first.
test('the desktop admin kit supplies every binding the provider checks', () => assertAdminKit(presentationKit));
