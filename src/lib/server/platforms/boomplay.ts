import type { PlatformProvider, SongMetadata, PlatformResult } from './types';
import { searchVerifiedWeb, parseOpenGraph } from './searchHelper';

export const boomplay: PlatformProvider = {
	name: 'boomplay',

	async parseUrl(url: string): Promise<SongMetadata | null> {
		if (!url.includes('boomplay.com')) return null;
		return parseOpenGraph(url, 'boomplay');
	},

	async search(
		title: string,
		artist: string,
		type: 'song' | 'album' = 'song'
	): Promise<PlatformResult | null> {
		const query = `${title} ${artist} Boomplay`;
		const result = await searchVerifiedWeb(
			query,
			'boomplay.com',
			{ title, artist, type },
			type === 'album' ? /^\/albums\/\d+\/?$/ : /^\/songs\/\d+\/?$/
		);
		return result ? { platform: 'boomplay', ...result } : null;
	}
};
