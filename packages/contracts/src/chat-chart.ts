import { z } from 'zod/v3';

export const renderUiToolId = 'assistant_render_ui';
export const pieChartComponentId = 'recharts.pie-chart';

const sliceSchema = z.object({
  name: z.string().trim().min(1).max(80),
  value: z.number().finite().nonnegative(),
}).strict();

export const pieChartProps = z.object({
  title: z.string().trim().min(1).max(120).optional(),
  data: z.array(sliceSchema).min(1).max(24).refine((data) => {
    const total = data.reduce((sum, { value }) => sum + value, 0);
    return total > 0 && Number.isFinite(total);
  }, 'Slice values must add up to a finite, positive total.'),
}).strict();

export const pieChartSurface = z.object({
  components: z.tuple([pieChartProps.extend({ id: z.literal('root'), component: z.literal(pieChartComponentId) })]),
}).strict();
