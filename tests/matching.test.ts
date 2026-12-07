import assert from 'node:assert/strict';
import { test } from 'node:test';
import { selectBestVideo, youtube, type CandidateVideo } from '../src/lib/server/platforms/youtube';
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
