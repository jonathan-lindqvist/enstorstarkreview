import { mock } from 'bun:test';

// SvelteKit provides this virtual module only through Vite. Never expose real
// delivery credentials or a reachable database to standalone unit tests.
mock.module('$app/env/private', () => ({
	MONGO_URI: 'mongodb://127.0.0.1:1/enstorstark',
	REVIEW_REQUEST_DISCORD_WEBHOOK_URL: '',
	NOMINATIM_SEARCH_URL: '',
	PHOTON_SEARCH_URL: ''
}));
