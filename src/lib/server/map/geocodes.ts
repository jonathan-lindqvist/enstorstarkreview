import type { Filter, UpdateFilter, OptionalUnlessRequiredId, UpdateOptions } from 'mongodb';
import type { MapGeocode } from '$lib/types/map-geocode';
import type { Coordinates } from '$lib/types/review-location';
import {
	MAP_GEOCODE_LOCK_MS,
	MAP_GEOCODE_STRATEGY_VERSION,
	MAP_GEOCODE_NOT_FOUND_RETRY_MS,
	MAP_GEOCODE_RETRY_MS
} from './policy';

interface GeocodeCollection {
	findOne(filter: Filter<MapGeocode>): Promise<MapGeocode | null>;
	insertOne(geocode: OptionalUnlessRequiredId<MapGeocode>): Promise<unknown>;
	updateOne(
		filter: Filter<MapGeocode>,
		update: UpdateFilter<MapGeocode>,
		options?: UpdateOptions
	): Promise<{ modifiedCount: number }>;
}
const isDuplicateKey = (error: unknown): boolean =>
	error instanceof Error &&
	('code' in error ? error.code === 11000 : error.message.includes('duplicate key'));

export const createGeocodeStore = (mapGeocodes: GeocodeCollection, now = () => new Date()) => {
	const claimGeocode = async (address: string, addressKey: string): Promise<Date | null> => {
		const currentTime = now();
		const lockUntil = new Date(currentTime.getTime() + MAP_GEOCODE_LOCK_MS);
		const existing = await mapGeocodes.findOne({ addressKey });

		if (existing?.status === 'resolved') return null;
		const hasStaleNegativeResult =
			(existing?.status === 'not_found' || existing?.status === 'failed') &&
			(existing.strategyVersion ?? 0) < MAP_GEOCODE_STRATEGY_VERSION;
		if (existing?.retryAt && existing.retryAt > currentTime && !hasStaleNegativeResult) return null;

		if (!existing) {
			try {
				await mapGeocodes.insertOne({
					addressKey,
					address,
					status: 'pending',
					strategyVersion: MAP_GEOCODE_STRATEGY_VERSION,
					retryAt: lockUntil,
					updatedAt: currentTime
				});
				return lockUntil;
			} catch (error) {
				if (!isDuplicateKey(error)) throw error;
				return null;
			}
		}

		const result = await mapGeocodes.updateOne(
			{
				addressKey,
				status: { $ne: 'resolved' },
				$or: [
					{
						status: { $in: ['not_found', 'failed'] },
						$or: [
							{ strategyVersion: { $exists: false } },
							{ strategyVersion: { $lt: MAP_GEOCODE_STRATEGY_VERSION } }
						]
					},
					{ retryAt: { $exists: false } },
					{ retryAt: { $lte: currentTime } }
				]
			},
			{
				$set: {
					address,
					status: 'pending',
					strategyVersion: MAP_GEOCODE_STRATEGY_VERSION,
					retryAt: lockUntil,
					updatedAt: currentTime
				}
			}
		);
		return result.modifiedCount === 1 ? lockUntil : null;
	};

	const resolvedFields = (coordinates: Coordinates): UpdateFilter<MapGeocode> => ({
		$set: {
			status: 'resolved',
			strategyVersion: MAP_GEOCODE_STRATEGY_VERSION,
			latitude: coordinates.latitude,
			longitude: coordinates.longitude,
			updatedAt: now()
		},
		$unset: { retryAt: '' }
	});

	const saveResolvedGeocode = async (
		addressKey: string,
		claim: Date,
		coordinates: Coordinates
	): Promise<boolean> => {
		const result = await mapGeocodes.updateOne(
			{ addressKey, status: 'pending', retryAt: claim },
			resolvedFields(coordinates)
		);
		return result.modifiedCount === 1;
	};

	const saveVerifiedGeocode = async (
		address: string,
		addressKey: string,
		coordinates: Coordinates
	): Promise<void> => {
		const filter: Filter<MapGeocode> = { addressKey, status: { $ne: 'resolved' } };
		const fields = resolvedFields(coordinates);
		const update: UpdateFilter<MapGeocode> = { ...fields, $set: { ...fields.$set, address } };
		try {
			await mapGeocodes.updateOne(filter, update, { upsert: true, timeoutMS: 2_000 });
		} catch (error) {
			if (!isDuplicateKey(error)) throw error;
			// An upsert can race an insert or hit the unique key of an already resolved address.
			await mapGeocodes.updateOne(filter, update, { timeoutMS: 2_000 });
		}
	};

	const saveUnresolvedGeocode = async (
		addressKey: string,
		claim: Date,
		status: 'not_found' | 'failed'
	): Promise<void> => {
		const retryMs = status === 'not_found' ? MAP_GEOCODE_NOT_FOUND_RETRY_MS : MAP_GEOCODE_RETRY_MS;
		await mapGeocodes.updateOne(
			{ addressKey, status: 'pending', retryAt: claim },
			{
				$set: {
					status,
					strategyVersion: MAP_GEOCODE_STRATEGY_VERSION,
					retryAt: new Date(now().getTime() + retryMs),
					updatedAt: now()
				},
				$unset: { latitude: '', longitude: '' }
			}
		);
	};

	return {
		claim: claimGeocode,
		saveResolved: saveResolvedGeocode,
		saveVerified: saveVerifiedGeocode,
		saveUnresolved: saveUnresolvedGeocode
	};
};
