import { glob } from 'tinyglobby';
import { processConfig } from './config';

export async function scan(scanType: 'blog' | 'docs'): Promise<string[]> {
	const config = processConfig();

	switch (scanType) {
		case 'blog': {
			const filesToScan = [`${config.baseDir}/blog/posts/**/*.md`];
			if (config.draft) {
				filesToScan.push(`${config.baseDir}/blog/drafts/**/*.md`);
			}
			return await glob(filesToScan, { absolute: true });
		}
		case 'docs': {
			const filesToScan = [`${config.baseDir}/docs/**/*.md`];
			return await glob(filesToScan, { absolute: true });
		}
	}
}
