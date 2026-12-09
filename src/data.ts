import type { CollectionDef, Data, Entry, MaterializedCollection, NoutiousConfig } from './types';
import { materializeCollection, sourcesMatch } from './utils/transform';

export async function resolve<T extends Entry>(
	def: CollectionDef<T>,
	config: NoutiousConfig,
	persisted: Data | undefined
): Promise<MaterializedCollection<T>> {
	const cached = persisted?.collections?.[def.name];

	if (
		cached &&
		cached.version === def.version &&
		(await sourcesMatch(def, config, cached.sources))
	) {
		return cached as MaterializedCollection<T>;
	}

	return materializeCollection(def, config);
}
