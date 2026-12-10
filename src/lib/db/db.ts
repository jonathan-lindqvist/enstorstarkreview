import { MongoClient } from 'mongodb';
import { env } from '$env/dynamic/private';

const mongoUri = env.MONGO_URI;

if (!mongoUri) {
	throw new Error('MONGO_URI is required');
}

const client = new MongoClient(mongoUri);
let startPromise: Promise<typeof client> | null = null;

export function start_mongo() {
	console.log('Starting mongo...');
	if (!startPromise) {
		startPromise = client.connect().then(async (connectedClient) => {
			const database = connectedClient.db('enstorstark');

			await database
				.collection('bars')
				.createIndex({ slug: 1 }, { unique: true, name: 'unique_bar_slug' });

			await database.collection('bars').createIndex({ image: 1 }, { name: 'bar_image_lookup' });

			await database
				.collection('map_geocodes')
				.createIndex({ addressKey: 1 }, { unique: true, name: 'unique_map_geocode_address' });

			await database
				.collection('place_selections')
				.createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0, name: 'place_selection_expiry' });

			await database
				.collection('sessions')
				.createIndex({ expires_at: 1 }, { expireAfterSeconds: 0, name: 'session_expiry' });

			await database
				.collection('audit_logs')
				.createIndex(
					{ createdAt: 1 },
					{ expireAfterSeconds: 60 * 60 * 24 * 90, name: 'audit_ttl_90d' }
				);

			await database
				.collection('audit_logs')
				.createIndex(
					{ eventType: 1, outcome: 1, createdAt: -1 },
					{ name: 'audit_event_outcome_createdAt' }
				);

			await database
				.collection('login_rate_limits')
				.createIndex(
					{ updatedAt: 1 },
					{ expireAfterSeconds: 60 * 60 * 24 * 30, name: 'login_rate_limit_ttl_30d' }
				);

			await database
				.collection('review_request_rate_limits')
				.createIndex(
					{ updatedAt: 1 },
					{ expireAfterSeconds: 60 * 60 * 48, name: 'review_request_rate_limit_ttl_48h' }
				);

			await database
				.collection('push_devices')
				.createIndex({ token: 1 }, { unique: true, name: 'unique_push_device_token' });

			// Phones refresh their registration at least weekly; silent ones are forgotten.
			await database
				.collection('push_devices')
				.createIndex(
					{ updatedAt: 1 },
					{ expireAfterSeconds: 60 * 60 * 24 * 60, name: 'push_device_ttl_60d' }
				);

			return connectedClient;
		});
	}

	return startPromise;
}

export default client.db('enstorstark');
