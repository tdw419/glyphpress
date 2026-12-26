import type { EmittedFile } from '../compiler/webEmitter.ts';
import type { GlyphPressPlugin, PluginContext } from './types.ts';

interface SearchEntry {
  kind: 'article' | 'category' | 'collection';
  collection?: string;
  id: string;
  title: string;
  summary: string;
  href: string;
  tags: string[];
  text: string;
}

/**
 * Zero-Server Full-Text Search plugin — inspired by WordPress Search & `research-document-cpt`.
 * Emits `api/v1/search-index.json` and `search.html` for instant client-side search.
 */
export const searchPlugin: GlyphPressPlugin = {
  id: 'search',
  name: 'Zero-Server Full-Text Search',
  description: 'Compiles a static JSON search index and instant client-side search page across all content.',
  origin: 'wordpress-core-search + research-document-cpt',
  emit(ctx: PluginContext): EmittedFile[] {
    const entries: SearchEntry[] = [];

    for (const cat of ctx.project.categories) {
      entries.push({
        kind: 'category',
        id: cat.id,
        title: cat.title,
        summary: cat.description ?? '',
        href: `categories/${cat.id}.html`,
        tags: [cat.stratum],
        text: `${cat.title} ${cat.description ?? ''} ${cat.stratum}`.toLowerCase(),
      });
    }

    for (const art of ctx.project.articles.filter((a) => a.status === 'published')) {
      entries.push({
        kind: 'article',
        id: art.id,
        title: art.title,
        summary: art.summary,
        href: `articles/${art.slug}.html`,
        tags: art.tags ?? [],
        text: `${art.title} ${art.summary} ${art.body} ${(art.tags ?? []).join(' ')}`.toLowerCase(),
      });
    }

    for (const colName of Object.keys(ctx.project.collections).sort()) {
      const schema = ctx.project.schemas[colName];
      const records = ctx.project.collections[colName] ?? [];
      if (!schema) continue;
      const titleField =
        Object.entries(schema.fields).find(([, f]) => f.role === 'title')?.[0] ?? schema.idField;
      const bodyField = Object.entries(schema.fields).find(([, f]) => f.role === 'body')?.[0];
      const badgeField = Object.entries(schema.fields).find(([, f]) => f.role === 'badge')?.[0];

      for (const rec of records) {
        const id = String(rec[schema.idField] ?? '');
        const title = String(rec[titleField] ?? id);
        const summary = bodyField && rec[bodyField] ? String(rec[bodyField]) : '';
        const tags = badgeField && rec[badgeField] ? [String(rec[badgeField])] : [];
        entries.push({
          kind: 'collection',
          collection: colName,
          id,
          title,
          summary,
          href: `collections/${colName}.html#${id}`,
          tags,
          text: `${title} ${summary} ${JSON.stringify(rec)}`.toLowerCase(),
        });
      }
    }

    const indexJson = JSON.stringify(entries, null, 2) + '\n';

    const bodyHtml = `<section class="panel">
      <h1>Search Site</h1>
      <p style="color:var(--muted)">Instant zero-server search over ${entries.length} indexed records (press <code>/</code> to focus).</p>
      <div class="filter-bar">
        <input id="gp-search-input" type="search" placeholder="Search articles, plugins, categories, collections&hellip;" autofocus>
        <select id="gp-search-kind">
          <option value="">All kinds</option>
          <option value="article">Articles</option>
          <option value="collection">Collections</option>
          <option value="category">Categories</option>
        </select>
      </div>
      <div id="gp-search-count" class="mono" style="margin-bottom:0.85rem"></div>
      <div id="gp-search-results" class="cards"></div>
    </section>`;

    const extraScript = `<script>
    (function(){
      let index = [];
      const input = document.getElementById('gp-search-input');
      const kindSel = document.getElementById('gp-search-kind');
      const countEl = document.getElementById('gp-search-count');
      const root = document.getElementById('gp-search-results');

      function esc(s) {
        return String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
      }

      function render() {
        const q = (input.value || '').trim().toLowerCase();
        const terms = q ? q.split(/\\s+/) : [];
        const kind = kindSel.value;
        const hits = index.filter((item) => {
          if (kind && item.kind !== kind) return false;
          return terms.every((t) => item.text.includes(t));
        });
        countEl.textContent = hits.length + ' result(s)';
        root.innerHTML = hits.map((item) =>
          '<div class="card">' +
            '<h3><a href="./' + esc(item.href) + '" style="color:inherit">' + esc(item.title) + '</a></h3>' +
            (item.summary ? '<p>' + esc(item.summary) + '</p>' : '') +
            '<div class="meta-row"><span class="badge">' + esc(item.collection || item.kind) + '</span>' +
              item.tags.map((t) => '<span class="badge">' + esc(t) + '</span>').join('') +
            '</div>' +
          '</div>'
        ).join('') || '<p style="color:var(--muted)">No matching records.</p>';
      }

      fetch('./api/v1/search-index.json').then((r) => r.json()).then((data) => {
        index = data;
        const params = new URLSearchParams(location.search);
        if (params.get('q')) input.value = params.get('q');
        render();
      });

      input.addEventListener('input', render);
      kindSel.addEventListener('change', render);
      window.addEventListener('keydown', (e) => {
        if (e.key === '/' && document.activeElement !== input) {
          e.preventDefault();
          input.focus();
        }
      });
    })();
    </script>`;

    return [
      { relativePath: 'api/v1/search-index.json', content: indexJson },
      {
        relativePath: 'search.html',
        content: ctx.renderPage({
          title: 'Search',
          depthPrefix: './',
          bodyHtml,
          extraScript,
        }),
      },
    ];
  },
};
