import type { PlatformProvider, SongMetadata, PlatformResult } from './types';
import { searchVerifiedWeb, parseOpenGraph } from './searchHelper';

export const audiomack: PlatformProvider = {
	name: 'audiomack',

	async parseUrl(url: string): Promise<SongMetadata | null> {
		if (!url.includes('audiomack.com')) return null;
		return parseOpenGraph(url, 'audiomack');
	},

	async search(
		title: string,
		artist: string,
		type: 'song' | 'album' = 'song'
	): Promise<PlatformResult | null> {
		const query = `${title} ${artist} Audiomack`;
		const result = await searchVerifiedWeb(
			query,
			'audiomack.com',
			{ title, artist, type },
			type === 'album' ? /^\/[^/]+\/album\/[^/]+\/?$/ : /^\/[^/]+\/song\/[^/]+\/?$/
		);
		return result ? { platform: 'audiomack', ...result } : null;
	}
};
