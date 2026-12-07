export interface PlatformResult {
	platform: string;
	url: string;
	title?: string;
	artistName?: string;
	thumbnailUrl?: string;
}

export interface SongMetadata {
	title: string;
	artistName: string;
	thumbnailUrl: string | null;
	type: 'song' | 'album';
	sourcePlatform: string;
}

export interface PlatformProvider {
	name: string;
	/** Parse a URL - return metadata if this provider handles it, null otherwise */
	parseUrl(url: string): Promise<SongMetadata | null>;
	/** Find a matching recording by title, artist, and entity type. */
	search(
		title: string,
		artist: string,
		type?: SongMetadata['type']
	): Promise<PlatformResult | null>;
	/** Extract native ID from provider URL, return null if unable */
	extractId?(url: string): string | null;
}
