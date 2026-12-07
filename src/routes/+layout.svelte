<script lang="ts">
	import './layout.css';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import icon from '$lib/assets/flup-song.icon.svg';
	import darkLockup from '$lib/assets/flup-song.lockup.dark.svg';
	import lightLockup from '$lib/assets/flup-song.lockup.light.svg';

	let { children } = $props();

	const navigation = [
		{ href: '/', label: 'Lookup' },
		{ href: '/current', label: 'Now playing' },
		{ href: '/history', label: 'History' },
		{ href: '/dashboard', label: 'Dashboard' }
	] as const;
</script>

<svelte:head>
	<link rel="icon" type="image/svg+xml" href={icon} />
	<meta property="og:site_name" content="flup·song" />
</svelte:head>

{#if page.route.id === '/overlay'}
	{@render children()}
{:else}
	<div class="flex min-h-svh flex-col">
		{#if page.route.id !== '/' && page.route.id !== '/[prefix]/[id]'}
			<a
				href="#content"
				class="sr-only rounded-lg bg-primary px-4 py-2 text-primary-foreground focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50"
				>Skip to content</a
			>
			<header class="border-b border-border bg-card">
				<div
					class="mx-auto flex max-w-5xl flex-col gap-2 px-4 py-2 sm:flex-row sm:items-center sm:justify-between sm:px-6"
				>
					<a href={resolve('/')} aria-label="flup·song home" class="inline-flex w-fit rounded-md">
						<picture>
							<source media="(prefers-color-scheme: light)" srcset={lightLockup} />
							<img src={darkLockup} class="block h-9 w-auto" alt="" />
						</picture>
					</a>
					<nav aria-label="Main navigation" class="flex flex-wrap gap-1">
						{#each navigation as item (item.href)}
							{@const active = page.route.id === item.href}
							<a
								href={resolve(item.href)}
								aria-current={active ? 'page' : undefined}
								class={[
									'inline-flex min-h-8 items-center rounded-md px-2 text-sm font-medium transition-colors',
									active
										? 'bg-accent text-accent-foreground'
										: 'text-muted-foreground hover:bg-secondary hover:text-foreground'
								]}>{item.label}</a
							>
						{/each}
					</nav>
				</div>
			</header>
		{/if}
		<main id="content" class="grow" tabindex="-1">
			{@render children()}
		</main>
	</div>
{/if}
