import type { CollectionDef, Entry, MaterializedCollection, NoutiousConfig } from './types';
import { materializeCollection, sourcesMatch } from './utils/transform';
import { persistData } from './persist';

export async function resolve<T extends Entry>(
	def: CollectionDef<T>,
	config: NoutiousConfig
): Promise<MaterializedCollection<T>> {
	const persisted = await persistData.read(config);
	const cached = persisted?.collections?.[def.name];

	if (cached && (await sourcesMatch(def, config, cached.sources))) {
		return cached as MaterializedCollection<T>;
	}

	return materializeCollection(def, config);
}
