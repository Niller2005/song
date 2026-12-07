import type { PlatformProvider, SongMetadata, PlatformResult } from './types';
import { searchVerifiedWeb, parseOpenGraph } from './searchHelper';

export const pandora: PlatformProvider = {
	name: 'pandora',

	async parseUrl(url: string): Promise<SongMetadata | null> {
		if (!url.includes('pandora.com')) return null;
		return parseOpenGraph(url, 'pandora');
	},

	async search(
		title: string,
		artist: string,
		type: 'song' | 'album' = 'song'
	): Promise<PlatformResult | null> {
		const query = `${title} ${artist} Pandora`;
		const result = await searchVerifiedWeb(
			query,
			'pandora.com',
			{ title, artist, type },
			type === 'album'
				? /^\/artist\/[^/]+\/[^/]+\/AL:[^/]+\/?$/
				: /^\/artist\/[^/]+\/[^/]+\/[^/]+\/TR:[^/]+\/?$/
		);
		return result ? { platform: 'pandora', ...result } : null;
	}
};
