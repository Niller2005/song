<script lang="ts">
	import { enhance } from '$app/forms';
	import { LoaderCircle } from '@lucide/svelte';
	import darkLockup from '$lib/assets/flup-song.lockup.dark.svg';
	import lightLockup from '$lib/assets/flup-song.lockup.light.svg';
	import type { ActionData } from './$types';

	let { form }: { form: ActionData } = $props();

	let loading = $state(false);

	let error = $derived(form && 'error' in form ? form.error : null);
</script>

<svelte:head>
	<title>Music lookup — flup·song</title>
</svelte:head>

<section class="mx-auto w-full max-w-xl space-y-8 px-4 py-12">
	<header class="space-y-2 text-center">
		<h1>
			<picture>
				<source media="(prefers-color-scheme: light)" srcset={lightLockup} />
				<img src={darkLockup} alt="flup·song" class="mx-auto block h-10 w-auto" />
			</picture>
		</h1>
		<p class="text-sm text-muted-foreground">Find your music everywhere</p>
	</header>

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
		class="space-y-4"
	>
		<label for="music-url" class="sr-only">Music link</label>
		<div class="flex gap-2">
			<input
				id="music-url"
				type="url"
				name="url"
				placeholder="Paste a music link…"
				value={form?.url ?? ''}
				required
				aria-describedby={error ? 'lookup-error' : undefined}
				aria-invalid={error ? true : undefined}
				class="h-9 min-w-0 flex-1 rounded-lg border border-input bg-card px-4 text-base text-foreground placeholder:text-muted-foreground sm:text-sm"
			/>
			<button
				type="submit"
				disabled={loading}
				class="inline-flex min-h-9 min-w-24 shrink-0 items-center justify-center gap-2 rounded-lg bg-primary px-4 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary-hover disabled:cursor-not-allowed disabled:opacity-50"
			>
				{#if loading}
					<LoaderCircle class="size-4 motion-safe:animate-spin" aria-hidden="true" />
					Searching…
				{:else}
					Search
				{/if}
			</button>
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
</section>
