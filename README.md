# GlyphPress

**Zero-server, Git-backed, dual-target CMS for GitHub Pages and Geometry OS.**

GlyphPress replaces traditional PHP/MySQL CMS stacks (like Joomla/WordPress) with a static compiler pipeline:

| CMS Job | Classic CMS | GlyphPress |
| :--- | :--- | :--- |
| **Database** | MySQL / Postgres | Git repo (`content/*.json`) |
| **Content Primitives** | Articles, Categories, Menus, Modules, Custom Fields | `articles.json`, `categories.json`, `menus.json`, `modules.json`, `schemas/*.schema.json` + `collections/*.json` |
| **Policy / Integrity Gate** | Server middleware | Pure-core `validateProject()` (schema rules + pluggable banned-vocabulary policies like GHOW's Two-Ledger Law) |
| **Admin UI** | PHP `/administrator` | Static `/admin/index.html` with live Hilbert preview + CORS-clean GitHub API Branch/PR publishing |
| **Delivery** | Dynamic HTML | **Dual-Target:** Static HTML + frozen `/api/v1/*.json` for GH Pages **+** `geos/pixel_page_spec.json` & `geos/site.glyph` for Geometry OS |

## Quick Start

```bash
# Install dev deps & run tests
npm install
npm test

# Validate & build the included Game to Help Our World (GHOW) example
npm run validate:ghow-demo
npm run build:ghow-demo

# Preview locally (Site + /admin/ + /api/v1/manifest.json + /geos/pixel_page_spec.json)
npm run preview:ghow-demo
```

## CLI Commands

```bash
glyphpress init <dir> [--template starter|ghow]
glyphpress validate [dir]
glyphpress build [dir] [--out dist] [--portal portal.html]
glyphpress preview [distDir] [--port 4173]
glyphpress import markdown <mdDir> --into <projectDir> --category <catId>
glyphpress import conversations <file> --into <projectDir> --source <claude|hermes|chatgpt|grok|lmstudio|markdown> --category <catId>
```

## Built-In Plugins (`site.json` → `"plugins": [...]`)

- **`webmcp`** (*from `geometry-os-webmcp`*) — emits `webmcp.json` + `assets/webmcp.js` registering site query & VCC tools via `navigator.modelContext`
- **`spatial-map`** (*from `geometry-os-map`*) — emits `map.html`, an interactive Hilbert-curve canvas with stratum filtering and tile VCC inspector
- **`scorecard`** (*from `geometry_os_scorecard.php` + `geometry_os_certification_page.php`*) — emits `scorecard.html` with Hilbert locality metrics and live Web Crypto SHA-256 verification
- **`search`** (*from WP Core Search + `research-document-cpt`*) — emits `api/v1/search-index.json` + `search.html` for instant zero-server full-text search
- **`seo-feeds`** (*from Yoast SEO + WP Feeds*) — emits `sitemap.xml`, `feed.xml` (RSS 2.0), and `robots.txt`

## Live Sites

- **GlyphPress Docs (dogfooded)**: https://tdw419.github.io/glyphpress/
- **The Game to Help Our World**: https://tdw419.github.io/the-game-to-help-our-world/

## Emitted Artifacts (`dist/`)

- `index.html`, `articles/<slug>.html`, `categories/<id>.html`, `collections/<name>.html` — static responsive web site
- `api/v1/*.json` & `api/v1/manifest.json` — frozen headless REST-style JSON API with SHA-256 checksums
- `geos/pixel_page_spec.json` — deterministic Hilbert-curve spatial tile layout (`d2xy`) with Geometry OS semantic strata RGBA colors & VCC SHA-256 manifest
- `geos/site.glyph` — Geometry OS Glyph Assembly spatial manifest stub
- `admin/index.html` & `admin/admin.js` — zero-server browser CMS editor supporting local draft export, GitHub Web Editor handoff, and direct Fine-grained PAT Branch+PR publishing
