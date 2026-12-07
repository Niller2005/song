import type { PlatformProvider, SongMetadata, PlatformResult } from './types';
import { searchVerifiedWeb, parseOpenGraph } from './searchHelper';

export const yandex: PlatformProvider = {
	name: 'yandex',

	async parseUrl(url: string): Promise<SongMetadata | null> {
		if (!url.includes('music.yandex.ru') && !url.includes('music.yandex.com')) return null;
		return parseOpenGraph(url, 'yandex');
	},

	async search(
		title: string,
		artist: string,
		type: 'song' | 'album' = 'song'
	): Promise<PlatformResult | null> {
		const query = `${title} ${artist} Yandex Music`;
		const result = await searchVerifiedWeb(
			query,
			['music.yandex.ru', 'music.yandex.com'],
			{ title, artist, type },
			type === 'album' ? /^\/album\/\d+\/?$/ : /^\/album\/\d+\/track\/\d+\/?$/
		);
		return result ? { platform: 'yandex', ...result } : null;
	}
};
