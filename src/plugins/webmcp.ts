import type { EmittedFile } from '../compiler/webEmitter.ts';
import type { GlyphPressPlugin, PluginContext } from './types.ts';

/**
 * WebMCP plugin — inspired by `geometry-os-webmcp`.
 * Emits `webmcp.json` and `assets/webmcp.js` so visiting AI agents can discover
 * and call structured read/query/VCC-verification tools via W3C WebMCP (`navigator.modelContext`)
 * or `window.__GLYPHPRESS_WEBMCP__` with zero server backend.
 */
export const webmcpPlugin: GlyphPressPlugin = {
  id: 'webmcp',
  name: 'WebMCP Agent Tool Surface',
  description: 'Exposes site collections, articles, Hilbert tile spec, and VCC verification as browser WebMCP tools.',
  origin: 'geometry-os-webmcp',
  headInject(depthPrefix: string): string {
    return `<script type="module" src="${depthPrefix}assets/webmcp.js"></script>`;
  },
  emit(ctx: PluginContext): EmittedFile[] {
    const collectionNames = Object.keys(ctx.project.collections).sort();
    const manifest = {
      schema: 'glyphpress-webmcp/v1',
      site: ctx.project.site.title,
      baseUrl: ctx.baseUrl || null,
      vccManifestSha256: ctx.pixelSpec.vcc.manifestSha256,
      tools: [
        {
          name: 'glyphpress_get_manifest',
          description: 'Return the site build manifest with SHA-256 checksums for all artifacts.',
          endpoint: 'api/v1/manifest.json',
          inputSchema: { type: 'object', properties: {} },
        },
        {
          name: 'glyphpress_list_articles',
          description: 'Return all published articles with metadata and Markdown bodies.',
          endpoint: 'api/v1/articles.json',
          inputSchema: { type: 'object', properties: {} },
        },
        {
          name: 'glyphpress_query_collection',
          description: `Query a structured collection (${collectionNames.join(', ') || 'none'}) by optional category or text filter.`,
          endpointTemplate: 'api/v1/collections/{collection}.json',
          inputSchema: {
            type: 'object',
            required: ['collection'],
            properties: {
              collection: { type: 'string', enum: collectionNames },
              category: { type: 'string' },
              query: { type: 'string' },
            },
          },
        },
        {
          name: 'glyphpress_get_hilbert_spec',
          description: 'Return the Geometry OS Hilbert-ordered pixel_page_spec.json with tile coordinates and VCC hashes.',
          endpoint: 'geos/pixel_page_spec.json',
          inputSchema: { type: 'object', properties: {} },
        },
        {
          name: 'glyphpress_verify_vcc',
          description: 'Cryptographically verify geos/pixel_page_spec.json against api/v1/manifest.json using SHA-256.',
          inputSchema: { type: 'object', properties: {} },
        },
      ],
    };

    const clientJs = `// GlyphPress WebMCP Browser Tool Surface (zero-server, subpath-safe)
const scriptUrl = new URL(import.meta.url);
const siteRoot = new URL('../', scriptUrl).href;

async function fetchJson(rel) {
  const res = await fetch(new URL(rel, siteRoot));
  if (!res.ok) throw new Error('HTTP ' + res.status + ' for ' + rel);
  return res.json();
}

async function sha256Hex(text) {
  const buf = new TextEncoder().encode(text);
  const digest = await crypto.subtle.digest('SHA-256', buf);
  return Array.from(new Uint8Array(digest)).map((b) => b.toString(16).padStart(2, '0')).join('');
}

const tools = [
  {
    name: 'glyphpress_get_manifest',
    description: 'Return the GlyphPress build manifest with SHA-256 checksums.',
    inputSchema: { type: 'object', properties: {} },
    execute: () => fetchJson('api/v1/manifest.json'),
  },
  {
    name: 'glyphpress_list_articles',
    description: 'Return all published articles in JSON form.',
    inputSchema: { type: 'object', properties: {} },
    execute: () => fetchJson('api/v1/articles.json'),
  },
  {
    name: 'glyphpress_query_collection',
    description: 'Query a collection by name with optional category or substring query.',
    inputSchema: {
      type: 'object',
      required: ['collection'],
      properties: {
        collection: { type: 'string' },
        category: { type: 'string' },
        query: { type: 'string' },
      },
    },
    execute: async ({ collection, category, query } = {}) => {
      if (!collection) throw new Error('collection is required');
      const items = await fetchJson('api/v1/collections/' + encodeURIComponent(collection) + '.json');
      return items.filter((item) => {
        const okCat = !category || item.category === category;
        const okQ = !query || JSON.stringify(item).toLowerCase().includes(String(query).toLowerCase());
        return okCat && okQ;
      });
    },
  },
  {
    name: 'glyphpress_get_hilbert_spec',
    description: 'Return Geometry OS geos/pixel_page_spec.json.',
    inputSchema: { type: 'object', properties: {} },
    execute: () => fetchJson('geos/pixel_page_spec.json'),
  },
  {
    name: 'glyphpress_verify_vcc',
    description: 'Verify geos/pixel_page_spec.json SHA-256 against api/v1/manifest.json.',
    inputSchema: { type: 'object', properties: {} },
    execute: async () => {
      const [manifest, specRes] = await Promise.all([
        fetchJson('api/v1/manifest.json'),
        fetch(new URL('geos/pixel_page_spec.json', siteRoot)),
      ]);
      const raw = await specRes.text();
      const computed = await sha256Hex(raw);
      const expected = manifest.files['geos/pixel_page_spec.json']?.sha256;
      return { valid: computed === expected, expected, computed };
    },
  },
];

window.__GLYPHPRESS_WEBMCP__ = {
  version: 'v1',
  siteRoot,
  tools: Object.fromEntries(tools.map((t) => [t.name, t])),
};

if (typeof navigator !== 'undefined' && navigator.modelContext && typeof navigator.modelContext.registerTool === 'function') {
  for (const tool of tools) {
    try {
      navigator.modelContext.registerTool(tool);
    } catch {
      // Ignore duplicate registration across soft navigations
    }
  }
}
`;

    return [
      { relativePath: 'webmcp.json', content: JSON.stringify(manifest, null, 2) + '\n' },
      { relativePath: 'assets/webmcp.js', content: clientJs },
    ];
  },
};
