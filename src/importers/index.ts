import { readdir, readFile, stat, writeFile, mkdir } from 'node:fs/promises';
import path from 'node:path';
import type { Article, CollectionRecord, CollectionSchema } from '../core/types.ts';

function slugify(input: string): string {
  return input
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64) || 'untitled';
}

/**
 * Parse simple YAML-like frontmatter (`--- ... ---`) at the top of a Markdown file.
 */
export function parseMarkdownDocument(raw: string, fallbackName: string): {
  title: string;
  slug: string;
  summary: string;
  tags: string[];
  updatedAt: string;
  body: string;
} {
  let body = raw.replace(/\r\n/g, '\n');
  const meta: Record<string, string> = {};

  if (body.startsWith('---\n')) {
    const end = body.indexOf('\n---\n', 4);
    if (end > 0) {
      const fm = body.slice(4, end);
      for (const line of fm.split('\n')) {
        const idx = line.indexOf(':');
        if (idx > 0) {
          const k = line.slice(0, idx).trim().toLowerCase();
          const v = line.slice(idx + 1).trim().replace(/^["']|["']$/g, '');
          meta[k] = v;
        }
      }
      body = body.slice(end + 5).trimStart();
    }
  }

  const h1Match = body.match(/^#\s+(.+)$/m);
  const title = meta.title || h1Match?.[1]?.trim() || fallbackName;
  const slug = slugify(meta.slug || title || fallbackName);
  const firstPara =
    body
      .split(/\n\s*\n/)
      .map((p) => p.trim())
      .find((p) => p && !p.startsWith('#') && !p.startsWith('```')) ?? title;
  const summary = (meta.summary || meta.description || firstPara).replace(/\s+/g, ' ').slice(0, 180);
  const tags = meta.tags
    ? meta.tags
        .replace(/^\[|\]$/g, '')
        .split(',')
        .map((t) => t.trim().replace(/^["']|["']$/g, ''))
        .filter(Boolean)
    : [];
  const updatedAt = meta.date || meta.updatedat || new Date().toISOString().slice(0, 10);

  return { title, slug, summary, tags, updatedAt, body: body.trim() };
}

/**
 * Import a directory of Markdown / OpenSpec / Research files into GlyphPress Article records.
 * Unifies the WordPress `openspec-importer`, `research-document-cpt`, and `research-import-admin` plugins.
 */
export async function importMarkdownDirectory(
  sourceDir: string,
  category: string,
): Promise<Article[]> {
  const absDir = path.resolve(sourceDir);
  const entries = (await readdir(absDir)).sort();
  const articles: Article[] = [];

  for (const name of entries) {
    if (!name.endsWith('.md')) continue;
    const full = path.join(absDir, name);
    const info = await stat(full);
    if (!info.isFile()) continue;

    const raw = await readFile(full, 'utf8');
    const stem = name.replace(/\.md$/i, '');
    const parsed = parseMarkdownDocument(raw, stem);
    articles.push({
      id: parsed.slug,
      slug: parsed.slug,
      title: parsed.title,
      category,
      summary: parsed.summary,
      body: parsed.body,
      status: 'published',
      tags: parsed.tags,
      updatedAt: parsed.updatedAt,
    });
  }

  return articles;
}

export const CONVERSATIONS_SCHEMA: CollectionSchema = {
  name: 'conversations',
  title: 'AI Conversations Archive',
  description: 'Imported Claude, Hermes, ChatGPT, Grok, and LM Studio sessions.',
  idField: 'id',
  fields: {
    id: { type: 'string', label: 'Session ID', required: true, pattern: '^[a-z0-9-]+$' },
    title: { type: 'string', label: 'Title', required: true, role: 'title', minLength: 2 },
    source: {
      type: 'enum',
      label: 'Source',
      required: true,
      role: 'badge',
      values: ['claude', 'hermes', 'chatgpt', 'grok', 'lmstudio', 'markdown'],
    },
    turns: { type: 'integer', label: 'Turns', required: true, role: 'weight', min: 1, max: 10000 },
    date: { type: 'string', label: 'Date', required: true },
    category: { type: 'string', label: 'Category', required: true, role: 'category' },
    summary: { type: 'string', label: 'Summary', required: false, role: 'body' },
  },
};

/**
 * Parse a JSONL (Claude Code / Hermes) or Markdown (ChatGPT / Grok / Claude Web) conversation file
 * into a canonical GlyphPress `conversations` collection record.
 * Unifies 6 separate WordPress conversation plugins into a single zero-dep importer.
 */
export function parseConversationContent(
  raw: string,
  opts: {
    fileName: string;
    source: 'claude' | 'hermes' | 'chatgpt' | 'grok' | 'lmstudio' | 'markdown';
    category: string;
  },
): CollectionRecord {
  const stem = opts.fileName.replace(/\.(jsonl|md|json)$/i, '');
  const id = slugify(stem);
  const today = new Date().toISOString().slice(0, 10);

  if (opts.fileName.endsWith('.jsonl')) {
    const lines = raw
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    const messages: { role: string; text: string }[] = [];
    for (const line of lines) {
      try {
        const obj = JSON.parse(line) as Record<string, unknown>;
        const role = String(obj.role ?? obj.type ?? 'message');
        const content =
          typeof obj.content === 'string'
            ? obj.content
            : typeof obj.text === 'string'
              ? obj.text
              : typeof obj.message === 'object' && obj.message !== null
                ? String((obj.message as Record<string, unknown>).content ?? '')
                : '';
        if (content.trim()) messages.push({ role, text: content.trim() });
      } catch {
        // Ignore malformed JSONL lines
      }
    }
    const firstUser = messages.find((m) => m.role === 'user') ?? messages[0];
    const title = (firstUser?.text.split('\n')[0] || stem).slice(0, 90);
    const summary = `${messages.length} turn(s) imported from ${opts.source} JSONL (${opts.fileName}).`;
    return {
      id,
      title,
      source: opts.source,
      turns: Math.max(1, messages.length),
      date: today,
      category: opts.category,
      summary,
    };
  }

  // Markdown conversation export
  const parsed = parseMarkdownDocument(raw, stem);
  const turnMatches = raw.match(/^(?:##?\s+(?:User|Assistant|Human|Claude|Grok|ChatGPT)|(?:\*\*)?(?:User|Assistant):)/gim);
  const turns = Math.max(1, turnMatches?.length ?? 1);
  return {
    id,
    title: parsed.title.slice(0, 90),
    source: opts.source,
    turns,
    date: parsed.updatedAt,
    category: opts.category,
    summary: parsed.summary,
  };
}

/**
 * Merge imported articles into `<projectRoot>/content/articles.json` (deduplicating by id).
 */
export async function mergeArticlesIntoProject(projectRoot: string, incoming: Article[]): Promise<number> {
  const articlesPath = path.join(path.resolve(projectRoot), 'content/articles.json');
  let existing: Article[] = [];
  try {
    existing = JSON.parse(await readFile(articlesPath, 'utf8')) as Article[];
  } catch {
    existing = [];
  }
  const byId = new Map(existing.map((a) => [a.id, a]));
  for (const art of incoming) byId.set(art.id, art);
  await mkdir(path.dirname(articlesPath), { recursive: true });
  await writeFile(articlesPath, JSON.stringify([...byId.values()], null, 2) + '\n', 'utf8');
  return incoming.length;
}

/**
 * Merge imported conversation records into `<projectRoot>/content/collections/conversations.json`
 * and ensure `content/schemas/conversations.schema.json` exists.
 */
export async function mergeConversationsIntoProject(
  projectRoot: string,
  incoming: CollectionRecord[],
): Promise<number> {
  const root = path.resolve(projectRoot);
  const schemaPath = path.join(root, 'content/schemas/conversations.schema.json');
  const colPath = path.join(root, 'content/collections/conversations.json');

  await mkdir(path.dirname(schemaPath), { recursive: true });
  await mkdir(path.dirname(colPath), { recursive: true });

  try {
    await stat(schemaPath);
  } catch {
    await writeFile(schemaPath, JSON.stringify(CONVERSATIONS_SCHEMA, null, 2) + '\n', 'utf8');
  }

  let existing: CollectionRecord[] = [];
  try {
    existing = JSON.parse(await readFile(colPath, 'utf8')) as CollectionRecord[];
  } catch {
    existing = [];
  }
  const byId = new Map(existing.map((r) => [String(r.id), r]));
  for (const rec of incoming) byId.set(String(rec.id), rec);
  await writeFile(colPath, JSON.stringify([...byId.values()], null, 2) + '\n', 'utf8');
  return incoming.length;
}
