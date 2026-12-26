import { escapeHtml } from '../core/markdown.ts';
import type { EmittedFile } from '../compiler/webEmitter.ts';
import type { GlyphPressPlugin, PluginContext } from './types.ts';

/**
 * Operational Scorecard & VCC Integrity plugin —
 * inspired by `geometry_os_scorecard.php`, `geometry_os_certification_page.php`, and `ctrm-fact-sheets`.
 * Emits `scorecard.html` with Hilbert locality metrics, active policy gates, and a live
 * browser Web Crypto SHA-256 verification button.
 */
export const scorecardPlugin: GlyphPressPlugin = {
  id: 'scorecard',
  name: 'VCC & Operational Health Scorecard',
  description: 'Displays Hilbert locality metrics, active policy rules, and live browser SHA-256 VCC verification.',
  origin: 'geometry_os_scorecard.php + geometry_os_certification_page.php + ctrm-fact-sheets',
  emit(ctx: PluginContext): EmittedFile[] {
    const tiles = ctx.pixelSpec.tiles;
    let unitSteps = 0;
    const totalSteps = Math.max(0, tiles.length - 1);
    for (let i = 1; i < tiles.length; i++) {
      const a = tiles[i - 1]!;
      const b = tiles[i]!;
      if (Math.abs(a.x - b.x) + Math.abs(a.y - b.y) === 1) unitSteps++;
    }
    const localityPct = totalSteps === 0 ? 100 : Math.round((unitSteps / totalSteps) * 100);
    const fillPct = Math.round((ctx.pixelSpec.grid.usedTiles / ctx.pixelSpec.grid.capacity) * 100);
    const policies = ctx.project.site.policies?.bannedVocabulary ?? [];
    const enabledPlugins = ctx.project.site.plugins ?? [];

    const strataRows = Object.entries(ctx.pixelSpec.strata)
      .map(
        ([name, info]) =>
          `<tr><td><span class="badge">${escapeHtml(name)}</span></td><td>${info.count}</td><td class="mono">rgba(${info.baseRgba.join(', ')})</td></tr>`,
      )
      .join('\n');

    const policyRows =
      policies.length > 0
        ? policies
            .map(
              (p) =>
                `<li><strong>${escapeHtml(p.id)}</strong>: ${escapeHtml(p.description)} <span class="mono">/${escapeHtml(p.pattern)}/${escapeHtml(p.flags ?? 'i')}</span></li>`,
            )
            .join('\n')
        : '<li style="color:var(--muted)">No custom banned-vocabulary rules configured.</li>';

    const bodyHtml = `<section class="panel">
      <h1>VCC &amp; Operational Health Scorecard</h1>
      <p style="color:var(--muted)">Deterministic compile-time health &amp; Visual Consistency Contract verification for <strong>${escapeHtml(ctx.project.site.title)}</strong>.</p>

      <div class="stats-grid" style="margin-top:1rem">
        <div class="stat-card"><div class="num">${localityPct}%</div><div class="lbl">Hilbert Locality</div></div>
        <div class="stat-card"><div class="num">${fillPct}%</div><div class="lbl">Grid Fill (${ctx.pixelSpec.grid.usedTiles}/${ctx.pixelSpec.grid.capacity})</div></div>
        <div class="stat-card"><div class="num">${policies.length}</div><div class="lbl">Active Policies</div></div>
        <div class="stat-card"><div class="num">${enabledPlugins.length}</div><div class="lbl">Enabled Plugins</div></div>
      </div>

      <div class="panel" style="background:rgba(5,10,20,0.8)">
        <h2>Live Browser Cryptographic VCC Check</h2>
        <p class="mono" style="word-break:break-all">Expected VCC Manifest SHA-256: ${escapeHtml(ctx.pixelSpec.vcc.manifestSha256)}</p>
        <button id="btn-verify-vcc" style="background:rgba(52,211,153,0.18);color:#d1fae5;border:1px solid var(--green);border-radius:0.55rem;padding:0.55rem 1rem;font-weight:600;cursor:pointer">
          Verify Artifacts with Web Crypto SHA-256
        </button>
        <div id="vcc-live-result" class="mono" style="margin-top:0.85rem;white-space:pre-wrap"></div>
      </div>

      <div class="dual-grid">
        <div class="panel" style="margin:0">
          <h2>Semantic Strata Balance</h2>
          <table style="width:100%;border-collapse:collapse;font-size:0.9rem">
            <thead><tr style="text-align:left;color:var(--muted)"><th>Stratum</th><th>Tiles</th><th>Base RGBA</th></tr></thead>
            <tbody>${strataRows}</tbody>
          </table>
        </div>
        <div class="panel" style="margin:0">
          <h2>Active Policy Gates</h2>
          <ul style="padding-left:1.1rem;margin:0">${policyRows}</ul>
          <h3 style="margin-top:1.2rem;font-size:0.95rem">Active Plugins</h3>
          <div style="display:flex;flex-wrap:wrap;gap:0.4rem">${enabledPlugins.map((id) => `<span class="badge">${escapeHtml(id)}</span>`).join('') || '<span class="mono">none</span>'}</div>
        </div>
      </div>
    </section>`;

    const extraScript = `<script>
    (function(){
      async function sha256Hex(buf) {
        const digest = await crypto.subtle.digest('SHA-256', buf);
        return Array.from(new Uint8Array(digest)).map((b) => b.toString(16).padStart(2, '0')).join('');
      }
      document.getElementById('btn-verify-vcc').addEventListener('click', async () => {
        const out = document.getElementById('vcc-live-result');
        out.textContent = 'Fetching api/v1/manifest.json and hashing live artifacts...';
        try {
          const manifest = await (await fetch('./api/v1/manifest.json')).json();
          const targets = ['geos/pixel_page_spec.json', 'geos/site.glyph', 'api/v1/site.json', 'api/v1/articles.json'];
          const lines = [];
          let passed = 0;
          for (const rel of targets) {
            const expected = manifest.files[rel]?.sha256;
            if (!expected) continue;
            const res = await fetch('./' + rel);
            const buf = await res.arrayBuffer();
            const actual = await sha256Hex(buf);
            const ok = actual === expected;
            if (ok) passed++;
            lines.push((ok ? 'PASS ' : 'FAIL ') + rel + ' (' + actual.slice(0, 16) + '...)');
          }
          out.textContent = 'Verified ' + passed + '/' + lines.length + ' artifacts:\\n' + lines.join('\\n');
        } catch (err) {
          out.textContent = 'Verification error: ' + err.message;
        }
      });
    })();
    </script>`;

    return [
      {
        relativePath: 'scorecard.html',
        content: ctx.renderPage({
          title: 'VCC Scorecard',
          depthPrefix: './',
          bodyHtml,
          extraScript,
        }),
      },
    ];
  },
};
