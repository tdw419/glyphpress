import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import type {
  Article,
  Category,
  CmsProject,
  CollectionRecord,
  CollectionSchema,
  Menu,
  ModuleBlock,
  SiteConfig,
} from '../core/types.ts';

async function readJsonFile<T>(filePath: string, fallback?: T): Promise<T> {
  try {
    const raw = await readFile(filePath, 'utf8');
    return JSON.parse(raw) as T;
  } catch (err) {
    if (fallback !== undefined && (err as NodeJS.ErrnoException).code === 'ENOENT') {
      return fallback;
    }
    throw new Error(`Failed to read JSON file ${filePath}: ${(err as Error).message}`);
  }
}

async function listJsonFiles(dirPath: string): Promise<string[]> {
  try {
    const entries = await readdir(dirPath, { withFileTypes: true });
    return entries
      .filter((e) => e.isFile() && e.name.endsWith('.json'))
      .map((e) => e.name)
      .sort();
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === 'ENOENT') {
      return [];
    }
    throw err;
  }
}

/**
 * Load a GlyphPress CMS project from a project root directory containing `content/`.
 */
export async function loadProject(projectRoot: string): Promise<CmsProject> {
  const contentDir = path.join(projectRoot, 'content');

  const [site, categories, menus, modules, articles] = await Promise.all([
    readJsonFile<SiteConfig>(path.join(contentDir, 'site.json')),
    readJsonFile<Category[]>(path.join(contentDir, 'categories.json'), []),
    readJsonFile<Menu[]>(path.join(contentDir, 'menus.json'), []),
    readJsonFile<ModuleBlock[]>(path.join(contentDir, 'modules.json'), []),
    readJsonFile<Article[]>(path.join(contentDir, 'articles.json'), []),
  ]);

  const schemasDir = path.join(contentDir, 'schemas');
  const schemaFiles = await listJsonFiles(schemasDir);
  const schemas: Record<string, CollectionSchema> = {};
  for (const file of schemaFiles) {
    const schema = await readJsonFile<CollectionSchema>(path.join(schemasDir, file));
    const name = schema.name || file.replace(/\.schema\.json$|\.json$/, '');
    schemas[name] = { ...schema, name };
  }

  const collectionsDir = path.join(contentDir, 'collections');
  const collectionFiles = await listJsonFiles(collectionsDir);
  const collections: Record<string, CollectionRecord[]> = {};
  for (const file of collectionFiles) {
    const name = file.replace(/\.json$/, '');
    collections[name] = await readJsonFile<CollectionRecord[]>(path.join(collectionsDir, file), []);
  }

  return {
    site,
    categories,
    menus,
    modules,
    articles,
    schemas,
    collections,
  };
}
