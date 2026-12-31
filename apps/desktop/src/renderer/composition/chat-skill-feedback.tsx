import { openRoute } from '@difm/contracts/route-location';
import { useMemo } from 'react';
import { useT } from '@jini-ai/ui';
import { ChatSkillMark as Mark, type SkillMarkUi } from '@difm/chat/react';
import type { SkillLearningStatus, SkillsBridge } from '@difm/contracts';
import { bindSkillReviewActions } from '../bridge.ts';
import { useSkillsQuery } from './extensions.tsx';
import { IconButton } from '../shared/IconButton.tsx';

function bindSkillMark(bridge: SkillsBridge): SkillMarkUi {
  const actions = bindSkillReviewActions(bridge);
  return {
    useT, IconButton, openSkills: () => { openRoute('/skills'); },
    useStatus: (input) => {
      // The query reloads for each new request object; a fresh one per render asks again without end.
      const request = useMemo(() => ({ action: 'status' as const, ...input }), [input]);
      return useSkillsQuery<SkillLearningStatus | null>({ bridge, request });
    },
    mark: (input) => actions.run({ action: 'mark', ...input }),
  };
}
export function ChatSkillMark({ bridge, ...props }: Omit<Parameters<typeof Mark>[0], 'ui'> & { bridge?: SkillsBridge }) {
  const ui = useMemo(() => bridge && bindSkillMark(bridge), [bridge]);
  return <Mark {...props} ui={ui} />;
}
