import { describe, expect, test } from 'vitest';
import { fmParser } from '../src/utils/fmParser';
import type { NoutiousConfig } from '../src/types';

const config: NoutiousConfig = {
	baseDir: './',
	persist: false,
	draft: false,
	excerpt: '<!-- more -->',
	timeZone: 'Asia/Shanghai',
	raw: false,
};

describe('fmParser', () => {
	test('keeps content after a second excerpt marker', () => {
		const { excerpt, body } = fmParser('intro<!-- more -->middle<!-- more -->ending', config);

		expect(excerpt).toBe('intro');
		expect(body).toBe('intromiddle<!-- more -->ending');
	});
});
