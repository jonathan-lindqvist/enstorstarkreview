import { defineEnvVars } from '@sveltejs/kit/env';

const optional = (input: string | undefined) => input;

export const variables = defineEnvVars({
	MONGO_URI: {
		schema: (input) => {
			if (!input) throw new Error('MONGO_URI is required');
			return input;
		}
	},
	// Delivery owns the production requirement; development can use its local sink.
	REVIEW_REQUEST_DISCORD_WEBHOOK_URL: { schema: optional },
	PHOTON_SEARCH_URL: { schema: optional },
	NOMINATIM_SEARCH_URL: { schema: optional },
	APNS_KEY_ID: { schema: optional },
	APNS_TEAM_ID: { schema: optional },
	APNS_PRIVATE_KEY: { schema: optional },
	APNS_BUNDLE_ID: { schema: optional },
	FCM_SERVICE_ACCOUNT_JSON: { schema: optional }
});
