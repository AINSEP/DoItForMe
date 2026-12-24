import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as React from 'react';
import type { ComponentProps, ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { EffectApproval } from '../react/views/EffectApproval.js';

test('the approval expiry is written in the language chosen in the app', () => {
  Object.assign(globalThis, { React });
  const expires = Date.UTC(2026, 2, 5, 12);
  const receipt = { id: 'r', status: 'pending', expires, payload: {}, digest: 'd', command: 'c', actor: 'a', origin: 'o' };
  const PageDialog = ({ children }: { children: ReactNode }) => <div>{children}</div>;
  const html = renderToStaticMarkup(<EffectApproval t={(key: string) => key} locale="ja-JP" PageDialog={PageDialog as never}
    initial={receipt as unknown as ComponentProps<typeof EffectApproval>['initial']} decideEffect={async () => { throw new Error(); }} finish={() => {}} />);
  assert(html.includes(new Date(expires).toLocaleTimeString('ja-JP')), html);
});
