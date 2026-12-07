<script lang="ts">
	import { resolve } from '$app/paths';
	import { authClient } from '$lib/auth-client';

	interface HistoryEntry {
		id: string;
		title: string;
		artist: string;
		album: string | null;
		albumArt: string | null;
		spotifyUrl: string | null;
		spotifyTrackId: string | null;
		playedAt: string;
	}

	const session = authClient.useSession();

	let history: HistoryEntry[] = $state([]);
	let loading = $state(true);
	let error = $state<string | null>(null);

	async function fetchHistory() {
		try {
			const res = await fetch('/api/history');
			if (!res.ok) throw new Error(`HTTP ${res.status}`);
			history = await res.json();
			error = null;
		} catch (e) {
			error = e instanceof Error ? e.message : 'Failed to fetch';
		} finally {
			loading = false;
		}
	}

	$effect(() => {
		if ($session.data?.user) {
			fetchHistory();
		}
	});

	function formatDate(dateStr: string): string {
		const date = new Date(dateStr);
		return date.toLocaleDateString('en-US', {
			month: 'short',
			day: 'numeric',
			year: 'numeric'
		});
	}

	function formatTime(dateStr: string): string {
		const date = new Date(dateStr);
		return date.toLocaleTimeString('en-US', {
			hour: 'numeric',
			minute: '2-digit'
		});
	}
</script>

<svelte:head>
	<title>Listening history — flup·song</title>
</svelte:head>

<div class="mx-auto w-full max-w-3xl px-4 py-8 text-foreground sm:py-12">
	<header class="mb-8">
		<p class="mb-2 text-xs font-medium tracking-widest text-primary uppercase">Your listening</p>
		<h1 class="text-3xl font-semibold tracking-tight sm:text-4xl">Listening history</h1>
		<p class="mt-2 text-sm text-muted-foreground">Your recently played tracks, all in one place.</p>
	</header>

	{#if $session.isPending}
		<div
			role="status"
			class="rounded-xl border border-border bg-card p-8 text-sm text-muted-foreground"
		>
			Loading…
		</div>
	{:else if !$session.data?.user}
		<div class="rounded-xl border border-border bg-card p-8">
			<p class="font-medium">Sign in to view your listening history.</p>
			<a
				href={resolve('/current')}
				class="mt-4 inline-flex min-h-9 items-center rounded-lg bg-primary px-4 text-sm font-medium text-primary-foreground hover:bg-primary-hover"
				>Go to now playing</a
			>
		</div>
	{:else if loading}
		<div
			role="status"
			class="rounded-xl border border-border bg-card p-8 text-sm text-muted-foreground"
		>
			Loading history…
		</div>
	{:else if error}
		<div
			role="alert"
			class="rounded-xl border border-border bg-destructive-soft p-4 text-destructive"
		>
			{error}
		</div>
	{:else if history.length === 0}
		<div class="rounded-xl border border-border bg-card p-8">
			<p class="font-medium">No listening history yet.</p>
			<p class="mt-2 text-sm text-muted-foreground">Play something on Spotify to start tracking.</p>
		</div>
	{:else}
		<div class="space-y-2">
			{#each history as entry (entry.id)}
				<div class="flex flex-wrap items-center gap-4 rounded-xl border border-border bg-card p-4">
					{#if entry.albumArt}
						<img
							src={entry.albumArt}
							alt={entry.album ?? ''}
							class="h-16 w-16 shrink-0 rounded-lg object-cover"
						/>
					{:else}
						<div class="h-16 w-16 shrink-0 rounded-lg bg-sunken"></div>
					{/if}
					<div class="min-w-0 flex-1 basis-32">
						{#if entry.spotifyUrl}
							<a
								href={entry.spotifyUrl}
								target="_blank"
								rel="external noopener noreferrer"
								class="inline-flex min-h-8 items-center rounded-lg font-semibold break-words hover:text-primary"
							>
								{entry.title}<span class="sr-only"> on Spotify (opens in a new tab)</span>
							</a>
						{:else}
							<p class="font-semibold break-words">{entry.title}</p>
						{/if}
						<p class="text-sm break-words text-muted-foreground">{entry.artist}</p>
						{#if entry.album}
							<p class="mt-1 text-xs break-words text-muted-foreground">{entry.album}</p>
						{/if}
					</div>
					<time datetime={entry.playedAt} class="text-xs text-muted-foreground sm:text-right">
						<span class="block">{formatDate(entry.playedAt)}</span>
						<span class="mt-1 block font-mono tabular-nums">{formatTime(entry.playedAt)}</span>
					</time>
				</div>
			{/each}
		</div>
	{/if}
</div>
