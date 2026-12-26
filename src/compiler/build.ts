import { createHash } from 'node:crypto';
import { mkdir, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import type { PixelPageSpec, ValidationResult } from '../core/types.ts';
import { validateProject } from '../core/validator.ts';
import { emitAdminFiles } from './adminEmitter.ts';
import { buildGlyphManifest, buildPixelPageSpec } from './geosEmitter.ts';
import { loadProject } from './loader.ts';
import { emitWebFiles, renderLayoutHtml, type EmittedFile } from './webEmitter.ts';
import { resolvePlugins, type GlyphPressPlugin } from '../plugins/index.ts';

export interface BuildOptions {
  projectRoot: string;
  outDir: string;
  clean?: boolean;
  generatedAt?: string;
  /** Output path for the CMS portal page (defaults to "index.html"; set e.g. "portal.html" when a host app owns index.html). */
  portalFileName?: string;
  /** Extra host-app files to emit into outDir and include in api/v1/manifest.json checksums. */
  extraFiles?: EmittedFile[];
  /** Additional custom plugins to execute alongside those listed in site.json. */
  plugins?: GlyphPressPlugin[];
}

export interface BuildReport {
  outDir: string;
  validation: ValidationResult;
  fileCount: number;
  files: string[];
  pixelSpec: PixelPageSpec;
  manifestSha256: string;
}

function sha256(content: string): string {
  return createHash('sha256').update(content, 'utf8').digest('hex');
}

/**
 * Full dual-target build pipeline:
 * 1. Load content/
 * 2. Validate schemas + Content Policies (fails hard on errors)
 * 3. Emit Geometry OS pixel_page_spec.json + site.glyph
 * 4. Emit GitHub Pages static HTML + frozen /api/v1/* JSON API
 * 5. Emit Static Browser Admin (/admin)
 * 6. Emit /api/v1/manifest.json with SHA-256 checksums of all artifacts
 */
export async function buildSite(options: BuildOptions): Promise<BuildReport> {
  const project = await loadProject(options.projectRoot);
  const validation = validateProject(project);
  if (!validation.valid) {
    const summary = validation.errors.map((e) => `  [${e.code}] ${e.path}: ${e.message}`).join('\n');
    throw new Error(`GlyphPress validation failed (${validation.errors.length} error(s)):\n${summary}`);
  }

  const portalFileName = options.portalFileName?.replace(/^\/+/, '') || 'index.html';
  const pixelSpec = buildPixelPageSpec(project, options.generatedAt, portalFileName);
  const glyphManifest = buildGlyphManifest(pixelSpec);

  const activePlugins = [
    ...resolvePlugins(project.site.plugins),
    ...(options.plugins ?? []),
  ];
  const extraHeadForDepth = (depthPrefix: string): string =>
    activePlugins
      .map((p) => p.headInject?.(depthPrefix) ?? '')
      .filter(Boolean)
      .join('\n  ');

  const fileMap = new Map<string, EmittedFile>();
  const register = (file: EmittedFile) => {
    fileMap.set(file.relativePath, file);
  };

  for (const f of emitWebFiles(project, pixelSpec, { portalFileName, extraHeadForDepth })) register(f);
  for (const f of emitAdminFiles(project)) register(f);
  register({ relativePath: 'geos/pixel_page_spec.json', content: JSON.stringify(pixelSpec, null, 2) + '\n' });
  register({ relativePath: 'geos/site.glyph', content: glyphManifest });
  register({ relativePath: '.nojekyll', content: '' });

  const baseUrl = (project.site.baseUrl ?? '').replace(/\/+$/, '');
  for (const plugin of activePlugins) {
    const emitted = plugin.emit({
      project,
      pixelSpec,
      portalFileName,
      baseUrl,
      renderPage: (opts) =>
        renderLayoutHtml({
          project,
          title: opts.title,
          depthPrefix: opts.depthPrefix ?? './',
          bodyHtml: opts.bodyHtml,
          extraScript: opts.extraScript,
          extraHead: extraHeadForDepth(opts.depthPrefix ?? './'),
        }),
    });
    for (const f of emitted) register(f);
  }

  for (const f of options.extraFiles ?? []) register(f);

  const allFiles = [...fileMap.values()];

  // Deterministic checksum manifest for every emitted file
  const checksums: Record<string, { sha256: string; bytes: number }> = {};
  for (const f of [...allFiles].sort((a, b) => a.relativePath.localeCompare(b.relativePath))) {
    checksums[f.relativePath] = {
      sha256: sha256(f.content),
      bytes: Buffer.byteLength(f.content, 'utf8'),
    };
  }

  const manifestObj = {
    generator: 'glyphpress',
    version: '0.1.0',
    generatedAt: pixelSpec.generatedAt,
    siteTitle: project.site.title,
    vcc: pixelSpec.vcc,
    files: checksums,
  };
  const manifestJson = JSON.stringify(manifestObj, null, 2) + '\n';
  allFiles.push({ relativePath: 'api/v1/manifest.json', content: manifestJson });

  const outDir = path.resolve(options.outDir);
  if (options.clean !== false) {
    await rm(outDir, { recursive: true, force: true });
  }
  await mkdir(outDir, { recursive: true });

  for (const file of allFiles) {
    const abs = path.join(outDir, file.relativePath);
    await mkdir(path.dirname(abs), { recursive: true });
    await writeFile(abs, file.content, 'utf8');
  }

  return {
    outDir,
    validation,
    fileCount: allFiles.length,
    files: allFiles.map((f) => f.relativePath).sort(),
    pixelSpec,
    manifestSha256: pixelSpec.vcc.manifestSha256,
  };
}
