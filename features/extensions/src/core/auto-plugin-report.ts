type PluginCandidate = { pluginId: string; displayName?: string; provides?: readonly string[]; keywords: readonly string[] };
type PluginRank = { pluginId: string; score: number };

export type AutoPluginExplained = { id: string; name: string; score: number; matched: string[] };
export type AutoPluginLoaded = { variant: 'full' | 'catalog' | 'pointer'; bytes: number; plugins: AutoPluginExplained[] };

/** Same word split as Jini's automatic ranking, so "3-slide" shows "slide". */
const tokens = (value: string) => value.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];

/** Which query words hit each plugin's provides, id, name or keywords. Display only; ranking stays Jini's. */
export function explainMatches({ query, candidates, ids, ranked }: {
  query: string; candidates: readonly PluginCandidate[]; ids: readonly string[]; ranked: readonly PluginRank[];
}): AutoPluginExplained[] {
  const words = new Set(tokens(query));
  return ids.flatMap((id) => {
    const candidate = candidates.find(({ pluginId }) => pluginId === id);
    if (!candidate) return [];
    const vocabulary = [...(candidate.provides ?? []), candidate.pluginId, candidate.displayName ?? '', ...candidate.keywords].flatMap(tokens);
    const matched = [...new Set(vocabulary.filter((word) => words.has(word)))].slice(0, 6);
    const score = ranked.find(({ pluginId }) => pluginId === id)?.score ?? 0;
    return [{ id, name: candidate.displayName ?? id, score, matched }];
  });
}

/** One short line per plugin for the chat tool row and the Activity log. */
export function describeLoaded({ variant, plugins }: Pick<AutoPluginLoaded, 'variant' | 'plugins'>) {
  const how = variant === 'full' ? 'loaded' : 'suggested';
  return plugins.map(({ id, score, matched }) => `${id} ${how} (score ${score}${matched.length ? `: ${matched.join(', ')}` : ''})`).join('; ');
}
