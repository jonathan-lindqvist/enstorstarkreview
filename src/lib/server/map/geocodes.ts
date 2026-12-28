import type { Filter, UpdateFilter, OptionalUnlessRequiredId } from 'mongodb';
import type { MapGeocode } from '#lib/types/map-geocode.js';
import type { Coordinates } from '#lib/types/review-location.js';
import {
	MAP_GEOCODE_LOCK_MS,
	MAP_GEOCODE_STRATEGY_VERSION,
	MAP_GEOCODE_NOT_FOUND_RETRY_MS,
	MAP_GEOCODE_RETRY_MS
} from './policy';

type GeocodeClaim =
	{ status: 'claimed'; until: Date } | { status: 'cached_empty' } | { status: 'skipped' };

interface GeocodeCollection {
	findOne(filter: Filter<MapGeocode>): Promise<MapGeocode | null>;
	insertOne(geocode: OptionalUnlessRequiredId<MapGeocode>): Promise<unknown>;
	updateOne(
		filter: Filter<MapGeocode>,
		update: UpdateFilter<MapGeocode>
	): Promise<{ modifiedCount: number }>;
}
const isDuplicateKey = (error: unknown): boolean =>
	error instanceof Error &&
	('code' in error ? error.code === 11000 : error.message.includes('duplicate key'));

export const createGeocodeStore = (mapGeocodes: GeocodeCollection, now = () => new Date()) => {
	const claimGeocode = async (address: string, addressKey: string): Promise<GeocodeClaim> => {
		const currentTime = now();
		const lockUntil = new Date(currentTime.getTime() + MAP_GEOCODE_LOCK_MS);
		const existing = await mapGeocodes.findOne({ addressKey });

		if (existing?.status === 'resolved') return { status: 'skipped' };
		const hasStaleNegativeResult =
			(existing?.status === 'not_found' || existing?.status === 'failed') &&
			(existing.strategyVersion ?? 0) < MAP_GEOCODE_STRATEGY_VERSION;
		if (existing?.retryAt && existing.retryAt > currentTime && !hasStaleNegativeResult) {
			return existing.status === 'not_found' && existing.exactEmpty === true
				? { status: 'cached_empty' }
				: { status: 'skipped' };
		}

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
				return { status: 'claimed', until: lockUntil };
			} catch (error) {
				if (!isDuplicateKey(error)) throw error;
				return { status: 'skipped' };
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
		return result.modifiedCount === 1
			? { status: 'claimed', until: lockUntil }
			: { status: 'skipped' };
	};

	const resolvedFields = (coordinates: Coordinates): UpdateFilter<MapGeocode> => ({
		$set: {
			status: 'resolved',
			strategyVersion: MAP_GEOCODE_STRATEGY_VERSION,
			latitude: coordinates.latitude,
			longitude: coordinates.longitude,
			updatedAt: now()
		},
		$unset: { retryAt: '', exactEmpty: '' }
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

	const saveUnresolvedGeocode = async (
		addressKey: string,
		claim: Date,
		status: 'not_found' | 'failed',
		exactEmpty = false
	): Promise<boolean> => {
		const retryMs = status === 'not_found' ? MAP_GEOCODE_NOT_FOUND_RETRY_MS : MAP_GEOCODE_RETRY_MS;
		const result = await mapGeocodes.updateOne(
			{ addressKey, status: 'pending', retryAt: claim },
			{
				$set: {
					status,
					exactEmpty,
					strategyVersion: MAP_GEOCODE_STRATEGY_VERSION,
					retryAt: new Date(now().getTime() + retryMs),
					updatedAt: now()
				},
				$unset: { latitude: '', longitude: '' }
			}
		);
		return result.modifiedCount === 1;
	};

	return {
		isResolved: async (addressKey: string) =>
			(await mapGeocodes.findOne({ addressKey }))?.status === 'resolved',
		claim: claimGeocode,
		saveResolved: saveResolvedGeocode,
		saveUnresolved: saveUnresolvedGeocode
	};
};
