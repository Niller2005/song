export function normalizeMusicText(value: string): string {
	return value
		.normalize('NFKC')
		.toLowerCase()
		.replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ')
		.trim();
}

export function matchesRecording(
	title: string,
	artist: string,
	candidateTitle: unknown,
	candidateArtist: unknown
): boolean {
	if (typeof candidateTitle !== 'string' || typeof candidateArtist !== 'string') return false;

	const expectedTitle = normalizeMusicText(title);
	const expectedArtist = normalizeMusicText(artist);
	return (
		expectedTitle !== '' &&
		expectedArtist !== '' &&
		expectedTitle !== 'unknown' &&
		expectedTitle !== 'unknown title' &&
		expectedArtist !== 'unknown' &&
		expectedArtist !== 'unknown artist' &&
		normalizeMusicText(candidateTitle) === expectedTitle &&
		normalizeMusicText(candidateArtist) === expectedArtist
	);
}
