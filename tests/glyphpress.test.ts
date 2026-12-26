import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { runCli } from '../src/cli.ts';
import { buildSite } from '../src/compiler/build.ts';
import { loadProject } from '../src/compiler/loader.ts';
import { d2xy, minHilbertOrder, stratumToRgba, xy2d } from '../src/core/hilbert.ts';
import { renderMarkdown } from '../src/core/markdown.ts';
import { validateProject } from '../src/core/validator.ts';

const GHOW_EXAMPLE = path.resolve(import.meta.dirname, '../examples/ghow');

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
