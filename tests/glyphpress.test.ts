import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { runCli } from '../src/cli.ts';
import { buildSite } from '../src/compiler/build.ts';
import { loadProject } from '../src/compiler/loader.ts';
import { d2xy, minHilbertOrder, stratumToRgba, xy2d } from '../src/core/hilbert.ts';
import { renderMarkdown } from '../src/core/markdown.ts';
import { validateProject } from '../src/core/validator.ts';
import { importMarkdownDirectory, parseConversationContent } from '../src/importers/index.ts';

const GHOW_EXAMPLE = path.resolve(import.meta.dirname, '../examples/ghow');
const DOCS_SITE = path.resolve(import.meta.dirname, '../docs-site');

describe('Hilbert curve spatial mapper', () => {
  it('is bijective and preserves unit-step locality across orders 1..5', () => {
    for (let order = 1; order <= 5; order++) {
      const side = 1 << order;
      const total = side * side;
      const seen = new Set<string>();
      let prev: { x: number; y: number } | null = null;

      for (let d = 0; d < total; d++) {
        const pt = d2xy(order, d);
        expect(xy2d(order, pt.x, pt.y)).toBe(d);
        const key = `${pt.x},${pt.y}`;
        expect(seen.has(key)).toBe(false);
        seen.add(key);

        if (prev) {
          const manhattan = Math.abs(pt.x - prev.x) + Math.abs(pt.y - prev.y);
          expect(manhattan).toBe(1);
        }
        prev = pt;
      }
      expect(seen.size).toBe(total);
    }
  });

  it('computes minimal power-of-two Hilbert order and semantic stratum RGBA', () => {
    expect(minHilbertOrder(1)).toBe(1);
    expect(minHilbertOrder(4)).toBe(1);
    expect(minHilbertOrder(5)).toBe(2);
    expect(minHilbertOrder(17)).toBe(3);

    const low = stratumToRgba('green', 0);
    const high = stratumToRgba('green', 1);
    expect(low[3]).toBe(255);
    expect(high[1]).toBeGreaterThan(low[1]);
  });
});

describe('Markdown renderer XSS safety', () => {
  it('escapes raw HTML tags and blocks javascript: URLs', () => {
    const out = renderMarkdown('## Hello <script>alert(1)</script>\n\n[click](javascript:evil())');
    expect(out).not.toContain('<script>');
    expect(out).toContain('&lt;script&gt;');
    expect(out).toContain('href="#"');
  });
});

describe('Validator & Policy Gate (Two-Ledger Law)', () => {
  it('passes on the canonical GHOW example project', async () => {
    const project = await loadProject(GHOW_EXAMPLE);
    const res = validateProject(project);
    expect(res.valid).toBe(true);
    expect(res.errors).toEqual([]);
  });

  it('blocks Two-Ledger Law violations, out-of-range caps, and unknown categories', async () => {
    const project = await loadProject(GHOW_EXAMPLE);
    project.collections.missions!.push({
      id: 'bad-mission',
      title: 'Earn instant cash payout now',
      points: 99,
      verification: 'honor system',
      category: 'nonexistent-cat',
    });

    const res = validateProject(project);
    expect(res.valid).toBe(false);
    const codes = res.errors.map((e) => e.code);
    expect(codes).toContain('FIELD_MAX');
    expect(codes).toContain('UNKNOWN_CATEGORY');
    expect(codes).toContain('POLICY_TWO_LEDGER_LAW');
  });
});

describe('Dual-target compiler (GH Pages + Geometry OS)', () => {
  it('compiles GHOW example into HTML, frozen /api/v1/*, pixel_page_spec.json, site.glyph, and /admin', async () => {
    const outDir = await mkdtemp(path.join(tmpdir(), 'glyphpress-build-'));
    try {
      const report = await buildSite({
        projectRoot: GHOW_EXAMPLE,
        outDir,
        generatedAt: '2026-12-26T00:00:00.000Z',
      });

      expect(report.fileCount).toBeGreaterThan(15);
      expect(report.files).toContain('index.html');
      expect(report.files).toContain('collections/missions.html');
      expect(report.files).toContain('articles/two-ledger-law.html');
      expect(report.files).toContain('api/v1/manifest.json');
      expect(report.files).toContain('api/v1/collections/missions.json');
      expect(report.files).toContain('geos/pixel_page_spec.json');
      expect(report.files).toContain('geos/site.glyph');
      expect(report.files).toContain('admin/index.html');
      expect(report.files).toContain('admin/admin.js');
      expect(report.files).toContain('.nojekyll');

      const spec = JSON.parse(await readFile(path.join(outDir, 'geos/pixel_page_spec.json'), 'utf8'));
      expect(spec.format).toBe('geos-pixel-page-spec/v1');
      expect(spec.vcc.manifestSha256).toMatch(/^[a-f0-9]{64}$/);
      expect(spec.grid.usedTiles).toBe(spec.tiles.length);
      expect(spec.grid.capacity).toBeGreaterThanOrEqual(spec.grid.usedTiles);

      const glyph = await readFile(path.join(outDir, 'geos/site.glyph'), 'utf8');
      expect(glyph).toContain(':boot_page');
      expect(glyph).toContain('HALT');

      const manifest = JSON.parse(await readFile(path.join(outDir, 'api/v1/manifest.json'), 'utf8'));
      expect(manifest.files['geos/pixel_page_spec.json'].sha256).toMatch(/^[a-f0-9]{64}$/);
    } finally {
      await rm(outDir, { recursive: true, force: true });
    }
  });

  it('supports host-app composition via portalFileName + extraFiles without overwriting custom index.html', async () => {
    const outDir = await mkdtemp(path.join(tmpdir(), 'glyphpress-host-'));
    try {
      const report = await buildSite({
        projectRoot: GHOW_EXAMPLE,
        outDir,
        portalFileName: 'portal.html',
        extraFiles: [
          { relativePath: 'index.html', content: '<!doctype html><title>Custom Game App</title>\n' },
          { relativePath: 'points.js', content: 'export const ok = true;\n' },
        ],
      });

      expect(report.files).toContain('index.html');
      expect(report.files).toContain('portal.html');
      expect(report.files).toContain('points.js');

      const indexHtml = await readFile(path.join(outDir, 'index.html'), 'utf8');
      expect(indexHtml).toContain('Custom Game App');

      const portalHtml = await readFile(path.join(outDir, 'portal.html'), 'utf8');
      expect(portalHtml).toContain('Geometry OS Spatial Map');

      const missionPage = await readFile(path.join(outDir, 'collections/missions.html'), 'utf8');
      expect(missionPage).toContain('href="../portal.html"');

      const manifest = JSON.parse(await readFile(path.join(outDir, 'api/v1/manifest.json'), 'utf8'));
      expect(manifest.files['index.html'].sha256).toMatch(/^[a-f0-9]{64}$/);
      expect(manifest.files['points.js'].sha256).toMatch(/^[a-f0-9]{64}$/);
      expect(manifest.files['portal.html'].sha256).toMatch(/^[a-f0-9]{64}$/);
    } finally {
      await rm(outDir, { recursive: true, force: true });
    }
  });
});

describe('CLI end-to-end (init -> validate -> build)', () => {
  it('scaffolds, validates, and builds a fresh ghow project', async () => {
    const dir = await mkdtemp(path.join(tmpdir(), 'glyphpress-cli-'));
    try {
      expect(await runCli(['init', dir, '--template', 'ghow'])).toBe(0);
      expect(await runCli(['validate', dir])).toBe(0);
      expect(await runCli(['build', dir, '--out', path.join(dir, 'dist')])).toBe(0);

      const workflow = await readFile(
        path.join(dir, '.github/workflows/deploy-glyphpress.yml'),
        'utf8',
      );
      expect(workflow).toContain('actions/deploy-pages@v4');
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});

describe('Built-in plugins & GlyphPress official docs-site', () => {
  it('emits webmcp, spatial-map, scorecard, search, and seo-feeds artifacts cleanly', async () => {
    const outDir = await mkdtemp(path.join(tmpdir(), 'glyphpress-docs-'));
    try {
      const report = await buildSite({
        projectRoot: DOCS_SITE,
        outDir,
        generatedAt: '2026-12-26T00:00:00.000Z',
      });

      for (const rel of [
        'index.html',
        'webmcp.json',
        'assets/webmcp.js',
        'map.html',
        'scorecard.html',
        'search.html',
        'api/v1/search-index.json',
        'sitemap.xml',
        'feed.xml',
        'robots.txt',
        'collections/plugins.html',
        'articles/wordpress-plugin-audit.html',
        'geos/pixel_page_spec.json',
        'geos/site.glyph',
      ]) {
        expect(report.files).toContain(rel);
      }

      const indexHtml = await readFile(path.join(outDir, 'index.html'), 'utf8');
      expect(indexHtml).toContain('assets/webmcp.js');
      expect(indexHtml).toContain('feed.xml');

      const sitemap = await readFile(path.join(outDir, 'sitemap.xml'), 'utf8');
      expect(sitemap).toContain('https://tdw419.github.io/glyphpress/map.html');
      expect(sitemap).toContain('https://tdw419.github.io/glyphpress/scorecard.html');

      const webmcp = JSON.parse(await readFile(path.join(outDir, 'webmcp.json'), 'utf8'));
      expect(webmcp.schema).toBe('glyphpress-webmcp/v1');
      expect(webmcp.tools.map((t: { name: string }) => t.name)).toContain('glyphpress_verify_vcc');

      const searchIdx = JSON.parse(
        await readFile(path.join(outDir, 'api/v1/search-index.json'), 'utf8'),
      );
      expect(searchIdx.length).toBeGreaterThan(10);
    } finally {
      await rm(outDir, { recursive: true, force: true });
    }
  });
});

describe('Importers (Markdown/OpenSpec + AI Conversations)', () => {
  it('imports frontmatter Markdown docs and JSONL/Markdown AI conversations cleanly', async () => {
    const dir = await mkdtemp(path.join(tmpdir(), 'glyphpress-import-'));
    try {
      const mdDir = path.join(dir, 'notes');
      await mkdir(mdDir, { recursive: true });
      await writeFile(
        path.join(mdDir, 'spec-alpha.md'),
        `---\ntitle: Spec Alpha\ntags: [openspec, geos]\ndate: 2026-12-26\n---\n\n# Spec Alpha\n\nDeterministic Hilbert layout.\n`,
      );

      const articles = await importMarkdownDirectory(mdDir, 'guides');
      expect(articles).toHaveLength(1);
      expect(articles[0]!.slug).toBe('spec-alpha');
      expect(articles[0]!.tags).toEqual(['openspec', 'geos']);

      const conv = parseConversationContent(
        `${JSON.stringify({ role: 'user', content: 'Build GlyphPress plugins' })}\n${JSON.stringify({ role: 'assistant', content: 'Done!' })}\n`,
        { fileName: 'session-01.jsonl', source: 'claude', category: 'guides' },
      );
      expect(conv.id).toBe('session-01');
      expect(conv.turns).toBe(2);
      expect(conv.source).toBe('claude');

      // End-to-end CLI import into a fresh starter project
      const siteDir = path.join(dir, 'site');
      expect(await runCli(['init', siteDir])).toBe(0);
      expect(
        await runCli(['import', 'markdown', mdDir, '--into', siteDir, '--category', 'guides']),
      ).toBe(0);
      const convFile = path.join(dir, 'hermes.jsonl');
      await writeFile(convFile, `${JSON.stringify({ role: 'user', content: 'Hello Hermes' })}\n`);
      expect(
        await runCli([
          'import',
          'conversations',
          convFile,
          '--into',
          siteDir,
          '--source',
          'hermes',
          '--category',
          'guides',
        ]),
      ).toBe(0);
      expect(await runCli(['validate', siteDir])).toBe(0);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});
