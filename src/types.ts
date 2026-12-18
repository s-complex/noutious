// Base types

export interface Entry {
	title: string;
	content: string;
	frontmatter: Record<string, any>;
	excerpt?: string;
	raw?: string;
}

export interface Surrounding {
	key: string;
	title: string;
}

/** @deprecated Use `Surrounding`. */
export type Surroundings = Surrounding;

/** @deprecated Use `Surrounding`. */
export type DocSurrounding = Surrounding;

// Configuration

export interface NoutiousConfig {
	baseDir: string;
	persist: boolean;
	draft: boolean;
	excerpt: string;
	timeZone: string;
	raw: boolean;
	collections?: CollectionDef<any>[];
}

export interface QueryOptions {
	where?: Record<string, any>;
	sort?: Record<string, 1 | -1>;
	limit?: number;
}

// Collections

export interface DeriveContext {
	config: NoutiousConfig;
	raw: string;
	excerpt: string;
	body: string;
	key: string;
	filePath: string;
}

export type IndexProvider<T extends Entry, TResult = unknown> = (
	entries: Record<string, T>,
	config: NoutiousConfig
) => TResult | Promise<TResult>;

export type IndexValidator = (value: unknown) => boolean;

export interface CollectionDef<T extends Entry = Entry> {
	name: string;
	version?: string;
	patterns: (config: NoutiousConfig) => string[];
	extraSources?: (config: NoutiousConfig) => string[];
	key: (absPath: string, config: NoutiousConfig) => string;
	derive?: (
		frontmatter: Record<string, any>,
		context: DeriveContext
	) => { fields: Omit<T, 'frontmatter'>; consumed: string[] };
	indexes?: Record<string, IndexProvider<T, unknown>>;
	indexValidators?: Record<string, IndexValidator>;
	lazyIndexes?: string[];
}

// Content types

export interface Post extends Entry {
	date?: string;
	categories?: string | string[];
	tags?: string | string[];
	surroundings?: { prev?: Surrounding; next?: Surrounding };
}

export interface PostsFilterOptions {
	sort?: { date?: 1 | -1 };
	includes?: Record<string, any>;
	limit?: number;
}

export interface Doc extends Entry {
	order?: number;
	surroundings?: { prev?: Surrounding; next?: Surrounding };
}

// Navigation

export interface DocsNavigationConfig {
	title?: string;
	order?: number;
}

export interface DocNavigationItem {
	title: string;
	path?: string;
	children?: DocNavigationItem[];
}

// Index and cache types

export interface SourceStamp {
	path: string;
	mtimeMs: number;
	size: number;
}

export interface MaterializedCollection<T = Entry> {
	entries: Record<string, T>;
	indexes: Record<string, unknown>;
	sources?: SourceStamp[];
	version?: string;
}

export interface Data {
	generator: string;
	schemaVersion: number;
	configHash: string;
	collections: Record<string, MaterializedCollection>;
}

// Noutious instance

interface BlogData {
	queryPosts: (options?: PostsFilterOptions) => Promise<Record<string, Post>>;
	queryCategories: () => Promise<string[]>;
	queryTags: () => Promise<string[]>;
	queryPost: (key: string, options?: Omit<PostsFilterOptions, 'limit'>) => Promise<Post>;
}

interface DocsData {
	queryPages: () => Promise<Record<string, Doc>>;
	queryPage: (key: string) => Promise<Doc>;
	queryNavigation: () => Promise<DocNavigationItem[]>;
}

export interface Noutious {
	blog: BlogData;
	docs: DocsData;
	query: <T extends Entry = Entry>(
		collection: string,
		options?: QueryOptions
	) => Promise<Record<string, T>>;
	queryEntry: <T extends Entry = Entry>(collection: string, key: string) => Promise<T>;
	index: (collection: string, name: string) => Promise<unknown>;
}
