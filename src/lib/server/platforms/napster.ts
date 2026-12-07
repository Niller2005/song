import type { PlatformProvider, SongMetadata, PlatformResult } from './types';
import { searchVerifiedWeb, parseOpenGraph } from './searchHelper';

export const napster: PlatformProvider = {
	name: 'napster',

	async parseUrl(url: string): Promise<SongMetadata | null> {
		if (!url.includes('napster.com')) return null;
		return parseOpenGraph(url, 'napster');
	},

	async search(
		title: string,
		artist: string,
		type: 'song' | 'album' = 'song'
	): Promise<PlatformResult | null> {
		const query = `${title} ${artist} Napster`;
		const result = await searchVerifiedWeb(
			query,
			'napster.com',
			{ title, artist, type },
			type === 'album'
				? /^\/(?:(?:[a-z]{2}\/)?artist\/[^/]+\/)?album\/[^/]+\/?$/
				: /^\/(?:(?:[a-z]{2}\/)?artist\/[^/]+\/album\/[^/]+\/)?track\/[^/]+\/?$/
		);
		return result ? { platform: 'napster', ...result } : null;
	}
};
