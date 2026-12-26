import type { EmittedFile } from '../compiler/webEmitter.ts';
import type { CmsProject, PixelPageSpec } from '../core/types.ts';

export interface PluginContext {
  project: CmsProject;
  pixelSpec: PixelPageSpec;
  portalFileName: string;
  /** Normalized base URL without trailing slash (e.g. "https://tdw419.github.io/glyphpress"), or empty string. */
  baseUrl: string;
  /** Render a full HTML page sharing the site's topbar, menu, CSS, and head tags. */
  renderPage: (opts: { title: string; depthPrefix?: string; bodyHtml: string; extraScript?: string }) => string;
}

export interface GlyphPressPlugin {
  id: string;
  name: string;
  description: string;
  /** WordPress / Geometry OS plugin(s) that inspired this built-in plugin. */
  origin: string;
  emit(ctx: PluginContext): EmittedFile[];
  /** Optional HTML snippet injected into <head> on emitted pages (e.g. WebMCP script, RSS link). */
  headInject?(depthPrefix: string): string;
}
