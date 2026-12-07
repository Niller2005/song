import type { PlatformProvider, SongMetadata, PlatformResult } from './types';
import { searchVerifiedWeb, parseOpenGraph } from './searchHelper';

export const soundcloud: PlatformProvider = {
	name: 'soundcloud',

	extractId(url: string): string | null {
		// extracting track slug and replacing / with -
		try {
			const u = new URL(url);
			const path = u.pathname.replace(/^\/+|\/+$/g, '');
			if (path) {
				return path.replace(/\//g, '-');
			}
		} catch {
			const match = url.match(/soundcloud\.com\/([^?#]+)/);
			if (match) {
				return match[1].replace(/^\/+|\/+$/g, '').replace(/\//g, '-');
			}
		}
		return null;
	},

	async parseUrl(url: string): Promise<SongMetadata | null> {
		try {
			const candidate = new URL(url);
			if (
				candidate.protocol !== 'https:' ||
				candidate.username ||
				candidate.password ||
				candidate.port ||
				(candidate.hostname !== 'soundcloud.com' && candidate.hostname !== 'www.soundcloud.com')
			)
				return null;
		} catch {
			return null;
		}

		try {
			const res = await fetch(
				`https://soundcloud.com/oembed?url=${encodeURIComponent(url)}&format=json`,
				{ redirect: 'manual', signal: AbortSignal.timeout(6000) }
			);
			if (!res.ok || res.redirected) return null;
			const data = await res.json();

			// Title is typically "Track Name by Artist Name"
			const titleParts = data.title?.split(' by ') ?? [];
			return {
				title: titleParts[0] ?? data.title ?? 'Unknown',
				artistName: titleParts.slice(1).join(' by ') || data.author_name || 'Unknown',
				thumbnailUrl: data.thumbnail_url ?? null,
				type: 'song',
				sourcePlatform: 'soundcloud'
			};
		} catch {
			return parseOpenGraph(url, 'soundcloud');
		}
	},

	async search(
		title: string,
		artist: string,
		type: 'song' | 'album' = 'song'
	): Promise<PlatformResult | null> {
		const query = `${title} ${artist} SoundCloud`;
		const result = await searchVerifiedWeb(
			query,
			'soundcloud.com',
			{ title, artist, type },
			type === 'album'
				? /^\/[^/]+\/sets\/[^/]+\/?$/
				: /^\/(?!discover\/|search\/|charts\/|you\/|stations\/)[^/]+\/(?!sets(?:\/|$)|tracks(?:\/|$)|albums(?:\/|$)|popular-tracks(?:\/|$)|reposts(?:\/|$)|likes(?:\/|$)|following(?:\/|$)|followers(?:\/|$))[^/]+\/?$/
		);
		return result ? { platform: 'soundcloud', ...result } : null;
	}
};
