export type StratumColor = 'cyan' | 'purple' | 'green' | 'amber' | 'gray';

export interface BannedVocabularyRule {
  id: string;
  description: string;
  pattern: string;
  flags?: string;
}

export interface SitePolicies {
  bannedVocabulary?: BannedVocabularyRule[];
  requireValidCategoryRefs?: boolean;
}

export interface RepoTarget {
  owner: string;
  name: string;
  branch: string;
  contentDir?: string;
}

export type BuiltinPluginId = 'webmcp' | 'spatial-map' | 'scorecard' | 'search' | 'seo-feeds';

export interface SiteConfig {
  title: string;
  tagline: string;
  description: string;
  baseUrl?: string;
  plugins?: string[];
  repo?: RepoTarget;
  theme?: {
    accent?: string;
    mode?: 'dark' | 'light';
  };
  policies?: SitePolicies;
}

export interface Category {
  id: string;
  title: string;
  description?: string;
  stratum: StratumColor;
  icon?: string;
  order?: number;
}

export interface MenuItem {
  label: string;
  href: string;
  external?: boolean;
}

export interface Menu {
  id: string;
  title: string;
  items: MenuItem[];
}

export type ModulePosition = 'top' | 'main' | 'sidebar' | 'footer' | 'spatial-hud';
export type ModuleType = 'hero' | 'stats' | 'markdown' | 'giscus' | 'collection-grid';

export interface ModuleBlock {
  id: string;
  title: string;
  type: ModuleType;
  position: ModulePosition;
  enabled: boolean;
  config: Record<string, unknown>;
}

export interface Article {
  id: string;
  slug: string;
  title: string;
  category: string;
  summary: string;
  body: string;
  status: 'published' | 'draft';
  tags?: string[];
  updatedAt: string;
}

export type FieldType = 'string' | 'number' | 'integer' | 'boolean' | 'enum' | 'string[]';
export type FieldRole = 'title' | 'category' | 'weight' | 'badge' | 'body';

export interface CollectionFieldSchema {
  type: FieldType;
  label?: string;
  required?: boolean;
  min?: number;
  max?: number;
  minLength?: number;
  maxLength?: number;
  pattern?: string;
  values?: string[];
  role?: FieldRole;
}

export interface CollectionSchema {
  name: string;
  title: string;
  description?: string;
  idField: string;
  fields: Record<string, CollectionFieldSchema>;
}

export type CollectionRecord = Record<string, unknown>;

export interface CmsProject {
  site: SiteConfig;
  categories: Category[];
  menus: Menu[];
  modules: ModuleBlock[];
  articles: Article[];
  schemas: Record<string, CollectionSchema>;
  collections: Record<string, CollectionRecord[]>;
}

export interface ValidationIssue {
  severity: 'error' | 'warning';
  code: string;
  path: string;
  message: string;
}

export interface ValidationResult {
  valid: boolean;
  errors: ValidationIssue[];
  warnings: ValidationIssue[];
}

export interface PixelTileSpec {
  hilbertIndex: number;
  x: number;
  y: number;
  kind: 'category' | 'article' | 'module' | 'collection-item';
  collection?: string;
  id: string;
  title: string;
  category: string;
  stratum: StratumColor;
  rgba: [number, number, number, number];
  weight: number;
  href: string;
  sha256: string;
  meta?: Record<string, unknown>;
}

export interface PixelPageSpec {
  format: 'geos-pixel-page-spec/v1';
  generator: 'glyphpress';
  generatedAt: string;
  site: {
    title: string;
    tagline: string;
    repo?: RepoTarget;
  };
  grid: {
    hilbertOrder: number;
    side: number;
    capacity: number;
    usedTiles: number;
  };
  vcc: {
    manifestSha256: string;
    tileCount: number;
  };
  strata: Record<StratumColor, { count: number; baseRgba: [number, number, number, number] }>;
  tiles: PixelTileSpec[];
}
