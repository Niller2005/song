import type { PlatformProvider, SongMetadata, PlatformResult } from './types';
import { searchVerifiedWeb, parseOpenGraph } from './searchHelper';

export const anghami: PlatformProvider = {
	name: 'anghami',

	async parseUrl(url: string): Promise<SongMetadata | null> {
		if (!url.includes('anghami.com')) return null;
		return parseOpenGraph(url, 'anghami');
	},

	async search(
		title: string,
		artist: string,
		type: 'song' | 'album' = 'song'
	): Promise<PlatformResult | null> {
		const query = `${title} ${artist} Anghami`;
		const result = await searchVerifiedWeb(
			query,
			'anghami.com',
			{ title, artist, type },
			type === 'album' ? /^\/album\/\d+\/?$/ : /^\/song\/\d+\/?$/
		);
		return result ? { platform: 'anghami', ...result } : null;
	}
};
