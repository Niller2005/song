import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
	selectBestVideo,
	youtube,
	youtubeMusic,
	type CandidateVideo
} from '../src/lib/server/platforms/youtube';
import { searchVerifiedWeb } from '../src/lib/server/platforms/searchHelper';

const video = (title: string, uploader: string): CandidateVideo => ({
	id: '_Jk1hYiG6r4',
	title,
	uploader
});

const choose = (...candidates: CandidateVideo[]) =>
	selectBestVideo(candidates, 'SAiiLOR', 'HABITS - SPEED GARAGE');

test('rejects another recording by the same artist', () => {
	assert.equal(choose(video('MAYBE (UKG / SPEED GARAGE)', 'SAiiLOR - Topic')), null);
});

test('requires the requested edition and artist', () => {
	assert.equal(
		choose(
			video('HABITS', 'SAiiLOR - Topic'),
			video('HABITS (SPEED GARAGE)', 'Someone Else'),
			video('HABITS (SPEED GARAGE) cover', 'SAiiLOR - Topic')
		),
		null
	);
});

test('accepts equivalent title punctuation and an official artist channel', () => {
	const habit = video('HABITS (SPEED GARAGE)', 'SAiiLOR - Topic');
	assert.equal(choose(video('MAYBE (UKG / SPEED GARAGE)', 'SAiiLOR - Topic'), habit), habit);
});

test('rejects a video when the authoritative title disagrees with search metadata', async (t) => {
	const originalFetch = globalThis.fetch;
	t.after(() => {
		globalThis.fetch = originalFetch;
	});
	globalThis.fetch = async (input) => {
		const url = new URL(String(input));
		if (url.pathname === '/results') {
			return new Response(
				'"videoRenderer":{"videoId":"_Jk1hYiG6r4","title":{"runs":[{"text":"HABITS (SPEED GARAGE)"}]},"ownerText":{"runs":[{"text":"SAiiLOR - Topic"}]}}'
			);
		}
		if (url.pathname === '/oembed') {
			return Response.json({ title: 'MAYBE (UKG / SPEED GARAGE)', author_name: 'SAiiLOR - Topic' });
		}
		return new Response(null, { status: 503 });
	};
	assert.equal(await youtube.search('HABITS - SPEED GARAGE', 'SAiiLOR'), null);
});

test('finds the original release on both YouTube services from the Music catalog', async (t) => {
	const originalFetch = globalThis.fetch;
	t.after(() => {
		globalThis.fetch = originalFetch;
	});

	const catalogEntry = (videoId: string, title: string) => ({
		musicResponsiveListItemRenderer: {
			playlistItemData: { videoId },
			flexColumns: [
				{ musicResponsiveListItemFlexColumnRenderer: { text: { runs: [{ text: title }] } } },
				{
					musicResponsiveListItemFlexColumnRenderer: {
						text: {
							runs: [
								{ text: 'Sang' },
								{
									text: 'SAiiLOR',
									navigationEndpoint: {
										browseEndpoint: {
											browseEndpointContextSupportedConfigs: {
												browseEndpointContextMusicConfig: { pageType: 'MUSIC_PAGE_TYPE_ARTIST' }
											}
										}
									}
								}
							]
						}
					}
				}
			]
		}
	});
	const entries = [
		catalogEntry('74WC-o_J0ws', 'HABITS (SPEED GARAGE - sped up)'),
		catalogEntry(
			'aYoVGA_q4Vk',
			'SAiiLOR - Habits by Tove Lo | UKG / Speed Garage Remix Lyric Video'
		),
		catalogEntry('6fn9cmsL2w4', 'HABITS (SPEED GARAGE)')
	];
	const payload = JSON.stringify({ contents: entries }).replace(
		/[^a-zA-Z0-9 ]/g,
		(character) => `\\x${character.charCodeAt(0).toString(16).padStart(2, '0')}`
	);

	globalThis.fetch = async (input) => {
		const url = new URL(String(input));
		if (url.hostname === 'music.youtube.com' && url.pathname === '/search') {
			return new Response(
				`<script>initialData.push({path:'\\/search',data:'${payload}'});</script>`
			);
		}
		if (
			url.pathname === '/oembed' &&
			new URL(url.searchParams.get('url')!).searchParams.get('v') === '6fn9cmsL2w4'
		) {
			return Response.json({ title: 'HABITS (SPEED GARAGE)', author_name: 'SAiiLOR - Topic' });
		}
		return new Response(null, { status: 404 });
	};

	const results = await Promise.all(
		[youtube, youtubeMusic].map((provider) => provider.search('HABITS - SPEED GARAGE', 'SAiiLOR'))
	);
	assert.deepEqual(
		results.map((result) => result?.url),
		['https://www.youtube.com/watch?v=6fn9cmsL2w4', 'https://music.youtube.com/watch?v=6fn9cmsL2w4']
	);
});

test('web results must be the right entity and agree with the destination metadata', async (t) => {
	const originalFetch = globalThis.fetch;
	t.after(() => {
		globalThis.fetch = originalFetch;
	});
	globalThis.fetch = async (input) => {
		const url = new URL(String(input));
		if (url.hostname === 'html.duckduckgo.com') {
			return new Response(
				['/artist/1', '/album/2', '/track/3', '/track/4']
					.map((path) => `<a href="https://tidal.com${path}">Result</a>`)
					.join('')
			);
		}
		if (url.pathname === '/track/3') {
			return new Response('<meta property="og:title" content="SAiiLOR - MAYBE (SPEED GARAGE)">');
		}
		assert.equal(url.pathname, '/track/4');
		return new Response('<meta property="og:title" content="SAiiLOR - HABITS (SPEED GARAGE)">');
	};
	const result = await searchVerifiedWeb(
		'HABITS - SPEED GARAGE SAiiLOR Tidal',
		'tidal.com',
		{ title: 'HABITS - SPEED GARAGE', artist: 'SAiiLOR', type: 'song' },
		/^\/track\/\d+$/
	);
	assert.equal(result?.url, 'https://tidal.com/track/4');
});
