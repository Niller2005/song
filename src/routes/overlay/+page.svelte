<script lang="ts">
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
	}

	let data: NowPlayingData = $state({
		isPlaying: false,
		title: null,
		artist: null,
		album: null,
		albumArt: null,
		progress: null,
		duration: null,
		spotifyUrl: null
	});

	const apiKey =
		typeof window !== 'undefined' ? new URLSearchParams(window.location.search).get('key') : null;
	const apiUrl = apiKey ? `/api/current?key=${encodeURIComponent(apiKey)}` : '/api/current';

	async function fetchNowPlaying() {
		try {
			const res = await fetch(apiUrl);
			if (!res.ok) return;
			const json = await res.json();
			if (json.notConnected) return;

			data = json;
		} catch {
			// Silent fail for overlay
		}
	}

	onMount(() => {
		fetchNowPlaying();
		const interval = setInterval(fetchNowPlaying, 5000);
		return () => clearInterval(interval);
	});
</script>

<svelte:head>
	<title>Now playing overlay — flup·song</title>
</svelte:head>

<div class="song-overlay overlay-container">
	{#if data.isPlaying && data.title}
		<div class="now-playing rounded-xl">
			{#if data.albumArt}
				<img src={data.albumArt} alt="" class="album-art" />
			{/if}
			<div class="track-info">
				<p class="label">Now playing</p>
				<p class="title">{data.title}</p>
				<p class="artist">{data.artist}</p>
			</div>
		</div>
	{/if}
</div>

<style>
	:global(html:has(.song-overlay)),
	:global(body:has(.song-overlay)) {
		background: transparent !important;
	}

	:global(body:has(.song-overlay)) {
		margin: 0;
		padding: 0;
		overflow: hidden;
	}

	.overlay-container {
		position: fixed;
		bottom: 32px;
		left: 32px;
		right: 32px;
		font-family: var(--font-sans);
	}

	.now-playing {
		display: flex;
		align-items: center;
		gap: 16px;
		width: fit-content;
		max-width: min(100%, 420px);
		background: var(--card);
		color: var(--foreground);
		border: 1px solid var(--border);
		padding: 16px;
	}

	.album-art {
		width: 64px;
		height: 64px;
		border-radius: var(--radius);
		object-fit: cover;
		flex-shrink: 0;
	}

	.track-info {
		min-width: 0;
	}

	.label {
		margin: 0 0 4px;
		color: var(--primary);
		font-size: 12px;
		font-weight: 500;
	}

	.title {
		margin: 0;
		font-size: 16px;
		font-weight: 600;
		overflow-wrap: anywhere;
	}

	.artist {
		margin: 4px 0 0;
		font-size: 14px;
		color: var(--muted-foreground);
		overflow-wrap: anywhere;
	}

	@media (max-width: 480px) {
		.overlay-container {
			bottom: 16px;
			left: 16px;
			right: 16px;
		}

		.album-art {
			width: 48px;
			height: 48px;
		}
	}
</style>
