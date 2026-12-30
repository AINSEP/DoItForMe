import { useState } from 'react';
import type { McpSourceView } from '@difm/contracts';
import { descriptionBlocks, descriptionSummary } from '../core/tool-description.ts';
import type { ExtensionUi } from './ui.ts';

type Tool = McpSourceView['tools'][number];

/** Past this many tools a list is searched, not scanned. */
const searchAfter = 8;

/** The server's full text, laid out. Rendered as text only, never as HTML. */
function ToolDetails({ ui, tool, close }: { ui: ExtensionUi; tool: Tool; close: () => void }) {
  const t = ui.useT();
  let examples = 0;
  return <ui.WorkspaceDialog title={tool.name} size="medium" onClose={close}>
    <div className="difm-dialog-body difm-mcp-description">
      {descriptionBlocks(tool.description).map((block, index) => block.kind === 'paragraph'
        ? <p key={index}>{block.text}</p>
        : <figure key={index}><figcaption>{t('Example {number}', { number: ++examples })}</figcaption><pre><code>{block.text}</code></pre></figure>)}
    </div>
  </ui.WorkspaceDialog>;
}

function ToolRow({ ui, tool }: { ui: ExtensionUi; tool: Tool }) {
  const t = ui.useT();
  const [open, setOpen] = useState(false);
  const { name, description } = tool;
  const { summary, more } = descriptionSummary(description);
  const about = t('About {name}', { name });
  return <li className="difm-mcp-row">
    <div className="difm-mcp-tool"><strong>{name}</strong>{summary && <small>{summary}</small>}</div>
    {more && <button type="button" className="difm-icon-button" aria-label={about} title={about} onClick={() => setOpen(true)}>
      <ui.Glyph name="information-line" size={16} />
    </button>}
    {open && <ToolDetails ui={ui} tool={tool} close={() => setOpen(false)} />}
  </li>;
}

export function McpTools({ ui, source }: { ui: ExtensionUi; source: McpSourceView }) {
  const t = ui.useT();
  const [query, setQuery] = useState('');
  const { tools } = source;
  if (!tools.length) return source.status === 'ready' ? <p>{t('No tools advertised.')}</p> : null;
  const wanted = query.trim().toLocaleLowerCase();
  const shown = tools.filter(({ name, description }) => `${name}\n${description}`.toLocaleLowerCase().includes(wanted));
  const search = t('Search tools');
  return <div className="difm-mcp-tools">
    <div className="difm-mcp-tools-head">
      <p>{t('Tools: {count}', { count: tools.length })}</p>
      {tools.length > searchAfter && <input type="search" aria-label={search} placeholder={search} value={query}
        onChange={(event) => setQuery(event.target.value)} />}
    </div>
    {shown.length ? <ul>{shown.map((tool) => <ToolRow ui={ui} key={tool.name} tool={tool} />)}</ul>
      : <p role="status">{t('No tools match your search.')}</p>}
  </div>;
}
