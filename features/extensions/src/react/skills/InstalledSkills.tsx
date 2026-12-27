import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { PackageFilesModal } from '@jini-ai/admin/screens/plugins/PackageFilesModal';
import type { InstalledPackage } from '@difm/contracts';
import { parseSkillDocument } from '../../core/skill-document.ts';
import { PackageFileFrame, usePackageFile } from '../PackageInspector.tsx';
import { useInspectorFocus } from '../inspector-focus.ts';
import { useInstalledPackages } from '../PackageList.tsx';
import type { PackageActions } from '../ui-actions.ts';
import type { ExtensionUi } from '../ui.ts';
import '../packages.css';

// English only: the translator shows an untranslated key as its English copy.
const copy = { search: 'Search skills', none: 'No skills match your search.', read: 'Read {name}' } as const;

type Skill = InstalledPackage['skills'][number];
type Entry = { key: string; skill: Skill; plugin: InstalledPackage };
/** `null` means the file could not be read. */
type SkillDocument = ReturnType<typeof parseSkillDocument> | null;
type Documents = ReadonlyMap<string, SkillDocument>;

function skillEntries(packages: readonly InstalledPackage[]): Entry[] {
  return packages.filter(({ enabled }) => enabled)
    .flatMap((plugin) => plugin.skills.map((skill) => ({ key: `${plugin.id}/${skill.file}`, skill, plugin })));
}

/** Each skill file is read once: the list searches its description and the reader shows its text. */
function useSkillDocuments({ bridge, entries }: { bridge: PackageActions | undefined; entries: readonly Entry[] }) {
  const [documents, setDocuments] = useState<Documents>(new Map());
  const wanted = entries.map(({ key }) => key).join('\n');
  useEffect(() => {
    let active = true;
    if (!bridge) return;
    for (const { key, plugin, skill } of entries) {
      const keep = (value: SkillDocument) => {
        if (active) setDocuments((current) => new Map(current).set(key, value));
      };
      void bridge.runFile({ id: plugin.id, file: skill.file }).then(
        (text) => keep(typeof text === 'string' ? parseSkillDocument(text) : null), () => keep(null));
    }
    return () => { active = false; };
  // The keys say which files there are; a refreshed list with the same ones reads nothing again.
  }, [bridge, wanted]);
  return documents;
}

function SkillCard({ ui, entry, description, open }: { ui: ExtensionUi; entry: Entry; description: string; open: () => void }) {
  const t = ui.useT();
  const text = ui.usePluginText(entry.plugin.i18n);
  const name = text(entry.skill.name);
  const label = t(copy.read, { name });
  return <li className="difm-skill-card">
    <div><strong>{name}</strong><small>{text(entry.plugin.name)}</small></div>
    <button type="button" className="difm-icon-button" title={label} aria-label={label} onClick={open}><ui.Glyph name="eye-line" size={16} /></button>
    {description && <p>{description}</p>}
  </li>;
}

function skillFiles({ skill, plugin }: Entry) {
  const folder = skill.file.slice(0, skill.file.lastIndexOf('/') + 1);
  if (!folder || !skill.file.endsWith('/SKILL.md')) return [skill.file];
  return [...new Set([skill.file, ...plugin.files.filter((file) => file.startsWith(folder))])];
}

function SkillReader({ ui, entry, bridge, close, usePackageFileHook = usePackageFile, useInspectorFocusHook = useInspectorFocus }: {
  ui: ExtensionUi; entry: Entry; bridge: PackageActions; close: () => void;
  usePackageFileHook?: typeof usePackageFile; useInspectorFocusHook?: typeof useInspectorFocus;
}) {
  const t = ui.useT();
  const text = ui.usePluginText(entry.plugin.i18n);
  const files = skillFiles(entry);
  const wrapper = useInspectorFocusHook();
  const { selected, setFile } = usePackageFileHook({ bridge, id: entry.plugin.id, files, initialFile: entry.skill.file });
  return <PackageFileFrame wrapper={wrapper} singleFile={files.length === 1}>
    <PackageFilesModal title={text(entry.skill.name)} subtitle={text(entry.plugin.name)} onClose={close}
      files={files.map((relativePath) => ({ relativePath, content: null }))}
      selectedFile={selected ? { relativePath: selected.file, content: selected.content,
        unavailableReason: selected.content === null ? t(selected.unavailableReason ?? 'Could not read this skill.') : undefined } : null}
      status={{ role: 'status', text: t('Reading file…') }} handlePrefix="installed-skill-file" t={t} onSelectFile={setFile} />
  </PackageFileFrame>;
}

function matches(entry: Entry, description: string, words: readonly string[]) {
  const text = [entry.skill.name, entry.plugin.name, description].join(' ').toLocaleLowerCase();
  return words.every((word) => text.includes(word));
}

/** What is beside the search box, and what sits between that row and the list. */
type Frame = { toolbar: ReactNode; children?: ReactNode };

function SkillGrid({ ui, entries, documents, bridge, toolbar, children }: { ui: ExtensionUi; entries: readonly Entry[]; documents: Documents; bridge: PackageActions } & Frame) {
  const t = ui.useT();
  const [query, setQuery] = useState('');
  const [opened, setOpened] = useState('');
  const words = query.toLocaleLowerCase().split(/\s+/u).filter(Boolean);
  const shown = entries.filter((entry) => matches(entry, documents.get(entry.key)?.description ?? '', words));
  const reading = entries.find(({ key }) => key === opened);
  return <>
    <div className="difm-skill-toolbar">
      <input type="search" className="difm-skill-search" placeholder={t(copy.search)} aria-label={t(copy.search)}
        value={query} maxLength={240} onChange={(event) => setQuery(event.target.value)} />
      {toolbar}
    </div>
    {children}
    {shown.length ? <ul className="difm-skill-grid">{shown.map((entry) => <SkillCard key={entry.key} ui={ui} entry={entry}
      description={documents.get(entry.key)?.description ?? ''} open={() => setOpened(entry.key)} />)}</ul>
      : <p role="status">{t(copy.none)}</p>}
    {reading && <SkillReader key={reading.key} ui={ui} entry={reading} bridge={bridge} close={() => setOpened('')} />}
  </>;
}

/** The row of controls stays while the list is loading, failed or empty. */
function Unlisted({ toolbar, children, message }: Frame & { message: ReactNode }) {
  return <>
    <div className="difm-skill-toolbar">{toolbar}</div>
    {children}
    {message}
  </>;
}

export function InstalledSkills({ ui, toolbar, children, useInstalledPackagesHook = useInstalledPackages, useDocumentsHook = useSkillDocuments }: {
  ui: ExtensionUi; useInstalledPackagesHook?: typeof useInstalledPackages; useDocumentsHook?: typeof useSkillDocuments;
} & Frame) {
  const t = ui.useT();
  const bridge = ui.readBridge()?.plugins;
  const { packages, error, retry } = useInstalledPackagesHook({ bridge });
  const entries = useMemo(() => packages && skillEntries(packages), [packages]);
  const documents = useDocumentsHook({ bridge, entries: entries ?? [] });
  const unlisted = (message: ReactNode) => <Unlisted toolbar={toolbar} message={message}>{children}</Unlisted>;
  if (!bridge) return unlisted(<div className="difm-card"><ui.EmptyState title={t('Open Do It For Me in the desktop app to see installed skills')} /></div>);
  // A failed load hides the list, so Retry stays available even if a later refresh filled it behind the message.
  if (error) return unlisted(<>
    <p role="alert">{t(error)}</p>
    <button className="difm-button" type="button" onClick={retry}>{t('Retry')}</button>
  </>);
  if (!entries) return unlisted(<p role="status">{t('Loading skills…')}</p>);
  if (!entries.length) return unlisted(<div className="difm-card"><ui.EmptyState title={t('No skills from enabled plugins')}
    hint={t('Install and enable an agent plugin that contains skills.')} /></div>);
  return <SkillGrid ui={ui} bridge={bridge} entries={entries} documents={documents} toolbar={toolbar}>{children}</SkillGrid>;
}
