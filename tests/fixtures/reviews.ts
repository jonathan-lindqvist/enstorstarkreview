import { createHash } from 'node:crypto';
import { test as base } from '@playwright/test';
import { ARGON2_OPTIONS } from '../../src/lib/server/login/policy.js';
import { REVIEW_IMAGE_PRESETS } from '../../src/lib/review-image-previews';
import { MongoClient, ObjectId, type Collection, type Db, type Document } from 'mongodb';
import { copyFile, mkdir, unlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

export const runId = `${Date.now()}-${process.pid}`;
export const draftSlug = `playwright-utkast-${runId}`;
export const legacySlug = `playwright-legacy-${runId}`;
export const shortSlug = `playwright-kort-${runId}`;
export const decoySlug = `playwright-annat-utkast-${runId}`;
const decoyImage = `${new ObjectId().toHexString()}.png`;
export const authorshipSlug = `playwright-authors-${runId}`;
export const retrySlug = `playwright-retry-${runId}`;
export const wizardSlug = `playwright-wizard-${runId}`;
export const venueWizardSlug = `playwright-venue-wizard-${runId}`;
export const wizardTitle = `Playwright-wizard ${runId}`;
export const apiSlug = `playwright-api-${runId}`;
export const apiPrivateSlug = `playwright-api-private-${runId}`;
export const apiPrivateImage = `${new ObjectId().toHexString()}.png`;
export const formerPrimary = `former-z-${runId}`;
export const formerCoAuthor = `former-a-${runId}`;
export const draftTitle = `Playwright-utkast ${runId}`;
export const legacyTitle = `Playwright-legacy ${runId}`;
export const shortTitle = `Playwright-kort ${runId}`;
export const legacyAddress = `Legacygatan ${runId}`;
export const shortAddress = `Kortgatan ${runId}`;
export const listedBeerBrand = 'Melleruds Utmärkta Pilsner';
export const customBeerBrand = `Husets lager ${runId}`;
export const legacyMarkdownDescription = `## Helhetsintryck

En **minnesvärd** och *livlig* bar med ett väldigt långt omdöme som fortsätter för att kortet ska behöva klippa innehållet visuellt.

- Första detaljen som är värd att komma ihåg
- Andra detaljen som också är värd att komma ihåg

1. Börja med en stor stark
2. Stanna kvar för stämningen`;
export const publisherUsername = `publisher-${process.pid}`;
export const publisherPassword = 'publisher-test-password';
export const demoPassword = 'test-dev-password';
export const fixtureImagePath = join(process.cwd(), 'src', 'lib', 'images', 'image.png');
export const reviewImageDirectory =
	process.env.REVIEW_IMAGE_DIR ??
	(process.env.PLAYWRIGHT_TEST_BASE_URL
		? join(process.cwd(), 'uploads', 'images')
		: join(tmpdir(), 'enstorstarkreview-playwright-images'));
export const legacyImage = `${new ObjectId().toHexString()}.png`;
export const integrationStartedAt = new Date();

let client: MongoClient | undefined;
let database: Db;
export let bars: Collection;
export let auditLogs: Collection;
export let barAwards: Collection<{ _id: string; reviewId: ObjectId | null; version: number }>;
let users: Collection;
export let loginRateLimits: Collection;
export let reviewRequestRateLimits: Collection;
// Check the storage contract independently of the server implementation.
export const storedTokenKey = (token: string) =>
	'sha256:' + createHash('sha256').update(token).digest('hex');

export let sessions: Collection<{
	_id: string;
	user_id: ObjectId;
	created_at?: Date;
	expires_at: Date;
}>;

// Quota tests and extra login coverage restore shared development state even on failure.
// Playwright's single worker makes this safe for the database-backed feature specs.
export const isolatedQuota = async <T>(
	collection: Collection,
	run: () => Promise<T>
): Promise<T> => {
	const saved = await collection.find({}).toArray();
	try {
		await collection.deleteMany({});
		return await run();
	} finally {
		await collection.deleteMany({});
		if (saved.length) await collection.insertMany(saved);
	}
};

export let mapGeocodes: Collection;
let databaseReady = false;
let draftImage: string | undefined;
let authorshipImage: string | undefined;
let apiImage: string | undefined;
let wizardImage: string | undefined;
let venueWizardImage: string | undefined;
let originalLoginRateLimits: Document[] = [];

const setupReviews = async () => {
	const mongoUri = process.env.MONGO_URI;
	if (!mongoUri) {
		throw new Error('MONGO_URI is required for the draft review integration tests');
	}

	client = new MongoClient(mongoUri);
	await client.connect();
	database = client.db('enstorstark');
	bars = database.collection('bars');
	auditLogs = database.collection('audit_logs');
	barAwards = database.collection('bar_awards');
	users = database.collection('users');
	loginRateLimits = database.collection('login_rate_limits');
	reviewRequestRateLimits = database.collection('review_request_rate_limits');
	sessions = database.collection('sessions');
	mapGeocodes = database.collection('map_geocodes');
	databaseReady = true;

	originalLoginRateLimits = await loginRateLimits.find({}).toArray();
	await loginRateLimits.deleteMany({});

	const creatorExists = await users.countDocuments({ username: 'test' });
	if (creatorExists !== 1) {
		throw new Error('The Docker development user test is required');
	}

	await users.insertOne({
		_id: new ObjectId(),
		username: publisherUsername,
		password: await Bun.password.hash(publisherPassword, ARGON2_OPTIONS)
	});

	await mkdir(reviewImageDirectory, { recursive: true });
	await copyFile(fixtureImagePath, join(reviewImageDirectory, legacyImage));
	await copyFile(fixtureImagePath, join(reviewImageDirectory, decoyImage));
	await copyFile(fixtureImagePath, join(reviewImageDirectory, apiPrivateImage));

	const now = new Date();
	await bars.insertMany([
		{
			_id: new ObjectId(),
			title: legacyTitle,
			attributes: ['quiz', 'sportsTv'],
			description: legacyMarkdownDescription,
			atmosphere: 4,
			service: 4,
			selection: 4,
			quality: 4,
			price: 4,
			cleanliness: 4,
			soundLevel: 4,
			barhopPotential: 4,
			rating: 2,
			image: legacyImage,
			location: legacyAddress,
			slug: legacySlug,
			beerPriceKr: 65,
			isHappyHourPrice: false,
			author: 'test',
			coAuthors: [],
			changeLog: [],
			createdAt: now,
			updatedAt: now
		},
		{
			_id: new ObjectId(),
			title: shortTitle,
			attributes: ['boardGames', 'darts'],
			description: 'En **kort** recension.',
			atmosphere: 4,
			service: 4,
			selection: 4,
			quality: 4,
			price: 4,
			cleanliness: 4,
			soundLevel: 4,
			barhopPotential: 4,
			rating: 2,
			image: legacyImage,
			imageFocusX: 25,
			imageFocusY: 75,
			location: shortAddress,
			slug: shortSlug,
			beerBrand: listedBeerBrand,
			beerPriceKr: 65,
			isHappyHourPrice: false,
			author: 'test',
			coAuthors: [],
			publicationStatus: 'published',
			changeLog: [],
			createdAt: now,
			updatedAt: now
		},
		{
			_id: new ObjectId(),
			title: `Annat utkast ${runId}`,
			attributes: ['karaoke'],
			description: 'Ett annat utkast som aldrig ska publiceras av det här anropet.',
			atmosphere: 3,
			service: 3,
			selection: 3,
			quality: 3,
			price: 3,
			cleanliness: 3,
			soundLevel: 3,
			barhopPotential: 3,
			rating: 2,
			image: decoyImage,
			location: 'Testgatan 2',
			slug: decoySlug,
			beerPriceKr: 60,
			isHappyHourPrice: false,
			author: 'test',
			coAuthors: [],
			publicationStatus: 'draft',
			changeLog: [],
			createdAt: now,
			updatedAt: now
		}
	]);
	const legacy = await bars.findOne({ slug: legacySlug });
	await bars.insertOne({
		...legacy,
		_id: new ObjectId(),
		slug: apiPrivateSlug,
		title: `Privat API-recension ${runId}`,
		image: apiPrivateImage,
		publicationStatus: 'draft'
	});
	await mapGeocodes.insertMany([
		{
			addressKey: legacyAddress.toLocaleLowerCase('sv-SE'),
			address: legacyAddress,
			status: 'resolved',
			latitude: 57.72,
			longitude: 12.03,
			updatedAt: now
		},
		{
			addressKey: shortAddress.toLocaleLowerCase('sv-SE'),
			address: shortAddress,
			status: 'resolved',
			latitude: 57.72,
			longitude: 12.03,
			updatedAt: now
		}
	]);
};
const cleanupReviews = async () => {
	if (!databaseReady) {
		await client?.close();
		return;
	}

	const createdReview = await bars.findOne({ slug: draftSlug }, { projection: { image: 1 } });
	draftImage = createdReview?.image as string | undefined;
	authorshipImage = (await bars.findOne({ slug: authorshipSlug }))?.image as string | undefined;
	apiImage = (await bars.findOne({ slug: apiSlug }))?.image as string | undefined;
	const retryImage = (await bars.findOne({ slug: retrySlug }))?.image as string | undefined;
	wizardImage = (await bars.findOne({ slug: wizardSlug }))?.image as string | undefined;
	venueWizardImage = (await bars.findOne({ slug: venueWizardSlug }))?.image as string | undefined;

	await bars.deleteMany({
		slug: {
			$in: [
				draftSlug,
				legacySlug,
				shortSlug,
				decoySlug,
				authorshipSlug,
				retrySlug,
				wizardSlug,
				venueWizardSlug,
				apiSlug,
				apiPrivateSlug
			]
		}
	});
	await auditLogs.deleteMany({
		targetSlug: {
			$in: [
				draftSlug,
				legacySlug,
				shortSlug,
				decoySlug,
				authorshipSlug,
				retrySlug,
				wizardSlug,
				venueWizardSlug,
				apiSlug,
				apiPrivateSlug
			]
		}
	});
	await auditLogs.deleteMany({ username: publisherUsername });
	await auditLogs.deleteMany({
		eventType: 'login_attempt',
		username: 'test',
		createdAt: { $gte: integrationStartedAt }
	});
	const publisher = await users.findOne({ username: publisherUsername });
	if (publisher) await sessions.deleteMany({ user_id: publisher._id });
	await users.deleteOne({ username: publisherUsername });
	await mapGeocodes.deleteMany({
		addressKey: {
			$in: [legacyAddress.toLocaleLowerCase('sv-SE'), shortAddress.toLocaleLowerCase('sv-SE')]
		}
	});
	await loginRateLimits.deleteMany({});
	if (originalLoginRateLimits.length) {
		await loginRateLimits.insertMany(originalLoginRateLimits);
	}
	await client?.close();

	for (const filename of [
		legacyImage,
		decoyImage,
		apiPrivateImage,
		draftImage,
		authorshipImage,
		apiImage,
		retryImage,
		wizardImage,
		venueWizardImage
	]) {
		if (!filename) continue;
		await unlink(join(reviewImageDirectory, filename)).catch(() => undefined);
		for (const [preview, preset] of Object.entries(REVIEW_IMAGE_PRESETS)) {
			await unlink(
				join(reviewImageDirectory, 'previews', preset.cacheVersion, `${filename}.${preview}.webp`)
			).catch(() => undefined);
		}
	}
};

// All database-backed feature specs share this lifetime and run with one worker.
export const test = base.extend<Record<never, never>, { reviewDatabase: void }>({
	reviewDatabase: [
		// Playwright requires a destructured fixture argument even without dependencies.
		// eslint-disable-next-line no-empty-pattern
		async ({}, use) => {
			try {
				await setupReviews();
				await use();
			} finally {
				await cleanupReviews();
			}
		},
		{ scope: 'worker', auto: true }
	]
});
