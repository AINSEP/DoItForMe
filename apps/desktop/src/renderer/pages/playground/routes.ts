export const chartHash = (id?: string) => '#/playground?tab=saved' + (id ? '&chart=' + encodeURIComponent(id) : '');
