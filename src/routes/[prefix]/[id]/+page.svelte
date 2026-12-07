<script lang="ts">
	import { enhance } from '$app/forms';
	import { ArrowUpRight, LoaderCircle } from '@lucide/svelte';
	import type { PageData, ActionData } from './$types';

	let { data, form }: { data: PageData; form: ActionData } = $props();

	let loading = $state(false);

	const platformNames: Record<string, string> = {
		spotify: 'Spotify',
		appleMusic: 'Apple Music',
		youtube: 'YouTube',
		youtubeMusic: 'YouTube Music',
		deezer: 'Deezer',
		tidal: 'Tidal',
		amazonMusic: 'Amazon Music',
		soundcloud: 'SoundCloud',
		napster: 'Napster',
		pandora: 'Pandora',
		audiomack: 'Audiomack',
		anghami: 'Anghami',
		boomplay: 'Boomplay',
		itunes: 'iTunes',
		yandex: 'Yandex Music'
	};

	// Provider destinations keep their own colors rather than the app's action accent.
	const platformColors: Record<string, string> = {
		spotify: 'bg-green-600 text-black hover:bg-green-500',
		appleMusic: 'bg-pink-600 text-black hover:bg-pink-500',
		youtube: 'bg-red-600 text-white hover:bg-red-500 hover:text-black',
		youtubeMusic: 'bg-red-700 text-white hover:bg-red-600',
		deezer: 'bg-purple-600 text-white hover:bg-purple-500 hover:text-black',
		tidal: 'bg-sky-700 text-white hover:bg-sky-600 hover:text-black',
		amazonMusic: 'bg-blue-600 text-white hover:bg-blue-500 hover:text-black',
		soundcloud: 'bg-orange-500 text-black hover:bg-orange-400',
		itunes: 'bg-pink-500 text-black hover:bg-pink-400'
	};

	function getPlatformName(platform: string): string {
		return platformNames[platform] ?? platform;
	}

	let error = $derived(form && 'error' in form ? form.error : null);
	let song = $derived(data.song);
</script>

<svelte:head>
	<title>{song.title} — flup·song</title>
</svelte:head>

<div class="mx-auto w-full max-w-2xl space-y-8 px-4 py-8 sm:py-12">
	{#if song}
		<section
			aria-labelledby="song-title"
			class="space-y-6 rounded-xl border border-border bg-card p-4 sm:p-6"
		>
			<div class="flex items-start gap-4 sm:gap-6">
				{#if song.thumbnailUrl}
					<img
						src={song.thumbnailUrl}
						alt="{song.title} cover"
						width="128"
						height="128"
						class="size-24 shrink-0 rounded-lg object-cover sm:size-32"
					/>
				{/if}
				<header class="min-w-0 space-y-2">
					<span
						class="inline-flex rounded-full bg-secondary px-2 py-1 text-xs text-muted-foreground"
					>
						{song.type}
					</span>
					<h1 id="song-title" class="text-2xl font-semibold tracking-tight break-words sm:text-3xl">
						{song.title}
					</h1>
					<p class="break-words text-muted-foreground">{song.artistName}</p>
				</header>
			</div>

			<div class="space-y-4 border-t border-border pt-6">
				<div class="space-y-1">
					<h2 class="text-sm font-semibold">Listen on your service</h2>
					<p class="text-sm text-muted-foreground">Provider links open in a new tab.</p>
				</div>
				<div class="grid gap-2 sm:grid-cols-2">
					{#each song.platforms as link (link.platform)}
						{@const colors = platformColors[link.platform]}
						<a
							href={link.url}
							target="_blank"
							rel="external noopener noreferrer"
							class={[
								'flex min-h-9 items-center justify-between gap-4 rounded-lg border px-4 py-2 text-sm font-medium transition-colors duration-150 ease-out',
								colors
									? `border-transparent ${colors}`
									: 'border-input bg-background hover:bg-secondary'
							]}
						>
							<span>{getPlatformName(link.platform)}</span>
							<ArrowUpRight class="size-4 shrink-0" aria-hidden="true" />
							<span class="sr-only">(opens in a new tab)</span>
						</a>
					{/each}
				</div>
			</div>
		</section>
	{:else}
		<header class="space-y-2">
			<h1 class="text-3xl font-semibold tracking-tight">Find your music everywhere</h1>
			<p class="text-muted-foreground">Paste a music link to find it on other services.</p>
		</header>
	{/if}

	<form
		method="POST"
		action="?/lookup"
		use:enhance={() => {
			loading = true;
			return async ({ update }) => {
				try {
					await update();
				} finally {
					loading = false;
				}
			};
		}}
		aria-busy={loading}
		class="space-y-4 rounded-xl border border-border bg-card p-4 sm:p-6"
	>
		<div class="space-y-2">
			<h2 class="text-base font-semibold">Find another song or album</h2>
			<label for="music-url" class="block text-sm font-medium">Music link</label>
			<p id="music-url-hint" class="text-sm text-muted-foreground">
				Paste a Spotify, Apple Music, YouTube, or other music link.
			</p>
			<div class="flex flex-col gap-2 sm:flex-row">
				<input
					id="music-url"
					type="url"
					name="url"
					placeholder="https://open.spotify.com/track/…"
					value={form?.url ?? ''}
					required
					aria-describedby={error ? 'music-url-hint lookup-error' : 'music-url-hint'}
					aria-invalid={error ? true : undefined}
					class="h-9 min-w-0 rounded-lg border border-input bg-sunken px-4 text-base text-foreground placeholder:text-muted-foreground aria-invalid:border-destructive sm:flex-1 sm:text-sm"
				/>
				<button
					type="submit"
					disabled={loading}
					class="inline-flex min-h-9 shrink-0 items-center justify-center gap-2 rounded-lg bg-primary px-4 text-sm font-medium text-primary-foreground transition-colors duration-150 ease-out hover:bg-primary-hover disabled:cursor-not-allowed disabled:opacity-50"
				>
					{#if loading}
						<LoaderCircle class="size-4 animate-spin" aria-hidden="true" />
						Searching…
					{:else}
						Find music
						<ArrowUpRight class="size-4" aria-hidden="true" />
					{/if}
				</button>
			</div>
		</div>
		{#if error}
			<p
				id="lookup-error"
				role="alert"
				class="rounded-lg bg-destructive-soft p-4 text-sm text-destructive"
			>
				{error}
			</p>
		{/if}
	</form>
	<p role="status" class="sr-only">{loading ? 'Finding music on other services.' : ''}</p>
</div>
