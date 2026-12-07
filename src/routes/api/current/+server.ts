import { getHistory, recordPlay } from '$lib/server/listening-history';
import {
	getRecentlyPlayed,
	getSpotifyAccess,
	spotifyGet,
	type SpotifyAccess,
	type SpotifyTrack
} from '$lib/server/spotify';
import { findYouTubeUrl } from '$lib/server/youtube-lookup';
import type { RequestHandler } from './$types';

interface NowPlayingResponse {
	isPlaying: boolean;
	title: string | null;
	artist: string | null;
	album: string | null;
	albumArt: string | null;
	progress: number | null;
	duration: number | null;
	spotifyUrl: string | null;
	spotifyTrackId: string | null;
	youtubeUrl: string | null;
	notConnected?: boolean;
	reconnect?: boolean;
}

const NOT_PLAYING: NowPlayingResponse = {
	isPlaying: false,
	title: null,
	artist: null,
	album: null,
	albumArt: null,
	progress: null,
	duration: null,
	spotifyUrl: null,
	spotifyTrackId: null,
	youtubeUrl: null
};

// The answer is identical for every visitor, so the CDN may share it briefly instead of
// sending every viewer's poll to Spotify.
const CACHE_CONTROL = 'public, max-age=0, s-maxage=4';

/** Spotify reports nothing while the player is idle; keep showing the last track played. */
async function withLastPlayed(
	access: Exclude<SpotifyAccess, { state: 'missing' }>,
	base: NowPlayingResponse
): Promise<NowPlayingResponse> {
	let last: SpotifyTrack | undefined;
	if (access.state === 'ready') [last] = (await getRecentlyPlayed(access.accessToken, 1)) ?? [];
	last ??= (await getHistory(access.userId, 1))[0];
	if (!last) return base;
	const { title, artist, album, albumArt, spotifyUrl, spotifyTrackId } = last;
	return {
		...base,
		title,
		artist,
		album,
		albumArt,
		spotifyUrl,
		spotifyTrackId,
		youtubeUrl: await findYouTubeUrl(spotifyUrl)
	};
}

function respond(body: NowPlayingResponse, asText: boolean): Response {
	if (!asText) {
		return new Response(JSON.stringify(body), {
			headers: { 'Content-Type': 'application/json', 'Cache-Control': CACHE_CONTROL }
		});
	}

	// Plain text for chat-bot commands such as Nightbot's urlfetch.
	const text =
		body.notConnected || body.reconnect
			? 'Spotify not connected'
			: body.title
				? `${body.title} - ${body.artist ?? 'Unknown'}`
				: 'Nothing playing';
	return new Response(text, {
		headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': CACHE_CONTROL }
	});
}

export const GET: RequestHandler = async ({ url }) => {
	const asText = url.searchParams.get('text') === '1';
	const access = await getSpotifyAccess();
	if (access.state === 'missing') return respond({ ...NOT_PLAYING, notConnected: true }, asText);
	if (access.state === 'reconnect') {
		return respond(await withLastPlayed(access, { ...NOT_PLAYING, reconnect: true }), asText);
	}

	try {
		const res = await spotifyGet(access.accessToken, '/me/player/currently-playing');

		if (res.status === 401 || res.status === 403) {
			console.error(`Spotify rejected the stored connection (${res.status})`);
			return respond(await withLastPlayed(access, { ...NOT_PLAYING, reconnect: true }), asText);
		}

		const data = res.status === 200 ? await res.json() : null;
		const track = data?.item;
		if (!track) return respond(await withLastPlayed(access, NOT_PLAYING), asText);

		const spotifyTrackId: string | null = track.id ?? null;
		const spotifyUrl = track.external_urls?.spotify ?? null;
		const result: NowPlayingResponse = {
			isPlaying: data.is_playing ?? false,
			title: track.name ?? null,
			artist: track.artists?.map((a: { name: string }) => a.name).join(', ') ?? null,
			album: track.album?.name ?? null,
			albumArt: track.album?.images?.[0]?.url ?? null,
			progress: data.progress_ms ?? null,
			duration: track.duration_ms ?? null,
			spotifyUrl,
			spotifyTrackId,
			youtubeUrl: await findYouTubeUrl(spotifyUrl)
		};

		if (result.isPlaying && result.title && spotifyTrackId) {
			recordPlay(access.userId, {
				title: result.title,
				artist: result.artist ?? 'Unknown',
				album: result.album,
				albumArt: result.albumArt,
				spotifyUrl: result.spotifyUrl,
				spotifyTrackId
			}).catch(() => {});
		}

		return respond(result, asText);
	} catch (err) {
		console.error('Spotify currently-playing request failed:', err);
		return respond(await withLastPlayed(access, NOT_PLAYING), asText);
	}
};
