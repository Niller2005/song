import type { PlatformProvider, SongMetadata, PlatformResult } from './types';
import { matchesRecording } from './matching';

function extractTrackId(url: string): string | null {
	// https://music.apple.com/us/album/name/123?i=456 -> 456
	const urlObj = new URL(url);
	const trackId = urlObj.searchParams.get('i');
	if (trackId) return trackId;

	// https://music.apple.com/us/song/name/123 -> 123
	const songMatch = url.match(/\/song\/[^/]+\/(\d+)/);
	if (songMatch) return songMatch[1];

	return null;
}

export const appleMusic: PlatformProvider = {
	name: 'appleMusic',

	extractId(url: string): string | null {
		// [?&]i=(\d+) or \/song\/[^\/]+\/(\d+) or general matching numeric suffix \/(\d+)
		const match =
			url.match(/[?&]i=(\d+)/) ||
			url.match(/\/song\/[^/]+\/(\d+)/) ||
			url.match(/\/(\d+)(?:[?#/]|$)/);
		return match ? match[1] : null;
	},

	async parseUrl(url: string): Promise<SongMetadata | null> {
		if (!url.includes('music.apple.com') && !url.includes('itunes.apple.com')) return null;

		const trackId = extractTrackId(url);
		if (!trackId) return null;

		try {
			const res = await fetch(`https://itunes.apple.com/lookup?id=${trackId}&entity=song`);
			if (!res.ok) return null;
			const data = await res.json();
			const track = data.results?.[0];
			if (!track) return null;

			return {
				title: track.trackName ?? 'Unknown',
				artistName: track.artistName ?? 'Unknown',
				thumbnailUrl: track.artworkUrl100?.replace('100x100', '600x600') ?? null,
				type: 'song',
				sourcePlatform: 'appleMusic'
			};
		} catch {
			return null;
		}
	},

	async search(
		title: string,
		artist: string,
		type: 'song' | 'album' = 'song'
	): Promise<PlatformResult | null> {
		try {
			const term = encodeURIComponent(`${title} ${artist}`);
			const res = await fetch(
				`https://itunes.apple.com/search?term=${term}&media=music&entity=${type === 'album' ? 'album' : 'song'}&limit=5`
			);
			if (!res.ok) return null;
			const data = await res.json();

			const track = data.results?.find(
				(r: { trackName?: string; collectionName?: string; artistName?: string }) =>
					matchesRecording(
						title,
						artist,
						type === 'album' ? r.collectionName : r.trackName,
						r.artistName
					)
			);

			if (!track) return null;

			return {
				platform: 'appleMusic',
				url: type === 'album' ? track.collectionViewUrl : track.trackViewUrl,
				title: type === 'album' ? track.collectionName : track.trackName,
				artistName: track.artistName,
				thumbnailUrl: track.artworkUrl100?.replace('100x100', '600x600')
			};
		} catch {
			return null;
		}
	}
};
