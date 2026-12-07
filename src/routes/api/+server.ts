import { ScalarApiReference } from '@scalar/sveltekit';
import type { RequestHandler } from './$types';

const spec = {
	openapi: '3.1.0',
	info: {
		title: 'Songlink API',
		version: '1.0.0',
		description:
			'Songlink resolves music links from any platform into unified metadata + cross-platform links. It also provides Spotify now-playing and listening history for authenticated users.'
	},
	servers: [{ url: '/' }],
	paths: {
		'/api/lookup': {
			get: {
				summary: 'Look up a song from any music platform URL',
				description:
					'Accepts a music platform URL (Spotify, Apple Music, YouTube, etc.), resolves the song metadata, and returns links across all supported platforms. Results are cached in the database.',
				parameters: [
					{
						name: 'url',
						in: 'query',
						required: true,
						schema: {
							type: 'string',
							format: 'uri',
							example: 'https://open.spotify.com/track/4cOdK2wGLETKBW3PvgPWqT'
						},
						description: 'A music platform URL to look up'
					}
				],
				responses: {
					'200': {
						description: 'Song lookup result',
						content: { 'application/json': { schema: { $ref: '#/components/schemas/SongResult' } } }
					},
					'400': {
						description: 'Missing url parameter',
						content: { 'application/json': { schema: { $ref: '#/components/schemas/Error' } } }
					},
					'502': {
						description: 'Lookup failed — unrecognized URL or platform error',
						content: { 'application/json': { schema: { $ref: '#/components/schemas/Error' } } }
					}
				}
			}
		},
		'/api/current': {
			get: {
				summary: 'Get currently playing Spotify track',
				description:
					'Returns the track from the linked Spotify account: playing, paused, or the last one played when the player is idle (`isPlaying` is false). Public endpoint — no authentication required.',
				parameters: [
					{
						name: 'text',
						in: 'query',
						required: false,
						schema: { type: 'string', enum: ['1'] },
						description:
							'Set to `1` for plain text ("Title - Artist"), for chat-bot commands such as Nightbot urlfetch'
					}
				],
				responses: {
					'200': {
						description: 'Currently playing state',
						content: {
							'application/json': {
								schema: { $ref: '#/components/schemas/NowPlayingResponse' }
							},
							'text/plain': { schema: { type: 'string', example: 'Bohemian Rhapsody - Queen' } }
						}
					}
				}
			}
		},
		'/api/queue': {
			get: {
				summary: 'Get the Spotify queue',
				description:
					"Returns the next tracks in the linked Spotify account's queue. Tracks added from a viewer request include `requestedBy`. Public endpoint — no authentication required.",
				responses: {
					'200': {
						description: 'Upcoming tracks, next first',
						content: {
							'application/json': {
								schema: {
									type: 'object',
									required: ['queue'],
									properties: {
										queue: {
											type: 'array',
											items: { $ref: '#/components/schemas/QueueEntry' }
										},
										reconnect: {
											type: 'boolean',
											description: 'True when the Spotify connection must be renewed'
										}
									}
								}
							}
						}
					}
				}
			}
		},
		'/api/requests': {
			get: {
				summary: 'Get song request queue',
				description:
					'Returns the song request queue for the authenticated user. Pending requests are sorted first, then by request date descending. Requires authentication via session cookie or `?key=` query parameter.',
				parameters: [
					{
						name: 'key',
						in: 'query',
						required: false,
						schema: { type: 'string' },
						description: 'API key for unauthenticated access'
					}
				],
				security: [{ sessionCookie: [] }, { apiKey: [] }],
				responses: {
					'200': {
						description: 'List of song requests, newest first',
						content: {
							'application/json': {
								schema: {
									type: 'array',
									items: { $ref: '#/components/schemas/SongRequest' }
								}
							}
						}
					},
					'401': {
						description: 'Unauthorized',
						content: { 'application/json': { schema: { $ref: '#/components/schemas/Error' } } }
					}
				}
			},
			post: {
				summary: 'Submit a song request',
				description:
					'Adds a song to the request queue. Accepts a music platform URL (resolved via song lookup) or manual title+artist. Optionally includes the requester display name.',
				parameters: [
					{
						name: 'key',
						in: 'query',
						required: false,
						schema: { type: 'string' },
						description: 'API key for unauthenticated access'
					}
				],
				security: [{ sessionCookie: [] }, { apiKey: [] }],
				requestBody: {
					required: true,
					content: {
						'application/json': {
							schema: {
								type: 'object',
								oneOf: [
									{
										title: 'By URL',
										required: ['url'],
										properties: {
											url: {
												type: 'string',
												format: 'uri',
												description: 'A music platform URL to look up'
											},
											requested_by: {
												type: 'string',
												description:
													'Display name of the requester (defaults to authenticated user name)'
											}
										}
									},
									{
										title: 'By title and artist',
										required: ['title', 'artist'],
										properties: {
											title: { type: 'string', description: 'Song title' },
											artist: { type: 'string', description: 'Artist name' },
											requested_by: {
												type: 'string',
												description: 'Display name of the requester'
											}
										}
									}
								]
							}
						}
					}
				},
				responses: {
					'201': {
						description: 'Request created',
						content: {
							'application/json': { schema: { $ref: '#/components/schemas/SongRequest' } }
						}
					},
					'400': {
						description: 'Invalid request body',
						content: { 'application/json': { schema: { $ref: '#/components/schemas/Error' } } }
					},
					'401': {
						description: 'Unauthorized',
						content: { 'application/json': { schema: { $ref: '#/components/schemas/Error' } } }
					},
					'422': {
						description: 'URL lookup failed',
						content: { 'application/json': { schema: { $ref: '#/components/schemas/Error' } } }
					}
				}
			}
		},
		'/api/requests/{id}': {
			patch: {
				summary: 'Queue a song request to Spotify',
				description:
					'Pushes a pending song request to the Spotify playback queue. The request must have a Spotify track ID and be in "pending" status. Requires authentication via session cookie or `?key=` query parameter.',
				parameters: [
					{
						name: 'id',
						in: 'path',
						required: true,
						schema: { type: 'string' },
						description: 'The request ID'
					},
					{
						name: 'key',
						in: 'query',
						required: false,
						schema: { type: 'string' },
						description: 'API key for unauthenticated access'
					}
				],
				security: [{ sessionCookie: [] }, { apiKey: [] }],
				responses: {
					'200': {
						description: 'Request queued to Spotify',
						content: {
							'application/json': {
								schema: { $ref: '#/components/schemas/SongRequest' }
							}
						}
					},
					'400': {
						description: 'Request is not pending or has no Spotify track ID',
						content: { 'application/json': { schema: { $ref: '#/components/schemas/Error' } } }
					},
					'401': {
						description: 'Unauthorized',
						content: { 'application/json': { schema: { $ref: '#/components/schemas/Error' } } }
					},
					'403': {
						description: 'Forbidden',
						content: { 'application/json': { schema: { $ref: '#/components/schemas/Error' } } }
					},
					'404': {
						description: 'Request not found',
						content: { 'application/json': { schema: { $ref: '#/components/schemas/Error' } } }
					},
					'502': {
						description: 'Spotify queue request failed',
						content: { 'application/json': { schema: { $ref: '#/components/schemas/Error' } } }
					}
				}
			}
		},
		'/api/history': {
			get: {
				summary: 'Get listening history',
				description:
					'Returns recently played tracks from Spotify, or the plays recorded by this site when Spotify refuses. Public endpoint — no authentication required.',
				parameters: [
					{
						name: 'limit',
						in: 'query',
						required: false,
						schema: { type: 'integer', default: 50, maximum: 100 },
						description: 'Number of history entries to return (max 100)'
					}
				],
				responses: {
					'200': {
						description: 'List of history entries, newest first',
						content: {
							'application/json': {
								schema: {
									type: 'array',
									items: { $ref: '#/components/schemas/HistoryEntry' }
								}
							}
						}
					}
				}
			}
		}
	},
	components: {
		securitySchemes: {
			sessionCookie: {
				type: 'apiKey',
				in: 'cookie',
				name: 'session',
				description: 'Better Auth session cookie (auto-set after OAuth sign-in)'
			},
			apiKey: {
				type: 'apiKey',
				in: 'query',
				name: 'key',
				description:
					'API key sent as `?key=` query parameter. Configured via the NOW_PLAYING_API_KEY environment variable.'
			}
		},
		schemas: {
			SongResult: {
				type: 'object',
				required: ['id', 'title', 'artistName', 'type', 'platforms', 'cached'],
				properties: {
					id: { type: 'string', description: 'Short song ID (e.g. spotify track ID)' },
					title: { type: 'string', example: 'Bohemian Rhapsody' },
					artistName: { type: 'string', example: 'Queen' },
					thumbnailUrl: {
						type: 'string',
						format: 'uri',
						nullable: true,
						description: 'Album art or thumbnail URL'
					},
					type: { type: 'string', enum: ['song', 'album'] },
					pageUrl: {
						type: 'string',
						nullable: true,
						description: 'Relative URL to the song page on this app'
					},
					platforms: {
						type: 'array',
						items: { $ref: '#/components/schemas/PlatformLink' }
					},
					cached: {
						type: 'boolean',
						description: 'Whether the result was served from cache'
					}
				}
			},
			PlatformLink: {
				type: 'object',
				required: ['platform', 'url'],
				properties: {
					platform: { type: 'string', example: 'spotify', description: 'Platform identifier' },
					url: {
						type: 'string',
						format: 'uri',
						example: 'https://open.spotify.com/track/4cOdK2wGLETKBW3PvgPWqT'
					},
					nativeAppUriMobile: { type: 'string', nullable: true },
					nativeAppUriDesktop: { type: 'string', nullable: true }
				}
			},
			NowPlayingResponse: {
				type: 'object',
				required: ['isPlaying'],
				properties: {
					isPlaying: { type: 'boolean', description: 'Whether a track is currently playing' },
					title: { type: 'string', nullable: true, example: 'Bohemian Rhapsody' },
					artist: { type: 'string', nullable: true, example: 'Queen' },
					album: { type: 'string', nullable: true, example: 'A Night at the Opera' },
					albumArt: {
						type: 'string',
						format: 'uri',
						nullable: true,
						description: 'URL of the album art image'
					},
					progress: {
						type: 'integer',
						nullable: true,
						description: 'Current playback position in milliseconds'
					},
					duration: {
						type: 'integer',
						nullable: true,
						description: 'Total track duration in milliseconds'
					},
					spotifyUrl: {
						type: 'string',
						format: 'uri',
						nullable: true,
						description: 'Spotify URL for the track'
					},
					notConnected: {
						type: 'boolean',
						description: 'True when no Spotify account is linked'
					},
					reconnect: {
						type: 'boolean',
						description:
							'True when the stored Spotify connection no longer works and must be renewed'
					}
				}
			},
			QueueEntry: {
				type: 'object',
				required: ['id', 'title', 'artist'],
				properties: {
					id: { type: 'string' },
					title: { type: 'string', example: 'Bohemian Rhapsody' },
					artist: { type: 'string', example: 'Queen' },
					album: { type: 'string', nullable: true },
					albumArt: { type: 'string', format: 'uri', nullable: true },
					spotifyUrl: { type: 'string', format: 'uri', nullable: true },
					spotifyTrackId: { type: 'string', nullable: true },
					youtubeUrl: { type: 'string', format: 'uri', nullable: true },
					requestedBy: { type: 'string', nullable: true }
				}
			},
			HistoryEntry: {
				type: 'object',
				required: ['id', 'title', 'artist', 'playedAt'],
				properties: {
					id: { type: 'string', description: 'Unique entry ID' },
					title: { type: 'string', example: 'Bohemian Rhapsody' },
					artist: { type: 'string', example: 'Queen' },
					album: { type: 'string', nullable: true, example: 'A Night at the Opera' },
					albumArt: {
						type: 'string',
						format: 'uri',
						nullable: true,
						description: 'Album art image URL'
					},
					spotifyUrl: {
						type: 'string',
						format: 'uri',
						nullable: true,
						description: 'Spotify URL for the track'
					},
					spotifyTrackId: {
						type: 'string',
						nullable: true,
						description: 'Spotify track ID'
					},
					playedAt: {
						type: 'string',
						format: 'date-time',
						description: 'ISO 8601 timestamp of when the track was played'
					}
				}
			},
			SongRequest: {
				type: 'object',
				required: ['id', 'title', 'artist', 'status', 'requestedBy', 'requestedAt'],
				properties: {
					id: { type: 'string', description: 'Unique request ID' },
					title: { type: 'string', example: 'Bohemian Rhapsody' },
					artist: { type: 'string', example: 'Queen' },
					albumArt: {
						type: 'string',
						format: 'uri',
						nullable: true,
						description: 'Album art image URL'
					},
					spotifyUrl: {
						type: 'string',
						format: 'uri',
						nullable: true,
						description: 'Spotify URL for the track'
					},
					spotifyTrackId: { type: 'string', nullable: true, description: 'Spotify track ID' },
					status: {
						type: 'string',
						enum: ['pending', 'queued', 'playing', 'played'],
						description: 'Queue status of the request'
					},
					requestedBy: { type: 'string', description: 'Display name of who requested the song' },
					requestedAt: {
						type: 'string',
						format: 'date-time',
						description: 'ISO 8601 timestamp of when the request was made'
					}
				}
			},
			Error: {
				type: 'object',
				required: ['message'],
				properties: {
					message: { type: 'string', description: 'Error description' }
				}
			}
		}
	}
};

const apiReference = ScalarApiReference({
	content: spec,
	theme: 'deepSpace',
	darkMode: true,
	hideDownloadButton: false,
	hideClientButton: false,
	hideModels: false,
	showSidebar: true
});

export const GET: RequestHandler = () => {
	return apiReference();
};
