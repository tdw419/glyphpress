import type { EmittedFile } from '../compiler/webEmitter.ts';
import type { GlyphPressPlugin, PluginContext } from './types.ts';

/**
 * Interactive Spatial Map Explorer plugin — inspired by `geometry-os-map`.
 * Emits `map.html` with a clickable, filterable Hilbert-curve canvas and live tile HUD
 * inspecting coordinates, semantic stratum, weight, VCC SHA-256, and content links.
 */
export const spatialMapPlugin: GlyphPressPlugin = {
  id: 'spatial-map',
  name: 'Interactive Hilbert Spatial Map',
  description: 'Interactive Geometry OS Hilbert tile explorer with curve overlay, stratum filters, and VCC inspector.',
  origin: 'geometry-os-map',
  emit(ctx: PluginContext): EmittedFile[] {
    const specPayload = JSON.stringify(ctx.pixelSpec).replaceAll('</', '<\\/');

    const bodyHtml = `<section class="panel">
      <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:baseline;gap:0.75rem">
        <div>
          <h1 style="margin:0 0 0.25rem">Geometry OS Spatial Map Explorer</h1>
          <p style="margin:0;color:var(--muted)">Every category, article, module, and collection item mapped onto a locality-preserving Hilbert curve.</p>
        </div>
        <div style="display:flex;gap:0.5rem;flex-wrap:wrap">
          <label style="display:inline-flex;align-items:center;gap:0.35rem;font-size:0.85rem;color:var(--muted)">
            <input id="toggle-curve" type="checkbox" checked> Show Hilbert path
          </label>
          <select id="stratum-filter" style="background:rgba(15,23,42,0.9);color:var(--text);border:1px solid var(--panel-border);border-radius:0.5rem;padding:0.35rem 0.6rem">
            <option value="">All strata</option>
            <option value="cyan">cyan</option>
            <option value="purple">purple</option>
            <option value="green">green</option>
            <option value="amber">amber</option>
            <option value="gray">gray</option>
          </select>
        </div>
      </div>

      <div class="dual-grid" style="margin-top:1.25rem">
        <div style="display:flex;flex-direction:column;align-items:center;gap:0.75rem">
          <canvas id="spatial-explorer" width="512" height="512" style="width:100%;max-width:512px;aspect-ratio:1;background:#050508;border:1px solid var(--panel-border);border-radius:0.85rem;cursor:crosshair"></canvas>
          <div class="mono">grid=${ctx.pixelSpec.grid.side}&times;${ctx.pixelSpec.grid.side} &middot; order=${ctx.pixelSpec.grid.hilbertOrder} &middot; tiles=${ctx.pixelSpec.grid.usedTiles}/${ctx.pixelSpec.grid.capacity}</div>
        </div>
        <div class="panel" style="margin:0;background:rgba(5,10,20,0.85)">
          <h2 style="margin-top:0">Tile Inspector</h2>
          <div id="tile-hud" style="font-size:0.9rem;color:var(--muted)">Click or hover any colored tile on the Hilbert grid to inspect its coordinates, stratum, and VCC SHA-256 hash.</div>
        </div>
      </div>
    </section>
    <script id="geos-spec-data" type="application/json">${specPayload}</script>`;

    const extraScript = `<script>
    (function(){
      const spec = JSON.parse(document.getElementById('geos-spec-data').textContent);
      const canvas = document.getElementById('spatial-explorer');
      const ctx = canvas.getContext('2d');
      const hud = document.getElementById('tile-hud');
      const toggleCurve = document.getElementById('toggle-curve');
      const stratumFilter = document.getElementById('stratum-filter');
      const side = spec.grid.side;
      const cell = canvas.width / side;
      let selected = spec.tiles[0] || null;

      function esc(s) {
        return String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
      }

      function renderHud(t) {
        if (!t) return;
        hud.innerHTML =
          '<div style="display:grid;gap:0.45rem">' +
            '<strong style="font-size:1.05rem;color:var(--text)">' + esc(t.title) + '</strong>' +
            '<div><span class="badge">' + esc(t.kind) + '</span> <span class="badge">' + esc(t.stratum) + '</span>' +
              (t.collection ? ' <span class="badge">' + esc(t.collection) + '</span>' : '') + '</div>' +
            '<div class="mono">hilbertIndex=' + t.hilbertIndex + ' &middot; coord=(' + t.x + ', ' + t.y + ')</div>' +
            '<div class="mono">weight=' + t.weight + ' &middot; rgba=[' + t.rgba.join(', ') + ']</div>' +
            '<div class="mono" style="word-break:break-all">sha256=' + esc(t.sha256) + '</div>' +
            '<div style="margin-top:0.4rem"><a href="./' + esc(t.href) + '">Open content page &rarr;</a></div>' +
          '</div>';
      }

      function draw() {
        const filter = stratumFilter.value;
        ctx.fillStyle = '#050508';
        ctx.fillRect(0, 0, canvas.width, canvas.height);

        // Faint grid lines
        ctx.strokeStyle = 'rgba(148,163,184,0.12)';
        ctx.lineWidth = 1;
        for (let i = 0; i <= side; i++) {
          ctx.beginPath(); ctx.moveTo(i * cell, 0); ctx.lineTo(i * cell, canvas.height); ctx.stroke();
          ctx.beginPath(); ctx.moveTo(0, i * cell); ctx.lineTo(canvas.width, i * cell); ctx.stroke();
        }

        // Tiles
        for (const t of spec.tiles) {
          const dim = filter && t.stratum !== filter;
          const alpha = dim ? 0.16 : 0.92;
          ctx.fillStyle = 'rgba(' + t.rgba[0] + ',' + t.rgba[1] + ',' + t.rgba[2] + ',' + alpha + ')';
          const pad = Math.max(2, cell * 0.08);
          ctx.fillRect(t.x * cell + pad, t.y * cell + pad, cell - pad * 2, cell - pad * 2);

          if (selected && selected.hilbertIndex === t.hilbertIndex) {
            ctx.strokeStyle = '#ffffff';
            ctx.lineWidth = 3;
            ctx.strokeRect(t.x * cell + pad, t.y * cell + pad, cell - pad * 2, cell - pad * 2);
          }
        }

        // Hilbert curve path overlay
        if (toggleCurve.checked && spec.tiles.length > 1) {
          ctx.strokeStyle = 'rgba(255,255,255,0.45)';
          ctx.lineWidth = 2;
          ctx.beginPath();
          spec.tiles.forEach((t, idx) => {
            const cx = (t.x + 0.5) * cell;
            const cy = (t.y + 0.5) * cell;
            if (idx === 0) ctx.moveTo(cx, cy); else ctx.lineTo(cx, cy);
          });
          ctx.stroke();
        }
      }

      function pickTile(ev) {
        const rect = canvas.getBoundingClientRect();
        const gx = Math.floor(((ev.clientX - rect.left) / rect.width) * side);
        const gy = Math.floor(((ev.clientY - rect.top) / rect.height) * side);
        return spec.tiles.find((t) => t.x === gx && t.y === gy) || null;
      }

      canvas.addEventListener('click', (ev) => {
        const t = pickTile(ev);
        if (t) { selected = t; renderHud(t); draw(); }
      });
      canvas.addEventListener('mousemove', (ev) => {
        const t = pickTile(ev);
        if (t && (!selected || selected.hilbertIndex !== t.hilbertIndex)) {
          selected = t; renderHud(t); draw();
        }
      });
      toggleCurve.addEventListener('change', draw);
      stratumFilter.addEventListener('change', draw);

      if (selected) renderHud(selected);
      draw();
    })();
    </script>`;

    return [
      {
        relativePath: 'map.html',
        content: ctx.renderPage({
          title: 'Spatial Map',
          depthPrefix: './',
          bodyHtml,
          extraScript,
        }),
      },
    ];
  },
};
