import { scorecardPlugin } from './scorecard.ts';
import { searchPlugin } from './search.ts';
import { seoFeedsPlugin } from './seoFeeds.ts';
import { spatialMapPlugin } from './spatialMap.ts';
import type { GlyphPressPlugin } from './types.ts';
import { webmcpPlugin } from './webmcp.ts';

export type { GlyphPressPlugin, PluginContext } from './types.ts';
export { webmcpPlugin, spatialMapPlugin, scorecardPlugin, searchPlugin, seoFeedsPlugin };

export const BUILTIN_PLUGINS: Readonly<Record<string, GlyphPressPlugin>> = {
  webmcp: webmcpPlugin,
  'spatial-map': spatialMapPlugin,
  scorecard: scorecardPlugin,
  search: searchPlugin,
  'seo-feeds': seoFeedsPlugin,
};

export function resolvePlugins(ids: readonly string[] | undefined): GlyphPressPlugin[] {
  if (!ids || ids.length === 0) return [];
  const seen = new Set<string>();
  const resolved: GlyphPressPlugin[] = [];
  for (const id of ids) {
    if (seen.has(id)) continue;
    const plugin = BUILTIN_PLUGINS[id];
    if (plugin) {
      seen.add(id);
      resolved.push(plugin);
    }
  }
  return resolved;
}
