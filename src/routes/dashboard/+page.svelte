<script lang="ts">
	import { LogIn } from '@lucide/svelte';
	import { authClient } from '$lib/auth-client';
	import type { PageData } from './$types';

	let { data }: { data: PageData } = $props();

	const session = authClient.useSession();

	interface NowPlayingData {
		isPlaying: boolean;
		title: string | null;
		artist: string | null;
		album: string | null;
		albumArt: string | null;
		progress: number | null;
		duration: number | null;
		spotifyUrl: string | null;
		notConnected?: boolean;
	}

	interface SongRequest {
		id: string;
		title: string;
		artist: string;
		albumArt: string | null;
		spotifyUrl: string | null;
		spotifyTrackId: string | null;
		status: 'pending' | 'queued' | 'playing' | 'played';
		requestedBy: string;
		requestedAt: string;
	}

	let nowPlaying: NowPlayingData = $state({
		isPlaying: false,
		title: null,
		artist: null,
		album: null,
		albumArt: null,
		progress: null,
		duration: null,
		spotifyUrl: null
	});

	let requests: SongRequest[] = $state([]);
	let npError = $state<string | null>(null);
	let reqError = $state<string | null>(null);
	let copiedOverlay = $state(false);
	let copiedRequest = $state(false);
	let queuingId = $state<string | null>(null);
	let queuingError = $state<string | null>(null);

	function formatMs(ms: number): string {
		const totalSeconds = Math.floor(ms / 1000);
		const minutes = Math.floor(totalSeconds / 60);
		const seconds = totalSeconds % 60;
		return `${minutes}:${seconds.toString().padStart(2, '0')}`;
	}

	let progressText = $derived(
		nowPlaying.progress != null && nowPlaying.duration != null
			? `${formatMs(nowPlaying.progress)} / ${formatMs(nowPlaying.duration)}`
			: ''
	);

	async function fetchNowPlaying() {
		try {
			const res = await fetch('/api/current');
			if (!res.ok) throw new Error(`HTTP ${res.status}`);
			const json = await res.json();
			if (!json.notConnected) {
				nowPlaying = json;
			}
			npError = null;
		} catch (e) {
			npError = e instanceof Error ? e.message : 'Failed to fetch';
		}
	}

	async function fetchRequests() {
		try {
			const res = await fetch('/api/requests');
			if (!res.ok) throw new Error(`HTTP ${res.status}`);
			const json: SongRequest[] = await res.json();
			requests = json;
			reqError = null;
		} catch (e) {
			reqError = e instanceof Error ? e.message : 'Failed to fetch';
		}
	}

	$effect(() => {
		if ($session.data?.user) {
			fetchNowPlaying();
			fetchRequests();
			const npInterval = setInterval(fetchNowPlaying, 10000);
			const reqInterval = setInterval(fetchRequests, 30000);
			return () => {
				clearInterval(npInterval);
				clearInterval(reqInterval);
			};
		}
	});

	function copyToClipboard(text: string, type: 'overlay' | 'request') {
		navigator.clipboard.writeText(text).then(() => {
			if (type === 'overlay') {
				copiedOverlay = true;
				setTimeout(() => (copiedOverlay = false), 2000);
			} else {
				copiedRequest = true;
				setTimeout(() => (copiedRequest = false), 2000);
			}
		});
	}

	async function signOut() {
		await authClient.signOut();
	}

	async function queueRequest(id: string) {
		queuingId = id;
		queuingError = null;
		try {
			const res = await fetch(`/api/requests/${id}`, { method: 'PATCH' });
			if (!res.ok) {
				const body = await res.json();
				throw new Error(body.error ?? `HTTP ${res.status}`);
			}
			const updated: SongRequest = await res.json();
			requests = requests.map((r) => (r.id === id ? updated : r));
		} catch (e) {
			queuingError = e instanceof Error ? e.message : 'Failed to queue';
		} finally {
			queuingId = null;
		}
	}

	let requestCount = $derived(requests.filter((r) => r.status === 'pending').length);
</script>

<svelte:head>
	<title>Dashboard — flup·song</title>
</svelte:head>

{#if $session.data?.user}
	<div class="mx-auto w-full max-w-5xl px-4 py-8 text-foreground sm:px-6 sm:py-12">
		<header class="mb-8 flex flex-wrap items-center justify-between gap-4">
			<div class="min-w-0">
				<h1 class="text-3xl font-semibold tracking-tight">Dashboard</h1>
				<p class="mt-2 text-sm break-words text-muted-foreground">{$session.data.user.name}</p>
			</div>
			<button
				onclick={signOut}
				class="inline-flex min-h-8 items-center justify-center rounded-lg border border-input bg-secondary px-4 py-1 text-sm font-medium text-secondary-foreground hover:bg-secondary-hover"
			>
				Sign out
			</button>
		</header>

		<div class="grid gap-6 lg:grid-cols-2">
			<section
				aria-labelledby="now-playing-heading"
				class="min-w-0 rounded-xl border border-border bg-card p-4 sm:p-6"
			>
				<h2 id="now-playing-heading" class="mb-4 text-lg font-semibold">Now playing</h2>

				{#if npError}
					<p role="alert" class="rounded-lg bg-destructive-soft px-4 py-2 text-sm text-destructive">
						{npError}
					</p>
				{:else if nowPlaying.isPlaying && nowPlaying.title}
					<div class="flex items-start gap-4">
						{#if nowPlaying.albumArt}
							<img
								src={nowPlaying.albumArt}
								alt={nowPlaying.album ?? 'Album art'}
								class="h-16 w-16 shrink-0 rounded-lg object-cover sm:h-20 sm:w-20"
							/>
						{/if}
						<div class="min-w-0 flex-1">
							<p class="font-semibold break-words">{nowPlaying.title}</p>
							<p class="mt-1 text-sm break-words text-muted-foreground">{nowPlaying.artist}</p>
							{#if nowPlaying.album}
								<p class="mt-1 text-xs break-words text-muted-foreground">{nowPlaying.album}</p>
							{/if}
							{#if progressText}
								<p class="mt-2 font-mono text-xs text-muted-foreground tabular-nums">
									{progressText}
								</p>
							{/if}
							{#if nowPlaying.spotifyUrl}
								<a
									href={nowPlaying.spotifyUrl}
									target="_blank"
									rel="external noopener noreferrer"
									class="mt-4 inline-flex min-h-8 items-center justify-center rounded-lg border border-input bg-secondary px-4 py-1 text-sm font-medium text-secondary-foreground hover:bg-secondary-hover"
								>
									Open in Spotify
								</a>
							{/if}
						</div>
					</div>
				{:else if nowPlaying.notConnected}
					<div class="rounded-xl bg-sunken p-6 text-center">
						<p class="text-sm text-muted-foreground">Spotify not connected</p>
						<button
							onclick={() =>
								authClient.signIn.social({ provider: 'spotify', callbackURL: '/dashboard' })}
							class="mt-4 inline-flex min-h-8 items-center justify-center rounded-lg bg-primary px-4 py-1 text-sm font-medium text-primary-foreground hover:bg-primary-hover"
						>
							Connect Spotify
						</button>
					</div>
				{:else}
					<p class="rounded-xl bg-sunken p-6 text-sm text-muted-foreground">
						Nothing playing right now.
					</p>
				{/if}
			</section>

			<section
				aria-labelledby="overlay-heading"
				class="min-w-0 rounded-xl border border-border bg-card p-4 sm:p-6"
			>
				<h2 id="overlay-heading" class="mb-4 text-lg font-semibold">Overlay</h2>

				{#if data.overlayUrl}
					<p class="mb-2 text-sm text-muted-foreground">Use this URL as a Browser Source in OBS:</p>
					<div class="flex min-w-0 flex-wrap items-center gap-2">
						<code
							class="min-w-0 flex-1 basis-48 rounded-lg border border-border bg-sunken px-4 py-2 font-mono text-xs break-all"
						>
							{data.overlayUrl}
						</code>
						<button
							onclick={() => copyToClipboard(data.overlayUrl!, 'overlay')}
							aria-label={copiedOverlay ? 'Overlay URL copied' : 'Copy overlay URL'}
							class="inline-flex min-h-8 shrink-0 items-center justify-center rounded-lg border border-input bg-secondary px-4 py-1 text-sm font-medium text-secondary-foreground hover:bg-secondary-hover"
						>
							{copiedOverlay ? 'Copied!' : 'Copy'}
						</button>
					</div>
					<p class="mt-2 text-xs text-muted-foreground">
						Width: 420px · Height: 120px · Transparent background
					</p>
				{:else}
					<div class="rounded-lg bg-warning-soft px-4 py-2">
						<p class="text-sm text-warning-text">
							Set <code class="rounded bg-sunken px-1 font-mono text-xs break-all"
								>NOW_PLAYING_API_KEY</code
							> in your Vercel environment variables to enable the overlay.
						</p>
					</div>
				{/if}

				{#if data.requestUrl}
					<p class="mt-6 mb-2 text-sm text-muted-foreground">Song request submission URL:</p>
					<div class="flex min-w-0 flex-wrap items-center gap-2">
						<code
							class="min-w-0 flex-1 basis-48 rounded-lg border border-border bg-sunken px-4 py-2 font-mono text-xs break-all"
						>
							{data.requestUrl}
						</code>
						<button
							onclick={() => copyToClipboard(data.requestUrl!, 'request')}
							aria-label={copiedRequest ? 'Song request URL copied' : 'Copy song request URL'}
							class="inline-flex min-h-8 shrink-0 items-center justify-center rounded-lg border border-input bg-secondary px-4 py-1 text-sm font-medium text-secondary-foreground hover:bg-secondary-hover"
						>
							{copiedRequest ? 'Copied!' : 'Copy'}
						</button>
					</div>
				{/if}
			</section>
		</div>

		<section
			aria-labelledby="requests-heading"
			class="mt-6 rounded-xl border border-border bg-card p-4 sm:p-6"
		>
			<div class="mb-4 flex flex-wrap items-center justify-between gap-4">
				<div>
					<h2 id="requests-heading" class="text-lg font-semibold">Song requests</h2>
					<p class="mt-1 text-sm text-muted-foreground">
						<span class="font-mono tabular-nums">{requestCount}</span> pending {requestCount === 1
							? 'request'
							: 'requests'}
					</p>
				</div>
				{#if data.requestUrl}
					<button
						onclick={() => copyToClipboard(data.requestUrl!, 'request')}
						class="inline-flex min-h-8 items-center justify-center rounded-lg border border-input bg-secondary px-4 py-1 text-sm font-medium text-secondary-foreground hover:bg-secondary-hover"
					>
						{copiedRequest ? 'Copied!' : 'Copy URL'}
					</button>
				{/if}
			</div>

			{#if queuingError}
				<p
					role="alert"
					class="mb-4 rounded-lg bg-destructive-soft px-4 py-2 text-sm text-destructive"
				>
					{queuingError}
				</p>
			{/if}

			{#if reqError}
				<p role="alert" class="rounded-lg bg-destructive-soft px-4 py-2 text-sm text-destructive">
					{reqError}
				</p>
			{:else if requests.length === 0}
				<div class="rounded-xl bg-sunken px-4 py-8 text-center">
					<p class="text-sm text-muted-foreground">No requests yet.</p>
					<p class="mt-2 text-xs text-muted-foreground">
						Share your request URL so viewers can submit songs.
					</p>
				</div>
			{:else}
				<ul class="divide-y divide-border">
					{#each requests as req (req.id)}
						<li class="flex flex-wrap items-center gap-4 py-4">
							{#if req.albumArt}
								<img src={req.albumArt} alt="" class="h-12 w-12 shrink-0 rounded-lg object-cover" />
							{/if}
							<div class="min-w-0 flex-1 basis-32">
								<p class="text-sm font-medium break-words">{req.title}</p>
								<p class="mt-1 text-xs break-words text-muted-foreground">{req.artist}</p>
								<p class="mt-2 text-xs break-words text-muted-foreground">{req.requestedBy}</p>
							</div>
							<div class="flex flex-wrap items-center gap-2">
								{#if req.status === 'pending'}
									{#if req.spotifyTrackId}
										<button
											onclick={() => queueRequest(req.id)}
											disabled={queuingId === req.id}
											aria-label={`Queue ${req.title}`}
											class="inline-flex min-h-8 items-center justify-center rounded-lg bg-primary px-4 py-1 text-sm font-medium text-primary-foreground hover:bg-primary-hover disabled:cursor-not-allowed disabled:opacity-50"
										>
											{queuingId === req.id ? 'Queuing…' : 'Queue'}
										</button>
									{/if}
									<span
										class="inline-flex min-h-6 items-center rounded-full bg-warning-soft px-2 text-xs font-medium text-warning-text"
									>
										pending
									</span>
								{:else if req.status === 'queued'}
									<span
										class="inline-flex min-h-6 items-center rounded-full bg-info-soft px-2 text-xs font-medium text-info-text"
									>
										queued
									</span>
								{:else if req.status === 'playing'}
									<span
										class="inline-flex min-h-6 items-center rounded-full bg-success-soft px-2 text-xs font-medium text-success-text"
									>
										playing
									</span>
								{:else}
									<span
										class="inline-flex min-h-6 items-center rounded-full bg-secondary px-2 text-xs font-medium text-muted-foreground"
									>
										played
									</span>
								{/if}
							</div>
						</li>
					{/each}
				</ul>
			{/if}
		</section>
	</div>
{:else}
	<div class="mx-auto w-full max-w-md px-4 py-12 text-foreground sm:px-6">
		<section class="rounded-xl border border-border bg-card p-6">
			<h1 class="text-3xl font-semibold tracking-tight">Dashboard</h1>
			<p class="mt-4 text-sm text-muted-foreground">
				Sign in with Spotify to manage your stream tools.
			</p>
			<button
				onclick={() => authClient.signIn.social({ provider: 'spotify', callbackURL: '/dashboard' })}
				class="mt-6 inline-flex min-h-9 items-center justify-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary-hover"
			>
				<LogIn class="h-4 w-4" aria-hidden="true" />
				Sign in with Spotify
			</button>
		</section>
	</div>
{/if}
