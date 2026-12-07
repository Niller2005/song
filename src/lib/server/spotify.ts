import { auth } from '$lib/auth';
import { db } from '$lib/server/db';
import { account } from '$lib/server/db/schema';
import { eq } from 'drizzle-orm';

export type SpotifyAccess =
	| { state: 'missing' }
	| { state: 'reconnect'; userId: string }
	| { state: 'ready'; userId: string; accessToken: string };

export interface SpotifyTrack {
	title: string;
	artist: string;
	album: string | null;
	albumArt: string | null;
	spotifyUrl: string | null;
	spotifyTrackId: string | null;
}

export interface PlayedTrack extends SpotifyTrack {
	id: string;
	playedAt: string;
}

export interface QueuedTrack extends SpotifyTrack {
	id: string;
}

interface RawTrack {
	id?: string | null;
	name?: string;
	artists?: { name: string }[];
	show?: { publisher?: string };
	album?: { name?: string; images?: { url: string }[] };
	images?: { url: string }[];
	external_urls?: { spotify?: string };
}

/** The one linked Spotify account, and a valid access token for it when there is one. */
export async function getSpotifyAccess(): Promise<SpotifyAccess> {
	const [linked] = await db.query.account.findMany({
		where: eq(account.providerId, 'spotify'),
		columns: { userId: true },
		limit: 1
	});
	if (!linked) return { state: 'missing' };

	try {
		// No request headers on purpose: with headers present better-auth demands the
		// caller's own session and rejects every anonymous visitor.
		const result = await auth.api.getAccessToken({
			body: { providerId: 'spotify', userId: linked.userId }
		});
		if (result?.accessToken) {
			return { state: 'ready', userId: linked.userId, accessToken: result.accessToken };
		}
	} catch (err) {
		console.error('Spotify access token unavailable:', err);
	}
	return { state: 'reconnect', userId: linked.userId };
}

export function spotifyGet(accessToken: string, path: string): Promise<Response> {
	return fetch(`https://api.spotify.com/v1${path}`, {
		headers: { Authorization: `Bearer ${accessToken}` },
		signal: AbortSignal.timeout(5000)
	});
}

function toTrack(raw: RawTrack): SpotifyTrack {
	return {
		title: raw.name ?? 'Unknown',
		// Podcast episodes have no artists; show the publisher instead.
		artist: raw.artists?.map((a) => a.name).join(', ') || raw.show?.publisher || 'Unknown',
		album: raw.album?.name ?? null,
		albumArt: (raw.album?.images ?? raw.images)?.[0]?.url ?? null,
		spotifyUrl: raw.external_urls?.spotify ?? null,
		spotifyTrackId: raw.id ?? null
	};
}

/** Newest first, each track once. Null when Spotify refuses (for example before the scope is granted). */
export async function getRecentlyPlayed(
	accessToken: string,
	limit: number
): Promise<PlayedTrack[] | null> {
	try {
		const res = await spotifyGet(
			accessToken,
			`/me/player/recently-played?limit=${Math.min(50, limit * 3)}`
		);
		if (!res.ok) return null;
		const { items } = (await res.json()) as {
			items?: { track: RawTrack; played_at: string }[];
		};

		const seen = new Set<string>();
		const played: PlayedTrack[] = [];
		for (const item of items ?? []) {
			const track = toTrack(item.track);
			const key = track.spotifyTrackId ?? `${track.title}\0${track.artist}`;
			if (seen.has(key)) continue;
			seen.add(key);
			played.push({ ...track, id: `${key}:${item.played_at}`, playedAt: item.played_at });
			if (played.length >= limit) break;
		}
		return played;
	} catch (err) {
		console.error('Spotify recently-played request failed:', err);
		return null;
	}
}

/** Upcoming tracks in the player's queue. Null when Spotify refuses the request. */
export async function getQueue(accessToken: string, limit: number): Promise<QueuedTrack[] | null> {
	try {
		const res = await spotifyGet(accessToken, '/me/player/queue');
		if (!res.ok) return null;
		const { queue } = (await res.json()) as { queue?: RawTrack[] };
		return (queue ?? []).slice(0, limit).map((raw, index) => ({
			...toTrack(raw),
			id: `${raw.id ?? 'track'}:${index}`
		}));
	} catch (err) {
		console.error('Spotify queue request failed:', err);
		return null;
	}
}
