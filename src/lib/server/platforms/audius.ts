import type { PlatformProvider, SongMetadata, PlatformResult } from './types';
import { searchVerifiedWeb, parseOpenGraph } from './searchHelper';
import { matchesRecording } from './matching';

export const audius: PlatformProvider = {
	name: 'audius',

	async parseUrl(url: string): Promise<SongMetadata | null> {
		if (!url.includes('audius.co')) return null;
		return parseOpenGraph(url, 'audius');
	},

	async search(
		title: string,
		artist: string,
		type: 'song' | 'album' = 'song'
	): Promise<PlatformResult | null> {
		const query = `${title} ${artist}`;
		if (type === 'song') {
			try {
				const res = await fetch(
					`https://api.audius.co/v1/tracks/search?query=${encodeURIComponent(query)}`
				);
				if (res.ok) {
					const data = await res.json();
					const track = data.data?.find(
						(candidate: { title?: string; user?: { name?: string }; permalink?: string }) =>
							candidate.permalink?.startsWith('/') &&
							matchesRecording(title, artist, candidate.title, candidate.user?.name)
					);
					if (track && track.permalink) {
						return {
							platform: 'audius',
							url: `https://audius.co${track.permalink}`,
							title: track.title,
							artistName: track.user?.name,
							thumbnailUrl: track.artwork?.['150x150']
						};
					}
				}
			} catch (err) {
				console.error('Audius API search failed, falling back to web search:', err);
			}
		}

		const match = await searchVerifiedWeb(
			`${query} Audius`,
			'audius.co',
			{ title, artist, type },
			type === 'album' ? /^\/[^/]+\/album\/[^/]+\/?$/ : /^\/[^/]+\/(?!album\/|playlist\/)[^/]+\/?$/
		);
		if (match) {
			return {
				platform: 'audius',
				...match
			};
		}

		return null;
	}
};
