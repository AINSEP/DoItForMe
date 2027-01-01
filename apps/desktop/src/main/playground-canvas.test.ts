import { deepStrictEqual, equal, throws } from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { recordedInverse, StaleInverseError } from '@difm/commands';
import { createPlaygroundCanvas, createSavedCharts, nextSlot, searchCharts } from '@difm/admin/adapters';
import { chartData, type ChartSpec } from '@difm/contracts';
import { createViewStore } from '@difm/views-design/adapters';
import { migrateAppStorage } from './app-storage-migrations.ts';
import { bindAdminCharts } from './composition/bridges/admin-charts.ts';

const spec = { chart: { style: 'bar' as const, title: 'Dock visits', rows: [{ name: 'Mon', value: 3 }] } };

async function open() {
  const folder = mkdtempSync(path.join(tmpdir(), 'difm-canvas-test-'));
  const file = path.join(folder, 'app.db');
  const db = new DatabaseSync(file);
  await migrateAppStorage({ db, file });
  let changes = 0;
  const ports = { db, newId: randomUUID, changed: () => { changes += 1; } };
  const charts = createSavedCharts({ ...ports, views: { pinExisting: () => {}, createPinned: () => ({ id: 'view' }), show: () => {} } });
  const close = () => { db.close(); rmSync(folder, { recursive: true, force: true }); };
  return { close, charts, canvas: createPlaygroundCanvas({ ...ports, charts }), changes: () => changes };
}

test('free slots fill the row beside the last card, then start a new row below everything', () => {
  deepStrictEqual(nextSlot([], { w: 12, h: 8 }), { x: 0, y: 0 });
  deepStrictEqual(nextSlot([{ x: 0, y: 0, w: 12, h: 8 }], { w: 12, h: 8 }), { x: 12, y: 0 });
  deepStrictEqual(nextSlot([{ x: 0, y: 0, w: 12, h: 8 }, { x: 12, y: 0, w: 12, h: 8 }], { w: 12, h: 8 }), { x: 0, y: 8 });
  deepStrictEqual(nextSlot([{ x: 12, y: 0, w: 6, h: 20 }, { x: 0, y: 0, w: 12, h: 4 }], { w: 12, h: 8 }), { x: 0, y: 20 });
});

test('canvas cards move, leave, come back, and save into searchable named charts', async () => {
  const { close, charts, canvas, changes } = await open();
  try {
    const card = canvas.add({ spec });
    deepStrictEqual(canvas.list().cards, [{ id: card.id, spec, x: 0, y: 0, w: 12, h: 10 }]);
    canvas.move({ id: card.id, x: 4, y: 2, h: 6 });
    deepStrictEqual(canvas.list().cards.map(({ x, y, w, h }) => ({ x, y, w, h })), [{ x: 4, y: 2, w: 12, h: 6 }]);
    canvas.remove({ id: card.id });
    deepStrictEqual(canvas.list().cards, []);
    throws(() => canvas.move({ id: card.id, x: 0, y: 0 }), /not on the canvas/u);
    throws(() => canvas.remove({ id: card.id }), /not on the canvas/u);
    canvas.restore({ id: card.id });
    const saved = canvas.save({ cardId: card.id, name: 'Visits', description: 'Weekly dock count', notes: 'From the harbor log' });
    equal(canvas.list().cards[0]?.savedId, saved.id);
    deepStrictEqual(listed(charts), [{ id: saved.id, spec, name: 'Visits', description: 'Weekly dock count', notes: 'From the harbor log' }]);
    equal(canvas.save({ cardId: card.id, name: 'Visits again' }).id, saved.id);
    deepStrictEqual(charts.search({ query: 'visits again' }).map(({ id }) => id), [saved.id]);
    deepStrictEqual(charts.search({ query: 'harbor' }), [], 'saving again replaces the notes');
    await charts.change({ action: 'edit', id: saved.id, name: 'Dock visits', notes: 'Checked twice' });
    deepStrictEqual(charts.search({ query: 'twice dock' }).map(({ name }) => name), ['Dock visits']);
    const reopened = canvas.open({ id: saved.id });
    deepStrictEqual({ savedId: reopened.savedId, x: reopened.x, y: reopened.y }, { savedId: saved.id, x: 0, y: 8 });
    await charts.change({ action: 'trash', id: saved.id });
    throws(() => canvas.open({ id: saved.id }), /unavailable/u);
    equal(changes() > 8, true);
  } finally { close(); }
});

const listed = (charts: { list(): { revision?: string }[] }) => charts.list().map(({ revision: _, ...chart }) => chart);

test('chart data is edited in place on the saved chart and its card, then undone once', async () => {
  const { close, charts, canvas } = await open();
  try {
    const card = canvas.add({ spec });
    const { id } = canvas.save({ cardId: card.id, name: 'Visits', notes: 'From the harbor log' });
    const chart = { ...spec.chart, rows: [{ name: 'Mon', value: 9 }] };
    const revision = charts.list()[0]!.revision!;
    const result = await charts.change({ action: 'update', id, revision, chart });
    throws(() => charts.change({ action: 'update', id, revision, chart }), /changed since it was read/u);
    deepStrictEqual(canvas.list().cards.map((item) => item.spec), [{ chart }]);
    deepStrictEqual(listed(charts), [{ id, spec: { chart }, name: 'Visits', notes: 'From the harbor log' }]);
    const undo = recordedInverse()(undefined, result)!;
    await undo();
    deepStrictEqual(canvas.list().cards.map((item) => item.spec), [spec]);
    deepStrictEqual(listed(charts), [{ id, spec, name: 'Visits', notes: 'From the harbor log' }]);
    throws(() => undo(), StaleInverseError);
    await charts.change({ action: 'update', id, revision, chart });
    const stale = recordedInverse()(undefined, await charts.change({ action: 'update', id, revision: charts.list()[0]!.revision!, chart: spec.chart }))!;
    await charts.change({ action: 'rename', id, title: 'Renamed since' });
    throws(() => stale(), StaleInverseError);
    throws(() => charts.change({ action: 'update', id, revision: charts.list()[0]!.revision!, chart: { style: 'pie', title: 'x', rows: [{ name: 'a', value: -1 }] } }), /nonnegative/u);
  } finally { close(); }
});

const places = (canvas: Awaited<ReturnType<typeof open>>['canvas']) => canvas.list().cards.map(({ x, y, w, h }) => ({ x, y, w, h }));

test('a move, a resize and a removal are each one undo step, and redo brings them back', async () => {
  const { close, canvas } = await open();
  try {
    const card = canvas.add({ spec });
    canvas.move({ id: card.id, x: 4, y: 2 });
    canvas.move({ id: card.id, x: 4, y: 2 });
    canvas.move({ id: card.id, x: 4, y: 2, h: 6 });
    canvas.remove({ id: card.id });
    equal((await canvas.undo()).status, 'undone');
    deepStrictEqual(places(canvas), [{ x: 4, y: 2, w: 12, h: 6 }]);
    await canvas.undo();
    deepStrictEqual(places(canvas), [{ x: 4, y: 2, w: 12, h: 10 }]);
    await canvas.undo();
    deepStrictEqual(places(canvas), [{ x: 0, y: 0, w: 12, h: 10 }], 'dropping a card where it was is not a step');
    await canvas.undo();
    deepStrictEqual(places(canvas), [], 'the first step was adding the card');
    equal((await canvas.undo()).status, 'empty');
    for (let step = 0; step < 4; step += 1) equal((await canvas.redo()).status, 'redone');
    deepStrictEqual(places(canvas), []);
    equal((await canvas.redo()).status, 'empty');
    canvas.restore({ id: card.id });
    deepStrictEqual(places(canvas), [{ x: 4, y: 2, w: 12, h: 6 }]);
  } finally { close(); }
});

test('restoring the card just removed counts as an undo, so redo removes it again', async () => {
  const { close, canvas } = await open();
  try {
    const card = canvas.add({ spec });
    canvas.remove({ id: card.id });
    canvas.restore({ id: card.id });
    equal((await canvas.redo()).status, 'redone');
    deepStrictEqual(places(canvas), []);
  } finally { close(); }
});

test('canvas undo covers edited chart data and refuses to overwrite a later change', async () => {
  const { close, charts, canvas } = await open();
  try {
    const card = canvas.add({ spec });
    canvas.move({ id: card.id, x: 3, y: 0 });
    const { id } = canvas.save({ cardId: card.id, name: 'Visits' });
    const chart = { ...spec.chart, rows: [{ name: 'Mon', value: 9 }] };
    await charts.change({ action: 'update', id, revision: charts.list()[0]!.revision!, chart });
    await canvas.undo();
    deepStrictEqual(canvas.list().cards.map((item) => item.spec), [spec]);
    await canvas.redo();
    deepStrictEqual(canvas.list().cards.map((item) => item.spec), [{ chart }]);
    await charts.change({ action: 'rename', id, title: 'Renamed since' });
    equal((await canvas.undo()).status, 'changed');
    equal(chartData(charts.list()[0]!.spec).title, 'Renamed since');
    equal((await canvas.undo()).status, 'undone', 'the step that could not apply does not block the earlier move');
    deepStrictEqual(places(canvas), [{ x: 0, y: 0, w: 12, h: 10 }]);
  } finally { close(); }
});

test('the assistant\'s turn undo reverses a canvas move, but not one already undone', async () => {
  const { close, canvas } = await open();
  try {
    const card = canvas.add({ spec });
    const undo = recordedInverse()(undefined, canvas.move({ id: card.id, x: 4, y: 0 }))!;
    await undo();
    deepStrictEqual(places(canvas), [{ x: 0, y: 0, w: 12, h: 10 }]);
    throws(() => undo(), StaleInverseError);
    await canvas.redo();
    deepStrictEqual(places(canvas), [{ x: 4, y: 0, w: 12, h: 10 }]);
  } finally { close(); }
});

test('search matches every word across name, description, notes and chart title', () => {
  const chart = (id: string, title: string, notes?: { name?: string; notes?: string }) => ({ id, spec: { chart: { ...spec.chart, title } }, ...notes });
  const all = [chart('a', 'Ferry fares', { name: 'Fares', notes: 'Summer' }), chart('b', 'Ferry riders'), chart('c', 'Bus fares')];
  deepStrictEqual(searchCharts(all, { query: 'ferry' }).map(({ id }) => id), ['a', 'b']);
  deepStrictEqual(searchCharts(all, { query: 'FARES summer' }).map(({ id }) => id), ['a']);
  deepStrictEqual(searchCharts(all, {}).map(({ id }) => id), ['a', 'b', 'c']);
  deepStrictEqual(searchCharts(all, { query: 'fares', limit: 1 }).map(({ id }) => id), ['a']);
});

test('a pinned view shows the edited chart, and the old one again after undo', async () => {
  const folder = mkdtempSync(path.join(tmpdir(), 'difm-pinned-chart-test-'));
  const file = path.join(folder, 'app.db');
  const db = new DatabaseSync(file);
  try {
    await migrateAppStorage({ db, file });
    const changed = () => {};
    // Nothing here is trashed, so the Trash port only has to report every view as live.
    const trash = { initialize: () => {}, live: () => '1', move: () => {}, idFor: () => undefined, restore: () => ({ failed: [] }) };
    const views = createViewStore({ db, changed, trash: trash as unknown as Parameters<typeof createViewStore>[0]['trash'] });
    const charts = bindAdminCharts({ db, newId: randomUUID, changed, views });
    const { id } = charts.save(spec);
    await charts.change({ action: 'pin', id, title: 'My docks' });
    const viewId = charts.list()[0]!.viewId!;
    const shown = () => views.get({ id: viewId }).view.spec.nodes[0]!.props;
    const rows = [{ name: 'Mon', value: 9 }];
    const result = await charts.change({ action: 'update', id, revision: charts.list()[0]!.revision!, chart: { ...spec.chart, rows } });
    deepStrictEqual([shown()['title'], shown()['rows']], ['My docks', rows]);
    await recordedInverse()(undefined, result)!();
    deepStrictEqual([shown()['title'], shown()['rows']], ['My docks', spec.chart.rows]);
  } finally { db.close(); rmSync(folder, { recursive: true, force: true }); }
});

test('reopening a legacy pie, linked card and pinned page leaves their native rows untouched', async () => {
  const folder = mkdtempSync(path.join(tmpdir(), 'difm-reopen-'));
  const file = path.join(folder, 'app.db');
  const db = new DatabaseSync(file);
  try {
    await migrateAppStorage({ db, file });
    const ports = { db, changed: () => {}, newId: randomUUID };
    const trash = { initialize: () => {}, live: () => '1' } as unknown as Parameters<typeof createViewStore>[0]['trash'];
    const views = createViewStore({ ...ports, trash });
    const legacy: ChartSpec = { components: [{ id: 'root', component: 'recharts.pie-chart', title: 'Docks', data: spec.chart.rows }] };
    const old = bindAdminCharts({ ...ports, views });
    const canvas = createPlaygroundCanvas({ ...ports, charts: old });
    const card = canvas.add({ spec: legacy });
    const notes = 'a'.repeat(4000);
    const { id } = canvas.save({ cardId: card.id, name: 'Visits', notes });
    const pinned = views.create({ saved: true, pinned: true, draft: { spec: { title: 'Dock', root: 'chart',
      nodes: [{ id: 'chart', component: 'Chart', props: { style: 'pie', title: 'Dock', rows: spec.chart.rows } }] }, params: {}, bindings: [] } });
    db.prepare('UPDATE saved_visualizations SET view_id = ? WHERE id = ?').run(pinned.id, id);
    const original = canvas.list().cards;
    const changes = () => db.prepare('SELECT total_changes() AS n').get()?.['n'];
    const before = changes();
    const reopened = createViewStore({ ...ports, trash });
    const charts = bindAdminCharts({ ...ports, views: reopened });
    const linked = createPlaygroundCanvas({ ...ports, charts });
    deepStrictEqual(reopened.get({ id: pinned.id }).view, pinned);
    deepStrictEqual(listed(charts), [{ id, name: 'Visits', notes, viewId: pinned.id, spec: legacy }]);
    deepStrictEqual(linked.list().cards, original);
    equal(changes(), before);
    await charts.change({ action: 'edit', id, name: 'Weekly', notes });
    const result = await charts.change({ action: 'update', id, revision: charts.get(id).revision!, chart: spec.chart });
    deepStrictEqual(linked.list().cards[0]?.spec, spec);
    await recordedInverse()(undefined, result)!();
    deepStrictEqual(linked.list().cards[0]?.spec, legacy);
    deepStrictEqual(listed(charts), [{ id, name: 'Weekly', notes, viewId: pinned.id, spec: legacy }]);
    const copy = await charts.change({ action: 'duplicate', id, title: 'Copy' });
    equal(charts.title(copy.id), 'Copy');
    equal(charts.get(copy.id).viewId, undefined);
    await charts.change({ action: 'trash', id });
    await charts.change({ action: 'restore', id });
    equal(linked.open({ id }).savedId, id);
  } finally { db.close(); rmSync(folder, { recursive: true, force: true }); }
});
