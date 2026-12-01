import { Suspense } from 'react';
import { createAdmin } from '@jini-ai/admin/core/module';
import { playground } from '@jini-ai/admin/playground/react';
import { createMemoryPlaygroundTargets } from '@jini-ai/admin/playground/adapters/memory';
import './playground.css';

const module = playground({});
const admin = createAdmin({ modules: [module], ports: { playgroundTargets: createMemoryPlaygroundTargets({}) } },
  { permissions: ['playground.read'] });
const description = admin.describe().pages.find(({ path }) => path === module.pages.playground.path);
const { Page, tabs } = module.react.pages.playground;

export function Playground() {
  if (!description) throw new Error('The Jini Playground page is missing.');
  return (
    <module.react.Provider admin={admin}>
      <Suspense fallback={<p role="status">Loading Playground…</p>}>
        <Page description={description} tabs={tabs} />
      </Suspense>
    </module.react.Provider>
  );
}
