import { glob } from 'tinyglobby';

export async function scan(patterns: string[]): Promise<string[]> {
	return await glob(patterns, { absolute: true });
}
