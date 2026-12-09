import type { NoutiousConfig } from '../types';

const defaultConfig: NoutiousConfig = {
	baseDir: './',
	persist: false,
	draft: false,
	excerpt: '<!-- more -->',
	timeZone: 'Asia/Shanghai',
	raw: false,
};

export function processConfig(config: Partial<NoutiousConfig> = {}): NoutiousConfig {
	return { ...defaultConfig, ...config };
}
