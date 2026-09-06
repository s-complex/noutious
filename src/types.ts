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
	date: string;
	categories?: string | string[];
	tags?: string[];
	frontmatter: Record<string, any>;
	excerpt?: string;
	content: string;
	raw?: string;
	surroundings?: { prev?: Surroundings; next?: Surroundings };
}

export interface Surroundings {
	slug: string;
	title: string;
}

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
	surroundings?: { prev?: DocSurrounding; next?: DocSurrounding };
}

export interface DocSurrounding {
	key: string;
	title: string;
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
