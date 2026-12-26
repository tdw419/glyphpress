import type { EmittedFile } from '../compiler/webEmitter.ts';
import type { GlyphPressPlugin, PluginContext } from './types.ts';

function escapeXml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&apos;');
}

/**
 * SEO & Feeds plugin — inspired by Yoast SEO & WordPress Core RSS Feeds.
 * Emits `sitemap.xml`, `feed.xml` (RSS 2.0), and `robots.txt`.
 */
export const seoFeedsPlugin: GlyphPressPlugin = {
  id: 'seo-feeds',
  name: 'SEO Sitemap & RSS 2.0 Feeds',
  description: 'Emits sitemap.xml, RSS 2.0 feed.xml, robots.txt, and RSS autodiscovery link tags.',
  origin: 'yoast-seo + wordpress-core-feeds',
  headInject(depthPrefix: string): string {
    return `<link rel="alternate" type="application/rss+xml" title="RSS Feed" href="${depthPrefix}feed.xml">`;
  },
  emit(ctx: PluginContext): EmittedFile[] {
    const base = ctx.baseUrl ? ctx.baseUrl.replace(/\/+$/, '') + '/' : '';
    const published = ctx.project.articles.filter((a) => a.status === 'published');

    const urls = new Set<string>([
      ctx.portalFileName,
      ...published.map((a) => `articles/${a.slug}.html`),
      ...ctx.project.categories.map((c) => `categories/${c.id}.html`),
      ...Object.keys(ctx.project.collections)
        .sort()
        .map((name) => `collections/${name}.html`),
    ]);

    const enabledPlugins = new Set(ctx.project.site.plugins ?? []);
    if (enabledPlugins.has('spatial-map')) urls.add('map.html');
    if (enabledPlugins.has('scorecard')) urls.add('scorecard.html');
    if (enabledPlugins.has('search')) urls.add('search.html');

    const sitemapXml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${[...urls]
  .sort()
  .map((rel) => `  <url><loc>${escapeXml(base + rel)}</loc></url>`)
  .join('\n')}
</urlset>
`;

    const rssItems = published
      .map((a) => {
        const link = base + `articles/${a.slug}.html`;
        return `    <item>
      <title>${escapeXml(a.title)}</title>
      <link>${escapeXml(link)}</link>
      <guid isPermaLink="false">${escapeXml(a.id)}</guid>
      <pubDate>${escapeXml(new Date(`${a.updatedAt}T00:00:00Z`).toUTCString())}</pubDate>
      <description>${escapeXml(a.summary)}</description>
    </item>`;
      })
      .join('\n');

    const feedXml = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0">
  <channel>
    <title>${escapeXml(ctx.project.site.title)}</title>
    <link>${escapeXml(base || './')}</link>
    <description>${escapeXml(ctx.project.site.description)}</description>
    <generator>GlyphPress</generator>
${rssItems}
  </channel>
</rss>
`;

    const robotsTxt = `User-agent: *
Allow: /
${base ? `Sitemap: ${base}sitemap.xml\n` : ''}`;

    return [
      { relativePath: 'sitemap.xml', content: sitemapXml },
      { relativePath: 'feed.xml', content: feedXml },
      { relativePath: 'robots.txt', content: robotsTxt },
    ];
  },
};
