<script lang="ts">
	import { resolve } from '$app/paths';
	import { onMount } from 'svelte';

	interface NowPlayingData {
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
	}

	interface HistoryEntry {
		id: string;
		title: string;
		artist: string;
		album: string | null;
		albumArt: string | null;
		spotifyUrl: string | null;
		spotifyTrackId: string | null;
		youtubeUrl: string | null;
		playedAt: string;
	}

	interface SongRequest {
		id: string;
		title: string;
		artist: string;
		albumArt: string | null;
		spotifyUrl: string | null;
		spotifyTrackId: string | null;
		youtubeUrl: string | null;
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
		spotifyUrl: null,
		spotifyTrackId: null,
		youtubeUrl: null
	});

	let history: HistoryEntry[] = $state([]);
	let queue: SongRequest[] = $state([]);
	let error = $state<string | null>(null);

	function formatMs(ms: number): string {
		const totalSeconds = Math.floor(ms / 1000);
		const minutes = Math.floor(totalSeconds / 60);
		const seconds = totalSeconds % 60;
		return `${minutes}:${seconds.toString().padStart(2, '0')}`;
	}

	function timeAgo(iso: string): string {
		const diff = Date.now() - new Date(iso).getTime();
		const mins = Math.floor(diff / 60000);
		if (mins < 1) return 'just now';
		if (mins < 60) return `${mins}m ago`;
		const hrs = Math.floor(mins / 60);
		if (hrs < 24) return `${hrs}h ago`;
		return `${Math.floor(hrs / 24)}d ago`;
	}

	let progressText = $derived(
		nowPlaying.progress != null && nowPlaying.duration != null
			? `${formatMs(nowPlaying.progress)} / ${formatMs(nowPlaying.duration)}`
			: ''
	);

	async function fetchAll() {
		const [npRes, histRes] = await Promise.all([
			fetch('/api/current'),
			fetch('/api/history?limit=15')
		]);

		if (npRes.ok) {
			const json = await npRes.json();
			nowPlaying = json;
		}

		if (histRes.ok) {
			const all: HistoryEntry[] = await histRes.json();
			history = all.filter(
				(e) => nowPlaying.spotifyTrackId == null || e.spotifyTrackId !== nowPlaying.spotifyTrackId
			);
		}

		error = null;
	}

	onMount(() => {
		fetchAll();
		const interval = setInterval(fetchAll, 10000);
		return () => clearInterval(interval);
	});
</script>

<svelte:head>
	<title>Now playing — flup·song</title>
</svelte:head>

{#snippet trackLinks(spotifyUrl: string | null, youtubeUrl: string | null)}
	<div class="flex flex-wrap items-center gap-2">
		{#if spotifyUrl}
			<a
				href={spotifyUrl}
				target="_blank"
				rel="external noopener noreferrer"
				class="inline-flex min-h-8 items-center rounded-lg border border-input px-2 text-xs font-medium text-muted-foreground hover:bg-secondary hover:text-foreground"
				>Spotify<span class="sr-only"> (opens in a new tab)</span></a
			>
		{/if}
		{#if youtubeUrl}
			<a
				href={youtubeUrl}
				target="_blank"
				rel="external noopener noreferrer"
				class="inline-flex min-h-8 items-center rounded-lg border border-input px-2 text-xs font-medium text-muted-foreground hover:bg-secondary hover:text-foreground"
				>YouTube<span class="sr-only"> (opens in a new tab)</span></a
			>
		{/if}
	</div>
{/snippet}

<div class="mx-auto w-full max-w-3xl px-4 py-8 text-foreground sm:py-12">
	<header class="mb-8">
		<p class="mb-2 text-xs font-medium tracking-widest text-primary uppercase">Live listening</p>
		<h1 class="text-3xl font-semibold tracking-tight sm:text-4xl">Now playing</h1>
		<p class="mt-2 text-sm text-muted-foreground">
			The current track, upcoming requests, and recent plays.
		</p>
	</header>

	{#if nowPlaying.notConnected}
		<div class="rounded-xl border border-border bg-card p-8">
			<p class="font-medium">Spotify not connected.</p>
			<p class="mt-2 text-sm text-muted-foreground">
				Connect a Spotify account to show currently playing tracks.
			</p>
		</div>
	{:else}
		<section class="mb-8" aria-label="Current track">
			{#if nowPlaying.isPlaying && nowPlaying.title}
				<div class="flex flex-wrap items-center gap-4 rounded-xl border border-border bg-card p-6">
					{#if nowPlaying.albumArt}
						<img
							src={nowPlaying.albumArt}
							alt={nowPlaying.album ?? 'Album art'}
							class="h-16 w-16 shrink-0 rounded-lg object-cover"
						/>
					{:else}
						<div class="h-16 w-16 shrink-0 rounded-lg bg-sunken"></div>
					{/if}
					<div class="min-w-0 flex-1 basis-32">
						<p class="mb-2 text-xs font-medium text-primary">Playing</p>
						<p class="text-lg font-semibold break-words">{nowPlaying.title}</p>
						<p class="text-sm break-words text-muted-foreground">{nowPlaying.artist}</p>
						{#if progressText}
							<p class="mt-2 font-mono text-xs text-muted-foreground tabular-nums">
								{progressText}
							</p>
						{/if}
					</div>
					{@render trackLinks(nowPlaying.spotifyUrl, nowPlaying.youtubeUrl)}
				</div>
			{:else}
				<div class="rounded-xl border border-border bg-card p-6">
					<p class="font-medium">Nothing is playing right now.</p>
					<p class="mt-2 text-sm text-muted-foreground">
						Play something on Spotify and it'll show up here.
					</p>
				</div>
			{/if}
		</section>

		<section class="mb-8" aria-labelledby="queue-heading">
			<h2 id="queue-heading" class="mb-4 text-lg font-semibold tracking-tight">Queue</h2>
			{#if queue.length === 0}
				<p class="rounded-xl border border-border bg-sunken p-6 text-sm text-muted-foreground">
					No queued tracks.
				</p>
			{:else}
				<div class="space-y-2">
					{#each queue as req (req.id)}
						<div
							class="flex flex-wrap items-center gap-4 rounded-xl border border-border bg-card p-4"
						>
							{#if req.albumArt}
								<img src={req.albumArt} alt="" class="h-12 w-12 shrink-0 rounded-lg object-cover" />
							{/if}
							<div class="min-w-0 flex-1 basis-32">
								<p class="text-sm font-medium break-words">{req.title}</p>
								<p class="text-xs break-words text-muted-foreground">{req.artist}</p>
							</div>
							<div class="flex flex-wrap items-center gap-2">
								<span class="rounded-full bg-info-soft px-2 py-1 text-xs font-medium text-info-text"
									>Queued</span
								>
								<span class="text-xs break-words text-muted-foreground">{req.requestedBy}</span>
								{@render trackLinks(req.spotifyUrl, req.youtubeUrl)}
							</div>
						</div>
					{/each}
				</div>
			{/if}
		</section>

		<section class="mb-8" aria-labelledby="recent-heading">
			<h2 id="recent-heading" class="mb-4 text-lg font-semibold tracking-tight">Recently played</h2>
			{#if history.length === 0}
				<p class="rounded-xl border border-border bg-sunken p-6 text-sm text-muted-foreground">
					No history yet.
				</p>
			{:else}
				<div class="divide-y divide-border rounded-xl border border-border bg-card">
					{#each history.slice(0, 4) as entry (entry.id)}
						<div class="flex flex-wrap items-center gap-4 p-4">
							{#if entry.albumArt}
								<img
									src={entry.albumArt}
									alt=""
									class="h-12 w-12 shrink-0 rounded-lg object-cover"
								/>
							{/if}
							<div class="min-w-0 flex-1 basis-32">
								<p class="text-sm font-medium break-words">{entry.title}</p>
								<p class="text-xs break-words text-muted-foreground">{entry.artist}</p>
							</div>
							<time datetime={entry.playedAt} class="text-xs text-muted-foreground"
								>{timeAgo(entry.playedAt)}</time
							>
							{@render trackLinks(entry.spotifyUrl, entry.youtubeUrl)}
						</div>
					{/each}
				</div>
			{/if}
			<a
				href={resolve('/history')}
				class="mt-4 inline-flex min-h-8 items-center rounded-lg text-sm font-medium text-primary hover:underline"
				>View full history →</a
			>
		</section>

		{#if error}
			<div
				role="alert"
				class="rounded-xl border border-border bg-destructive-soft p-4 text-destructive"
			>
				{error}
			</div>
		{/if}
	{/if}
</div>
