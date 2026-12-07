import type { PlatformProvider, SongMetadata, PlatformResult } from './types';
import { matchesRecording, normalizeMusicText } from './matching';

const PIPED_INSTANCES = [
	'https://pipedapi.kavin.rocks',
	'https://pipedapi.adminforge.de',
	'https://pipedapi.in.projectsegfau.lt'
];

const INVIDIOUS_INSTANCES = ['https://inv.nadeko.net', 'https://invidious.nerdvpn.de'];

export interface CandidateVideo {
	id: string;
	title: string;
	uploader?: string;
	thumbnailUrl?: string;
}

function videoRecording(title: string, uploader: string) {
	const artistName = uploader.replace(/\s+[-–—]\s+Topic$/i, '').trim();
	const cleanTitle = title
		.replace(/\s*[(\[]official (?:music video|video|audio)[)\]]\s*$/i, '')
		.trim();
	const [prefix, ...rest] = cleanTitle.split(/\s+[-–—]\s+/);
	return {
		title:
			rest.length && normalizeMusicText(prefix) === normalizeMusicText(artistName)
				? rest.join(' - ')
				: cleanTitle,
		artistName
	};
}

export function selectBestVideo(
	candidates: CandidateVideo[],
	artist: string,
	title: string,
	start = 0
): CandidateVideo | null {
	for (let i = start; i < candidates.length; i++) {
		const video = candidates[i];
		const recording = videoRecording(video.title, video.uploader ?? '');
		if (matchesRecording(title, artist, recording.title, recording.artistName)) return video;
	}
	return null;
}

async function findVerifiedVideo(
	candidates: CandidateVideo[],
	platform: 'youtube' | 'youtubeMusic',
	artist: string,
	title: string
): Promise<PlatformResult | null> {
	let start = 0;
	while (start < candidates.length) {
		const candidate = selectBestVideo(candidates, artist, title, start);
		if (!candidate) return null;
		start = candidates.indexOf(candidate, start) + 1;
		if (!/^[\w-]{11}$/.test(candidate.id)) continue;
		try {
			const res = await fetch(
				`https://www.youtube.com/oembed?url=https://www.youtube.com/watch?v=${candidate.id}&format=json`,
				{ signal: AbortSignal.timeout(5000) }
			);
			if (!res.ok) continue;
			const data = await res.json();
			if (typeof data.title !== 'string' || typeof data.author_name !== 'string') continue;
			const recording = videoRecording(data.title, data.author_name);
			if (!matchesRecording(title, artist, recording.title, recording.artistName)) continue;

			return {
				platform,
				url: `https://${platform === 'youtube' ? 'www' : 'music'}.youtube.com/watch?v=${candidate.id}`,
				...recording,
				thumbnailUrl:
					candidate.thumbnailUrl ?? `https://i.ytimg.com/vi/${candidate.id}/hqdefault.jpg`
			};
		} catch {
			continue;
		}
	}
	return null;
}

interface MusicSearchRun {
	text: string;
	navigationEndpoint?: {
		browseEndpoint?: {
			browseEndpointContextSupportedConfigs?: {
				browseEndpointContextMusicConfig?: { pageType?: string };
			};
		};
	};
}

interface MusicSearchRow {
	playlistItemData?: { videoId?: string };
	flexColumns?: {
		musicResponsiveListItemFlexColumnRenderer?: { text?: { runs?: MusicSearchRun[] } };
	}[];
}

function* musicSearchRows(value: unknown): Generator<MusicSearchRow> {
	if (!value || typeof value !== 'object') return;
	if ('musicResponsiveListItemRenderer' in value) {
		const row = value.musicResponsiveListItemRenderer;
		if (row && typeof row === 'object') yield row as MusicSearchRow;
		return;
	}
	for (const child of Object.values(value)) yield* musicSearchRows(child);
}

const scriptEscapes: Record<string, string> = { n: '\n', r: '\r', t: '\t', b: '\b', f: '\f' };

async function searchMusicCatalog(title: string, artist: string): Promise<PlatformResult | null> {
	const query = encodeURIComponent(normalizeMusicText(`${artist} ${title}`));
	try {
		const res = await fetch(`https://music.youtube.com/search?q=${query}`, {
			headers: {
				'User-Agent':
					'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'
			},
			signal: AbortSignal.timeout(6000)
		});
		if (!res.ok) return null;

		// Music embeds its search response as a JavaScript string rather than raw JSON.
		// Decode the escapes as data; never execute the remote script.
		const candidates: CandidateVideo[] = [];
		const html = await res.text();
		for (const [, payload] of html.matchAll(/\bdata:\s*'((?:\\.|[^'\\])*)'/g)) {
			let data: unknown;
			try {
				data = JSON.parse(
					payload.replace(
						/\\(?:x([\da-f]{2})|u([\da-f]{4})|(.))/gis,
						(_, hex, unicode, character) =>
							hex || unicode
								? String.fromCharCode(parseInt(hex ?? unicode, 16))
								: (scriptEscapes[character] ?? character)
					)
				);
			} catch {
				continue;
			}
			for (const row of musicSearchRows(data)) {
				const id = row.playlistItemData?.videoId;
				if (!id || !/^[\w-]{11}$/.test(id)) continue;
				const [main, details] = row.flexColumns ?? [];
				const candidateTitle = main?.musicResponsiveListItemFlexColumnRenderer?.text?.runs
					?.map((run) => run.text)
					.join('');
				const candidateArtist = details?.musicResponsiveListItemFlexColumnRenderer?.text?.runs
					?.filter(
						(run) =>
							run.navigationEndpoint?.browseEndpoint?.browseEndpointContextSupportedConfigs
								?.browseEndpointContextMusicConfig?.pageType === 'MUSIC_PAGE_TYPE_ARTIST'
					)
					.map((run) => run.text)
					.join(', ');
				if (!candidateTitle || !candidateArtist) continue;
				candidates.push({ id, title: candidateTitle, uploader: candidateArtist });
			}
		}
		return findVerifiedVideo(candidates, 'youtubeMusic', artist, title);
	} catch {
		return null;
	}
}

const musicCatalogLookups = new Map<string, Promise<PlatformResult | null>>();

function findMusicRelease(title: string, artist: string): Promise<PlatformResult | null> {
	const key = `${artist}\0${title}`;
	const pending = musicCatalogLookups.get(key);
	if (pending) return pending;
	const search = searchMusicCatalog(title, artist).finally(() => musicCatalogLookups.delete(key));
	musicCatalogLookups.set(key, search);
	return search;
}

export async function pipedFetch(path: string): Promise<Response | null> {
	for (const instance of PIPED_INSTANCES) {
		try {
			const res = await fetch(`${instance}${path}`, { signal: AbortSignal.timeout(5000) });
			if (res.ok) return res;
		} catch {
			continue;
		}
	}
	return null;
}

export function extractVideoId(url: string): string | null {
	const match = url.match(
		/(?:v=|youtu\.be\/|\/embed\/|music\.youtube\.com\/watch\?v=)([a-zA-Z0-9_-]{11})/
	);
	return match?.[1] ?? null;
}

export function isYouTubeMusicUrl(url: string): boolean {
	return url.includes('music.youtube.com');
}

export async function scrapeDirectHtml(encodedQuery: string): Promise<CandidateVideo[]> {
	try {
		const res = await fetch(`https://www.youtube.com/results?search_query=${encodedQuery}`, {
			headers: {
				'User-Agent':
					'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36'
			},
			signal: AbortSignal.timeout(6000)
		});

		if (!res.ok) return [];
		const html = await res.text();
		const segments = html.split('"videoRenderer":');
		const candidates: CandidateVideo[] = [];
		const maxResults = Math.min(segments.length, 16);

		for (let i = 1; i < maxResults; i++) {
			const segment = segments[i];
			const videoIdMatch = segment.match(/^\{\s*"videoId"\s*:\s*"([^"]+)"/);
			if (!videoIdMatch) continue;

			const videoId = videoIdMatch[1];

			const titleMatch = segment.match(
				/"title"\s*:\s*\{\s*"runs"\s*:\s*\[\s*\{\s*"text"\s*:\s*"((?:[^"\\]|\\.)*)"/
			);
			if (!titleMatch) continue;

			let videoTitle = '';
			try {
				videoTitle = JSON.parse(`"${titleMatch[1]}"`);
			} catch {
				videoTitle = titleMatch[1];
			}

			let uploader = '';
			const ownerMatch = segment.match(
				/"(?:ownerText|shortBylineText|longBylineText)"\s*:\s*\{\s*"runs"\s*:\s*\[\s*\{\s*"text"\s*:\s*"((?:[^"\\]|\\.)*)"/
			);
			if (ownerMatch) {
				try {
					uploader = JSON.parse(`"${ownerMatch[1]}"`);
				} catch {
					uploader = ownerMatch[1];
				}
			}

			candidates.push({
				id: videoId,
				title: videoTitle,
				uploader,
				thumbnailUrl: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`
			});
		}

		return candidates;
	} catch (err) {
		console.error('YouTube direct HTML search failed:', err);
		return [];
	}
}

export const youtube: PlatformProvider = {
	name: 'youtube',

	extractId(url: string): string | null {
		if (isYouTubeMusicUrl(url)) return null;
		return extractVideoId(url);
	},

	async parseUrl(url: string): Promise<SongMetadata | null> {
		if (isYouTubeMusicUrl(url)) return null;
		const videoId = extractVideoId(url);
		if (!videoId) return null;

		try {
			// Use oEmbed for basic metadata
			const res = await fetch(
				`https://www.youtube.com/oembed?url=https://www.youtube.com/watch?v=${videoId}&format=json`
			);
			if (!res.ok) return null;
			const data = await res.json();

			return {
				...videoRecording(data.title ?? 'Unknown', data.author_name ?? 'Unknown'),
				thumbnailUrl: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
				type: 'song',
				sourcePlatform: 'youtube'
			};
		} catch {
			return null;
		}
	},

	async search(title: string, artist: string, type = 'song'): Promise<PlatformResult | null> {
		if (type !== 'song') return null;
		const release = await findMusicRelease(title, artist);
		if (release) {
			return {
				...release,
				platform: 'youtube',
				url: release.url.replace('https://music.youtube.com/', 'https://www.youtube.com/')
			};
		}

		const query = `${title} ${artist}`;
		const encodedQuery = encodeURIComponent(query);

		// 1. Direct HTML Scraper
		const candidates = await scrapeDirectHtml(encodedQuery);
		const directMatch = await findVerifiedVideo(candidates, 'youtube', artist, title);
		if (directMatch) return directMatch;

		// 2. Piped (with filter=videos)
		try {
			const res = await pipedFetch(`/search?q=${encodedQuery}&filter=videos`);
			if (res) {
				const data = await res.json();
				const pipedCandidates: CandidateVideo[] = [];
				if (Array.isArray(data.items)) {
					const limit = Math.min(data.items.length, 10);
					for (let i = 0; i < limit; i++) {
						const item = data.items[i];
						if (!item || !item.url) continue;
						const id = extractVideoId(item.url);
						if (!id) continue;
						pipedCandidates.push({
							id,
							title: item.title ?? '',
							uploader: item.uploaderName,
							thumbnailUrl: item.thumbnail
						});
					}
				}

				const pipedMatch = await findVerifiedVideo(pipedCandidates, 'youtube', artist, title);
				if (pipedMatch) return pipedMatch;
			}
		} catch (err) {
			console.error('YouTube Piped search failed:', err);
		}

		// 3. Invidious (with type=video)
		for (const instance of INVIDIOUS_INSTANCES) {
			try {
				const res = await fetch(`${instance}/api/v1/search?q=${encodedQuery}&type=video`, {
					signal: AbortSignal.timeout(5000)
				});
				if (!res.ok) continue;
				const results = await res.json();
				const invidiousCandidates: CandidateVideo[] = [];
				if (Array.isArray(results)) {
					const limit = Math.min(results.length, 10);
					for (let i = 0; i < limit; i++) {
						const item = results[i];
						if (!item || !item.videoId) continue;
						invidiousCandidates.push({
							id: item.videoId,
							title: item.title ?? '',
							uploader: item.author,
							thumbnailUrl: item.videoThumbnails?.[0]?.url
						});
					}
				}

				const invidiousMatch = await findVerifiedVideo(
					invidiousCandidates,
					'youtube',
					artist,
					title
				);
				if (invidiousMatch) return invidiousMatch;
			} catch {
				continue;
			}
		}

		return null;
	}
};

export const youtubeMusic: PlatformProvider = {
	name: 'youtubeMusic',

	extractId(url: string): string | null {
		if (!isYouTubeMusicUrl(url)) return null;
		return extractVideoId(url);
	},

	async parseUrl(url: string): Promise<SongMetadata | null> {
		if (!isYouTubeMusicUrl(url)) return null;
		const videoId = extractVideoId(url);
		if (!videoId) return null;

		try {
			// Use oEmbed for basic metadata
			const res = await fetch(
				`https://www.youtube.com/oembed?url=https://www.youtube.com/watch?v=${videoId}&format=json`
			);
			if (!res.ok) return null;
			const data = await res.json();

			return {
				...videoRecording(data.title ?? 'Unknown', data.author_name ?? 'Unknown'),
				thumbnailUrl: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
				type: 'song',
				sourcePlatform: 'youtubeMusic'
			};
		} catch {
			return null;
		}
	},

	async search(title: string, artist: string, type = 'song'): Promise<PlatformResult | null> {
		if (type !== 'song') return null;
		const release = await findMusicRelease(title, artist);
		if (release) return release;

		const query = `${title} ${artist}`;
		const encodedQuery = encodeURIComponent(query);

		// 1. Piped with filter=music_songs
		try {
			const res = await pipedFetch(`/search?q=${encodedQuery}&filter=music_songs`);
			if (res) {
				const data = await res.json();
				const candidates: CandidateVideo[] = [];
				if (Array.isArray(data.items)) {
					const limit = Math.min(data.items.length, 10);
					for (let i = 0; i < limit; i++) {
						const item = data.items[i];
						if (!item || !item.url) continue;
						const id = extractVideoId(item.url);
						if (!id) continue;
						candidates.push({
							id,
							title: item.title ?? '',
							uploader: item.uploaderName,
							thumbnailUrl: item.thumbnail
						});
					}
				}

				const pipedMatch = await findVerifiedVideo(candidates, 'youtubeMusic', artist, title);
				if (pipedMatch) return pipedMatch;
			}
		} catch (err) {
			console.error('YouTube Music Piped search failed:', err);
		}

		// 2. Direct HTML search fallback
		const directCandidates = await scrapeDirectHtml(encodedQuery);
		return findVerifiedVideo(
			directCandidates.filter((candidate) => /\s+[-–—]\s+Topic$/i.test(candidate.uploader ?? '')),
			'youtubeMusic',
			artist,
			title
		);
	}
};
