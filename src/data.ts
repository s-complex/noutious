import { transformBlogPosts, transformBlogTaxonomies, transformDocs, transformDocsNavigation } from './utils/transform';
import type { Doc, DocNavigationItem, Post } from './types';
import { scan } from './utils/scan';
import { processConfig } from './utils/config';
import { persistData } from './persist';

export async function queryBlogData(
	queryType: 'posts' | 'categories' | 'tags'
): Promise<Record<string, Post> | string[]> {
	const persist = await persistData.read();
	const fileList = await scan('blog');
	const config = processConfig();

	const taxonomies = transformBlogTaxonomies(fileList);

	switch (queryType) {
		case 'posts': {
			if (persist && persist.blog.posts && Object.keys(persist.blog.posts).length > 0) {
				return persist.blog.posts;
			}

			return await transformBlogPosts(fileList, config.timeZone);
		}

		case 'categories': {
			if (persist && Array.isArray(persist.blog.categories) && persist.blog.categories.length > 0) {
				return persist.blog.categories;
			}

			return (await taxonomies).categories;
		}

		case 'tags': {
			if (persist && Array.isArray(persist.blog.tags) && persist.blog.tags.length > 0) {
				return persist.blog.tags;
			}

			return (await taxonomies).tags;
		}
	}
}

export async function queryDocsData(
	queryType: 'pages' | 'navigation'
): Promise<Record<string, Doc> | DocNavigationItem[]> {
    const persist = await persistData.read();

    switch (queryType) {
        case 'pages': {
            if (persist?.docs?.pages) {
                return persist.docs.pages;
            }

            const fileList = await scan('docs');
            return transformDocs(fileList);
        }

        case 'navigation': {
            if (persist?.docs?.navigation) {
                return persist.docs.navigation;
            }

            const fileList = await scan('docs');
            const pages = await transformDocs(fileList);

            return transformDocsNavigation(pages);
        }
    }
}