export interface NoutiousConfig {
	baseDir: string;
	persist: boolean;
	draft: boolean;
	excerpt: string;
	timeZone: string;
	raw: boolean;
}

export interface Post {
	title: string;
	date?: string;
	categories?: string | string[];
	tags?: string[];
	frontmatter: Record<string, any>;
	excerpt?: string;
	content: string;
	raw?: string;
	surroundings?: { prev?: Surrounding; next?: Surrounding };
}

export interface Surrounding {
	key: string;
	title: string;
}

/** @deprecated Use `Surrounding`. */
export type Surroundings = Surrounding;

/** @deprecated Use `Surrounding`. */
export type DocSurrounding = Surrounding;

export interface PostsFilterOptions {
	sort?: { date?: 1 | -1 };
	includes?: Record<string, any>;
	limit?: number;
}

export interface Doc {
	title: string;
	order?: number;
	frontmatter: Record<string, any>;
	content: string;
	raw?: string;
	surroundings?: { prev?: Surrounding; next?: Surrounding };
}

export interface DocsNavigationConfig {
	title?: string;
	order?: number;
}

export interface DocNavigationItem {
	title: string;
	path?: string;
	children?: DocNavigationItem[];
}

export interface Data {
	generator: string;
	blog: { posts: Record<string, Post>; categories: string[]; tags: string[] };
	docs: { pages: Record<string, Doc>; navigation: DocNavigationItem[] };
}

export interface Entry {
	title: string;
	content: string;
	frontmatter: Record<string, any>;
	excerpt?: string;
	raw?: string;
}

export interface DeriveContext {
	config: NoutiousConfig;
	raw: string;
	excerpt: string;
	body: string;
	key: string;
	filePath: string;
}

export type IndexProvider<T> = (entries: Record<string, T>, config: NoutiousConfig) => unknown;

export interface CollectionDef<T extends Entry = Entry> {
	name: string;
	patterns: (config: NoutiousConfig) => string[];
	key: (absPath: string, config: NoutiousConfig) => string;
	derive?: (
		frontmatter: Record<string, any>,
		context: DeriveContext
	) => { fields: Omit<T, 'frontmatter'>; consumed: string[] };
	indexes?: Record<string, IndexProvider<T>>;
	order?: (a: T, b: T) => number;
	fromCache?: (data: Data) => MaterializedCollection<T> | undefined;
}

export interface MaterializedCollection<T = Entry> {
	entries: Record<string, T>;
	indexes: Record<string, unknown>;
}
