# Noutious

A file-based content manage system, driven by Node.js. This project was inspired by [Hexo](https://github.com/hexojs/hexo) and [Nuxt Content](https://github.com/nuxt/content).

> [!IMPORTANT]
>
> This project may involve breaking changes before `v1.0.0`, please think **carefully** before using it in production.

## Quick Start

```shell
$ {npm / yarn / pnpm / bun} install noutious
```

Create an instance:

```typescript
import { createNoutious } from 'noutious';

const noutious = await createNoutious({
	baseDir: './', // where noutious works
	persist: false, // write a data.json cache in baseDir and reuse it between runs
	draft: false, // include blog/drafts
	excerpt: '<!-- more -->', // excerpt marker
	timeZone: 'Asia/Shanghai', // timezone for blog dates
	raw: false, // keep the original markdown in each entry
});
```

`createNoutious()` reads every collection once. Queries use that snapshot and do not touch the file system again.

## TypeScript

Noutious provides a dedicated `noutious/types` entry point for importing public TypeScript types.

Runtime APIs should be imported from `noutious`, while type definitions should be imported from `noutious/types`.

```ts
import { createNoutious } from 'noutious';

import type { NoutiousConfig, Post, Doc, Entry, Surrounding } from 'noutious/types';
```

The `noutious/types` entry point provides access to Noutious's public type definitions without importing runtime APIs.

## Built-in collections

### Blog

Files are read from `blog/posts/**/*.md`, plus `blog/drafts/**/*.md` when `draft` is on. The entry key is the file name.

```typescript
const posts = await noutious.blog.queryPosts({
	sort: { date: -1 }, // 1 ascending, -1 descending
	includes: { categories: 'Noutious' }, // equality or array membership
	limit: 5,
});

const post = await noutious.blog.queryPost('hello-world', { includes: { categories: 'Noutious' } });

const categories = await noutious.blog.queryCategories();
const tags = await noutious.blog.queryTags();
```

```ts
interface Post {
	title: string;
	date?: string; // ISO 8601, set from frontmatter date
	categories?: string | string[];
	tags?: string | string[];
	frontmatter: Record<string, any>;
	excerpt?: string;
	content: string;
	raw?: string; // only when raw: true
	surroundings?: { prev?: Surrounding; next?: Surrounding };
}
```

### Docs

Files are read from `docs/**/*.md`. The entry key is the path below `docs/` without `.md`, for example `guide/intro`. Navigation order comes from `navigation.yml` in each directory and the `order` field in frontmatter.

```typescript
const pages = await noutious.docs.queryPages();
const page = await noutious.docs.queryPage('guide/intro');
const navigation = await noutious.docs.queryNavigation();
```

```ts
interface Doc {
	title: string;
	order?: number;
	frontmatter: Record<string, any>;
	content: string;
	raw?: string;
	surroundings?: { prev?: Surrounding; next?: Surrounding };
}

interface Surrounding {
	key: string;
	title: string;
}
```

## Custom collections

Use `defineCollection()` and pass it to `createNoutious({ collections })`:

```typescript
import { basename } from 'node:path';
import { createNoutious, defineCollection } from 'noutious';

const notes = defineCollection({
	name: 'notes',
	patterns: (config) => [`${config.baseDir}/notes/**/*.md`],
	key: (absPath) => basename(absPath, '.md'),
	derive: (frontmatter, ctx) => ({
		fields: { title: frontmatter.title || basename(ctx.filePath, '.md'), content: ctx.body },
		consumed: ['title'],
	}),
	indexes: {
		byTag: (entries) => {
			const result: Record<string, string[]> = {};

			for (const [key, entry] of Object.entries(entries)) {
				for (const tag of entry.frontmatter.tags || []) {
					(result[tag] ??= []).push(key);
				}
			}

			return result;
		},
	},
	lazyIndexes: ['byTag'],
});

const noutious = await createNoutious({ baseDir: './', collections: [notes] });

const published = await noutious.query('notes', {
	where: { 'frontmatter.status': 'published' },
	sort: { 'frontmatter.order': -1 },
	limit: 10,
});

const note = await noutious.queryEntry('notes', 'hello');
const byTag = await noutious.index('notes', 'byTag');
```

Collection names must be unique. Using `blog` or `docs` as a custom name is an error, and two source files that resolve to the same key abort the collection at startup.

### Entry contract

Every entry has the same base shape. When `derive` is omitted, the defaults below are filled from the file; when it is provided, it must return at least `title` and `content`.

```ts
interface Entry {
	title: string; // falls back to the file name when using the default derive
	content: string; // markdown body
	frontmatter: Record<string, any>; // frontmatter keys not listed in `consumed`
	excerpt?: string;
	raw?: string; // only when raw: true
}
```

`derive` returns `{ fields, consumed }`:

- `fields` become the entry's top-level fields;
- `consumed` lists the frontmatter keys moved into `fields`. Everything else stays in `frontmatter`.

If `derive` is omitted, `title`, `content`, `excerpt` and `raw` are filled from the file, and only `title` is consumed.

Entries and indexes must be JSON serializable; they are written to `data.json` when `persist: true`.

### Query options

Blog query options:

- `queryPosts()` supports `sort`, `includes` and `limit`.
- `queryPost()` supports `sort` and `includes`, but not `limit`. It throws `NotFoundError` when the requested post does not exist or does not match the filters.
- Blog `includes` supports equality and array membership. It checks whether the entry's value equals the expected value or, when the entry value is an array, contains it.

Custom collection query options:

```ts
interface QueryOptions {
	where?: Record<string, any>;
	sort?: Record<string, 1 | -1>;
	limit?: number;
}
```

- `where` supports equality and, when the entry value is an array, membership. Keys use dot paths, e.g. `'frontmatter.status'`.
- `sort` compares the given dot-path fields in order; values that are missing sort last. It compares the raw values, so parse or convert them in `derive` when you need a different order. The blog façade parses dates itself.
- Frontmatter is parsed with js-yaml's `FAILSAFE_SCHEMA`, so numbers and dates arrive as strings. Convert them in `derive` when you need numeric ordering.
- A list query with no matches returns `{}`.
- `queryEntry()` throws the exported `NotFoundError` when the key does not exist.
- Results are shallow copies: top-level fields are fresh, but nested objects such as `frontmatter` are shared with the instance snapshot. Treat them as read-only.

### Indexes

Indexes are pure functions of the collection entries:

```ts
indexes: {
	byStatus: (entries, config) => { /* ... */ },
}
```

They are built when the instance is created. Names listed in `lazyIndexes` are skipped and built on the first `index()` call, then cached for the rest of the instance's lifetime. Lazy indexes are not written to `data.json`.

If an index reads extra files, list them in `extraSources` so the cache is invalidated when they change.

## Persistence

With `persist: true`, `data.json` is written to `baseDir` when the instance is created. It is a cache, not a source of truth:

- the cache is reused only when the generator (package name and version), `schemaVersion`, `configHash`, the collection `version`, and every source file's mtime and size still match;
- non-lazy index results are recomputed and compared with their cached values before the cache is reused;
- `configHash` covers `draft`, `excerpt`, `raw` and `timeZone`;
- bump the `version` field of a custom collection when you change its `derive` logic;
- writes go through a unique temporary file and `rename`, so readers never see a partial file. There is no cross-process lock; when two writers race, the last one wins. Transient filesystem errors during `rename` are retried with a limited backoff;
- if writing the cache fails, Noutious emits a warning and continues using the in-memory collections.

Delete `data.json` or change the config to force a rebuild.

## Breaking changes in 0.3

- `data.json` uses a new shape (`schemaVersion: 2`) and old files are ignored.
- `surroundings.prev` / `surroundings.next` use `key` instead of `slug`.
- `Post.date` is optional when frontmatter has no date.
- Missing blog posts and doc pages throw `NotFoundError`.
- `createNoutious()` materializes all collections at startup, so content errors surface there.

## Local Development

> Consider using the latest or previous version of Node.js.

1. Clone this repo;
2. Install Node.js;
3. Install pnpm (as package manager);
4. Install dependencies (by running `pnpm i`).

## License

[MIT](https://github.com/s-complex/noutious/blob/main/LICENSE)
