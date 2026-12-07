import { db } from './db';
import { songs, platformLinks, urlLookups } from './db/schema';
import { eq, sql } from 'drizzle-orm';
import { providers } from './platforms';
import type { SongMetadata } from './platforms';

export interface SongResult {
	id: string;
	title: string;
	artistName: string;
	thumbnailUrl: string | null;
	type: 'song' | 'album';
	pageUrl: string | null;
	platforms: Array<{
		platform: string;
		url: string;
		nativeAppUriMobile: string | null;
		nativeAppUriDesktop: string | null;
	}>;
	cached: boolean;
}

export function getPlatformPrefix(url: string): string {
	const lower = url.toLowerCase();
	if (lower.includes('spotify.com') || lower.includes('open.spotify')) return 's';
	if (
		lower.includes('apple.com') ||
		lower.includes('music.apple') ||
		lower.includes('itunes.apple')
	)
		return 'a';
	if (
		lower.includes('youtube.com') ||
		lower.includes('youtu.be') ||
		lower.includes('music.youtube')
	)
		return 'y';
	if (lower.includes('deezer.com')) return 'd';
	if (lower.includes('tidal.com')) return 't';
	if (lower.includes('soundcloud.com')) return 'sc';
	return 's'; // default
}

export function extractNativeId(url: string): { prefix: string; id: string } | null {
	const prefix = getPlatformPrefix(url);
	const lowerUrl = url.toLowerCase();

	// Find the active provider that matches the domain and has extractId
	const provider = providers.find((p) => {
		if (!p.extractId) return false;
		if (p.name === 'spotify' && lowerUrl.includes('spotify.com')) return true;
		if (
			p.name === 'appleMusic' &&
			(lowerUrl.includes('apple.com') || lowerUrl.includes('itunes.apple.com'))
		)
			return true;
		if (p.name === 'youtube' && (lowerUrl.includes('youtube.com') || lowerUrl.includes('youtu.be')))
			return true;
		if (p.name === 'deezer' && lowerUrl.includes('deezer.com')) return true;
		if (p.name === 'tidal' && lowerUrl.includes('tidal.com')) return true;
		if (p.name === 'soundcloud' && lowerUrl.includes('soundcloud.com')) return true;
		return false;
	});

	if (provider && provider.extractId) {
		const rawId = provider.extractId(url);
		if (rawId) {
			// Clean/sanitize to be completely URL-safe: match /[^a-zA-Z0-9\-_]/g to sanitize it
			const cleanId = rawId.replace(/[^a-zA-Z0-9\-_]/g, '');
			if (cleanId) {
				return { prefix, id: cleanId };
			}
		}
	}

	return null;
}

function normalizeUrl(url: string): string {
	try {
		const u = new URL(url.trim());
		u.searchParams.delete('si');
		u.searchParams.delete('utm_source');
		u.searchParams.delete('utm_medium');
		u.searchParams.delete('utm_campaign');
		u.searchParams.delete('nd');
		return u.toString();
	} catch {
		return url.trim();
	}
}

const isUuid = (str: string) =>
	/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(str) ||
	str.startsWith('uuid-');

const MATCHING_VERSION = 2;
const knownPlatforms = new Set(providers.map((provider) => provider.name));
const refreshes = new Map<string, Promise<void>>();

async function findRecording(sourceUrl: string, songId: string, savedSource?: SongMetadata) {
	let metadata: SongMetadata | null = savedSource ?? null;
	if (!metadata) {
		for (const provider of providers) {
			metadata = await provider.parseUrl(sourceUrl);
			if (metadata) break;
		}
	}

	if (!metadata) {
		const supportedList = providers
			.map((p) => p.name.charAt(0).toUpperCase() + p.name.slice(1))
			.join(', ');
		throw new Error(`Could not recognize this URL. Supported platforms: ${supportedList}`);
	}

	const recording = metadata;
	const searchResults = await Promise.allSettled(
		providers
			.filter((provider) => provider.name !== recording.sourcePlatform)
			.map((provider) => provider.search(recording.title, recording.artistName, recording.type))
	);
	const entries: Array<typeof platformLinks.$inferInsert> = [];
	const addLink = (platform: string, url: string) => {
		entries.push({
			id: crypto.randomUUID(),
			songId,
			platform,
			url,
			nativeAppUriMobile: null,
			nativeAppUriDesktop: null,
			entityId: null
		});
	};

	// Legacy refreshes recover the source from its position ahead of derived matches.
	addLink(recording.sourcePlatform, sourceUrl);
	for (const result of searchResults) {
		if (result.status === 'rejected') {
			console.error('Platform search failed:', result.reason);
		} else if (result.value) {
			addLink(result.value.platform, result.value.url);
		}
	}
	return { metadata: recording, entries };
}

async function saveRecording(
	sourceUrl: string,
	songId: string,
	replace: boolean,
	savedSource?: SongMetadata
) {
	// Do network work before opening the write transaction.
	const { metadata, entries } = await findRecording(sourceUrl, songId, savedSource);
	await db.transaction(async (tx) => {
		const values = {
			title: metadata.title,
			artistName: metadata.artistName,
			thumbnailUrl: metadata.thumbnailUrl,
			type: metadata.type,
			matchingVersion: MATCHING_VERSION,
			updatedAt: new Date()
		};
		if (replace) {
			// Preserve the share ID, created time and user-assigned canonical page URL.
			await tx.update(songs).set(values).where(eq(songs.id, songId));
			await tx.delete(platformLinks).where(eq(platformLinks.songId, songId));
			await tx.delete(urlLookups).where(eq(urlLookups.songId, songId));
		} else {
			await tx.insert(songs).values({ id: songId, ...values, pageUrl: null });
		}
		await tx.insert(platformLinks).values(entries);
		const aliases = entries
			.filter((entry) => knownPlatforms.has(entry.platform))
			.map((entry) => ({ url: normalizeUrl(entry.url), songId }));
		if (aliases.length) await tx.insert(urlLookups).values(aliases).onConflictDoNothing();
	});
}

async function refreshLegacySong(songId: string): Promise<void> {
	const pending = refreshes.get(songId);
	if (pending) return pending;
	const refresh = (async () => {
		const song = await db.query.songs.findFirst({ where: eq(songs.id, songId) });
		if (!song || song.matchingVersion === MATCHING_VERSION) return;
		// Legacy lookup inserted the source first, before every cross-provider match.
		// UUIDs and platform names do not encode that provenance; SQLite rowid does.
		const [source] = await db
			.select()
			.from(platformLinks)
			.where(eq(platformLinks.songId, songId))
			.orderBy(sql`rowid`)
			.limit(1);
		if (!source) throw new Error('Cached song has no source URL');
		// Retired sources cannot be parsed again. Search using their stored metadata
		// without exposing the retired link or recreating its URL alias.
		const savedSource = knownPlatforms.has(source.platform)
			? undefined
			: {
					title: song.title,
					artistName: song.artistName,
					thumbnailUrl: song.thumbnailUrl,
					type: song.type,
					sourcePlatform: source.platform
				};
		await saveRecording(source.url, songId, true, savedSource);
	})();
	refreshes.set(songId, refresh);
	try {
		await refresh;
	} finally {
		refreshes.delete(songId);
	}
}

export async function getSongById(
	songId: string,
	fallbackPageUrl?: string
): Promise<SongResult | null> {
	let song = await db.query.songs.findFirst({ where: eq(songs.id, songId) });
	if (song && song.matchingVersion !== MATCHING_VERSION) {
		await refreshLegacySong(songId);
		song = await db.query.songs.findFirst({ where: eq(songs.id, songId) });
	}
	if (!song) return null;
	const links = await db.select().from(platformLinks).where(eq(platformLinks.songId, songId));
	const match = !isUuid(song.id) ? song.id.match(/^([a-z]+)-(.+)$/) : null;
	const shortId = match ? match[2] : song.id;
	const prefix = match ? match[1] : 's';
	return {
		id: shortId,
		title: song.title,
		artistName: song.artistName,
		thumbnailUrl: song.thumbnailUrl,
		type: song.type,
		pageUrl: song.pageUrl || fallbackPageUrl || `/${prefix}/${shortId}`,
		platforms: links
			.filter((link) => knownPlatforms.has(link.platform))
			.map((link) => ({
				platform: link.platform,
				url: link.url,
				nativeAppUriMobile: link.nativeAppUriMobile,
				nativeAppUriDesktop: link.nativeAppUriDesktop
			})),
		cached: true
	};
}

export async function lookupSong(inputUrl: string): Promise<SongResult> {
	const normalized = normalizeUrl(inputUrl);
	const cached = await db.query.urlLookups.findFirst({
		where: eq(urlLookups.url, normalized)
	});
	if (cached) {
		const result = await getSongById(cached.songId);
		// Refresh may have removed this alias because it belonged to a different
		// recording. Never return the old song merely because it used to own it.
		if (result?.platforms.some((link) => normalizeUrl(link.url) === normalized)) return result;
	}

	const extracted = extractNativeId(normalized);
	const songId = extracted ? `${extracted.prefix}-${extracted.id}` : crypto.randomUUID();
	// Native share identities can exist even if no alias was stored for this URL.
	const existing = await getSongById(songId);
	if (existing) return existing;
	await saveRecording(normalized, songId, false);
	const result = await getSongById(songId);
	if (!result) throw new Error('Song could not be saved');
	return { ...result, cached: false };
}
