import type { PlatformProvider, SongMetadata, PlatformResult } from './types';
import { searchVerifiedWeb, parseOpenGraph } from './searchHelper';

export const amazonMusic: PlatformProvider = {
	name: 'amazonMusic',

	async parseUrl(url: string): Promise<SongMetadata | null> {
		if (!url.includes('music.amazon.com') && !url.includes('amazon.com/music')) return null;
		return parseOpenGraph(url, 'amazonMusic');
	},

	async search(
		title: string,
		artist: string,
		type: 'song' | 'album' = 'song'
	): Promise<PlatformResult | null> {
		const query = `${title} ${artist} Amazon Music`;
		const result = await searchVerifiedWeb(
			query,
			'music.amazon.com',
			{ title, artist, type },
			type === 'album' ? /^\/albums\/[^/]+\/?$/ : /^\/tracks\/[^/]+\/?$/
		);
		return result ? { platform: 'amazonMusic', ...result } : null;
	}
};
