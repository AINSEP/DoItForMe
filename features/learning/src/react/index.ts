export type { LearningUi } from './learning-ui.js';
export { useLearningView, type LearningCommands, type LearningTab, type LearningView } from './use-learning-view.js';
export const loadLearningPage = () => import('./LearningPage.js');
