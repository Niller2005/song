import { db } from '$lib/server/db';
import { songRequests } from '$lib/server/db/schema';
import { and, eq, inArray } from 'drizzle-orm';
import { getQueue, getSpotifyAccess } from '$lib/server/spotify';
import { findYouTubeUrl } from '$lib/server/youtube-lookup';
import type { RequestHandler } from './$types';

const LIMIT = 5;

export const GET: RequestHandler = async () => {
	const access = await getSpotifyAccess();
	const tracks = access.state === 'ready' ? await getQueue(access.accessToken, LIMIT) : null;

	// Tracks a viewer requested keep their requester's name.
	const trackIds = (tracks ?? []).flatMap((track) => track.spotifyTrackId ?? []);
	const requests =
		access.state === 'ready' && trackIds.length > 0
			? await db.query.songRequests.findMany({
					where: and(
						eq(songRequests.userId, access.userId),
						eq(songRequests.status, 'queued'),
						inArray(songRequests.spotifyTrackId, trackIds)
					),
					columns: { spotifyTrackId: true, requestedBy: true }
				})
			: [];
	const requestedBy = new Map(requests.map((r) => [r.spotifyTrackId, r.requestedBy]));

	const queue = await Promise.all(
		(tracks ?? []).map(async (track) => ({
			...track,
			requestedBy: requestedBy.get(track.spotifyTrackId) ?? null,
			youtubeUrl: await findYouTubeUrl(track.spotifyUrl)
		}))
	);

	return new Response(
		JSON.stringify({ queue, ...(access.state === 'reconnect' && { reconnect: true }) }),
		{
			headers: {
				'Content-Type': 'application/json',
				'Cache-Control': 'public, max-age=0, s-maxage=4'
			}
		}
	);
};
