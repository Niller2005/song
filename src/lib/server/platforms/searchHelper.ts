import type { SongMetadata } from './types';
import { matchesRecording } from './matching';

const approvedDomains = [
	'music.amazon.com',
	'amazon.com',
	'anghami.com',
	'audiomack.com',
	'audius.co',
	'boomplay.com',
	'deezer.com',
	'napster.com',
	'pandora.com',
	'soundcloud.com',
	'tidal.com',
	'music.yandex.ru',
	'music.yandex.com',
	'music.apple.com',
	'open.spotify.com',
	'youtube.com',
	'music.youtube.com'
];
const headers = {
	'User-Agent':
		'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
	Accept: 'text/html,application/xhtml+xml',
	'Accept-Language': 'en-US,en;q=0.5'
};
type RecordingMatch = { title: string; artist: string; type: 'song' | 'album' };

function isDomain(host: string, domain: string): boolean {
	return host === domain || host.endsWith(`.${domain}`);
}

function safeUrl(value: string, domains: readonly string[]): URL | null {
	try {
		const url = new URL(value);
		if (url.protocol !== 'https:' || url.username || url.password || url.port) return null;
		if (!approvedDomains.some((domain) => isDomain(url.hostname, domain))) return null;
		return domains.some((domain) => isDomain(url.hostname, domain)) ? url : null;
	} catch {
		return null;
	}
}

function decodeHtml(value: string): string {
	return value.replace(/&(#x[\da-f]+|#\d+|amp|quot|apos|lt|gt|nbsp);/gi, (entity, code: string) => {
		if (code[0] === '#') {
			const point =
				code[1].toLowerCase() === 'x' ? parseInt(code.slice(2), 16) : parseInt(code.slice(1), 10);
			return point > 0 && point <= 0x10ffff ? String.fromCodePoint(point) : entity;
		}
		return (
			({ amp: '&', quot: '"', apos: "'", lt: '<', gt: '>', nbsp: ' ' } as Record<string, string>)[
				code.toLowerCase()
			] ?? entity
		);
	});
}

async function fetchPage(url: string): Promise<string | null> {
	const response = await fetch(url, {
		headers,
		redirect: 'manual',
		signal: AbortSignal.timeout(6000)
	});
	// Never follow a search candidate's unchecked redirect destination.
	if (!response.ok || response.redirected) return null;
	return response.text();
}

async function searchCandidates(
	query: string,
	domains: readonly string[],
	pathPattern: RegExp
): Promise<string[]> {
	const html = await fetchPage(`https://html.duckduckgo.com/html/?q=${encodeURIComponent(query)}`);
	if (!html) return [];
	const urls = new Set<string>();
	const consider = (value: string) => {
		const url = safeUrl(decodeHtml(value), domains);
		pathPattern.lastIndex = 0;
		if (!url || !pathPattern.test(url.pathname)) return;
		url.hash = '';
		urls.add(url.href);
	};
	for (const match of html.matchAll(/uddg=([^&"'>]+)/g)) {
		try {
			consider(decodeURIComponent(match[1]));
		} catch {
			// A malformed search-result escape is not a candidate.
		}
		if (urls.size >= 5) break;
	}
	if (urls.size < 5) {
		for (const match of html.matchAll(/href=["']([^"']+)["']/g)) {
			consider(match[1]);
			if (urls.size >= 5) break;
		}
	}
	return [...urls];
}

function parseMetadata(
	html: string,
	sourcePlatform: string,
	expected?: RecordingMatch
): SongMetadata | null {
	const meta = new Map<string, string>();
	for (const tag of html.matchAll(/<meta\b[^>]*>/gi)) {
		const attributes = new Map<string, string>();
		for (const attribute of tag[0].matchAll(/([\w:-]+)\s*=\s*(["'])(.*?)\2/gs)) {
			attributes.set(attribute[1].toLowerCase(), decodeHtml(attribute[3]));
		}
		const key = attributes.get('property') ?? attributes.get('name');
		const content = attributes.get('content');
		if (key && content && !meta.has(key.toLowerCase())) meta.set(key.toLowerCase(), content);
	}
	const clean = (text: string) =>
		text
			.replace(
				/\s+(?:on\s+(?:Pandora|Amazon Music|Yandex(?: Music)?|Napster|Audiomack|Audius|Anghami|Boomplay|TIDAL|SoundCloud)|[|–—-]\s+(?:TIDAL|SoundCloud|Amazon Music))\s*$/i,
				''
			)
			.trim();
	const ogType = meta.get('og:type');
	const declaredType = ogType?.includes('album')
		? 'album'
		: ogType?.includes('song')
			? 'song'
			: undefined;
	if (expected && declaredType && expected.type !== declaredType) return null;
	const pairs: { title: string; artistName: string; type?: 'song' | 'album' }[] = [];
	const ogTitle = meta.get('og:title') ?? meta.get('twitter:title');
	const artist = [
		'og:audio:artist',
		'music:artist',
		'music:musician_description',
		'music:creator',
		'music:musician'
	]
		.map((key) => meta.get(key))
		.find((name) => name && !/^(?:[a-z][\w+.-]*:|\/)/i.test(name));
	const documentTitle = html.match(/<title\b[^>]*>([^<]+)<\/title>/i)?.[1];
	for (const text of [ogTitle, documentTitle ? decodeHtml(documentTitle) : undefined]) {
		if (!text) continue;
		const title = clean(text);
		if (artist) pairs.push({ title, artistName: clean(artist) });
		// Prefer the actual OG recording title before the document-title fallback.
		for (const separator of [' by ', ' - ', ' | ', ' — ', ' – ']) {
			let offset = title.indexOf(separator);
			while (offset !== -1) {
				const left = title.slice(0, offset).trim();
				const right = title.slice(offset + separator.length).trim();
				if (separator === ' by ') pairs.push({ title: left, artistName: right });
				else {
					pairs.push({ title: right, artistName: left });
					pairs.push({ title: left, artistName: right });
				}
				offset = title.indexOf(separator, offset + separator.length);
			}
		}
	}
	const addStructured = (value: unknown): void => {
		if (Array.isArray(value)) {
			for (const item of value) addStructured(item);
			return;
		}
		if (!value || typeof value !== 'object') return;
		const node = value as Record<string, unknown>;
		if (Array.isArray(node['@graph'])) addStructured(node['@graph']);
		const types = Array.isArray(node['@type']) ? node['@type'] : [node['@type']];
		const type = types.includes('MusicRecording')
			? 'song'
			: types.includes('MusicAlbum')
				? 'album'
				: undefined;
		if (!type || typeof node.name !== 'string') return;
		const byArtist = Array.isArray(node.byArtist) ? node.byArtist : [node.byArtist];
		for (const entry of byArtist) {
			const name =
				typeof entry === 'string'
					? entry
					: entry && typeof entry === 'object' && 'name' in entry
						? entry.name
						: null;
			if (typeof name === 'string' && !/^(?:[a-z][\w+.-]*:|\/)/i.test(name)) {
				pairs.push({ title: node.name, artistName: name, type });
			}
		}
	};
	for (const script of html.matchAll(
		/<script\b[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi
	)) {
		try {
			addStructured(JSON.parse(script[1]));
		} catch {
			// Invalid JSON-LD does not make the other page metadata unusable.
		}
	}
	const pair = expected
		? pairs.find(
				(candidate) =>
					(!candidate.type || candidate.type === expected.type) &&
					matchesRecording(expected.title, expected.artist, candidate.title, candidate.artistName)
			)
		: pairs[0];
	if (!pair && (!ogTitle || expected)) return null;
	return {
		title: pair?.title ?? clean(ogTitle!),
		artistName: pair?.artistName ?? 'Unknown Artist',
		thumbnailUrl: meta.get('og:image') ?? meta.get('twitter:image') ?? null,
		type: pair?.type ?? declaredType ?? 'song',
		sourcePlatform
	};
}

export async function searchVerifiedWeb(
	query: string,
	filterDomain: string | readonly string[],
	match: { title: string; artist: string; type: 'song' | 'album' },
	pathPattern: RegExp
): Promise<{ url: string; title: string; artistName: string } | null> {
	const domains = typeof filterDomain === 'string' ? [filterDomain] : filterDomain;
	try {
		const urls = await searchCandidates(query, domains, pathPattern);
		// Keep both the shortlist and concurrent candidate requests bounded.
		const results = await Promise.all(
			urls.map(async (url) => {
				try {
					const html = await fetchPage(url);
					const metadata = html ? parseMetadata(html, '', match) : null;
					return metadata ? { url, title: metadata.title, artistName: metadata.artistName } : null;
				} catch {
					return null;
				}
			})
		);
		return results.find((result) => result !== null) ?? null;
	} catch {
		return null;
	}
}

export async function parseOpenGraph(
	url: string,
	sourcePlatform: string
): Promise<SongMetadata | null> {
	const candidate = safeUrl(url, approvedDomains);
	if (!candidate) return null;
	try {
		const html = await fetchPage(candidate.href);
		return html ? parseMetadata(html, sourcePlatform) : null;
	} catch (err) {
		console.error(`parseOpenGraph failed for URL "${url}":`, err);
		return null;
	}
}
