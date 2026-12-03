import { useT } from '@jini-ai/ui';
import { useState } from 'react';
import type { ChatBridge, DesktopAgentSummary } from '../../../contracts/bridge.ts';
import { IconButton } from '../../../renderer/components/IconButton.tsx';
import { useAgentInventory } from '../../../renderer/hooks/use-agent-inventory.ts';
import type { TaskExecutionInput } from '../../../contracts/task-execution.ts';

function RunModel({ models, model, busy, onChange }: {
  models: DesktopAgentSummary['models']; model: string; busy: boolean; onChange: (model: string) => void;
}) {
  const t = useT();
  if (!models.length) return null;
  return <label>{t('Model for this run')}
    <select value={model} disabled={busy} onChange={(event) => onChange(event.target.value)}>
      <option value="default">{t('Engine default')}</option>
      {models.map(({ id, label }) => <option key={id} value={id}>{label}</option>)}
    </select>
  </label>;
}

export function RunPicker({ id, retry, busy, chat, dispatch }: {
  id: string; retry: boolean; busy: boolean; chat?: ChatBridge; dispatch: (input: TaskExecutionInput) => void;
}) {
  const t = useT();
  const { agents, loading } = useAgentInventory({ bridge: chat });
  const [agentId, setAgent] = useState('');
  const [model, setModel] = useState('default');
  const engines = agents.filter(({ id }) => id === 'codex' || id === 'claude');
  const engine = engines.find(({ id }) => id === agentId);
  const models = engine?.models.filter(({ id }) => id !== 'default') ?? [];
  const selectedModel = models.some(({ id }) => id === model) ? model : 'default';
  return <div className="difm-run-picker">
    {!!engines.length && <label>{t('Engine for this run')}
      <select value={engine?.id ?? ''} disabled={busy || loading} onChange={(event) => {
        setAgent(event.target.value);
        setModel('default');
      }}>
        <option value="">{t('Assistant picker')}</option>
        {engines.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
      </select>
    </label>}
    <RunModel models={models} model={selectedModel} busy={busy} onChange={setModel} />
    <IconButton className="difm-button is-primary" icon="play-fill" label={retry ? t('Run again') : t('Run task')} disabled={busy}
      onClick={() => dispatch({ id, action: 'run', ...(engine ? { agentId: engine.id, model: selectedModel } : {}) })} />
  </div>;
}
