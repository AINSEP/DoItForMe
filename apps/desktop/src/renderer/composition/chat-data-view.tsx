import type { ComponentProps } from 'react';
import { useT } from '@jini-ai/ui';
import { bindDataView, LibraryImage as Image, type DataViewUi } from '@difm/chat/react';
import { chatTableClass } from '../../features/first-call/renderer/index.ts';
import { openChatPublicLink, readBridge } from '../bridge.ts';
import { OpenChartButton } from '../components/OpenChartButton.tsx';
import { ViewTable } from '../views/ViewTable.tsx';
import { NumericChart } from './chat-charts.tsx';

const dataUi: DataViewUi = {
  useT, ViewTable, tableClass: chatTableClass, openLink: openChatPublicLink,
  preview: (id) => readBridge({ win: window })?.library.request({ type: 'preview', id }) ?? Promise.resolve(undefined),
  copyText: (text) => navigator.clipboard.writeText(text),
  renderChart: (chart) => <><NumericChart {...chart} /><OpenChartButton spec={{ chart }} /></>,
};
export const dataViewEntry = bindDataView(dataUi);
export function LibraryImage(props: Omit<ComponentProps<typeof Image>, 'ui'>) {
  return <Image {...props} ui={dataUi} />;
}
