import { getImageExtension, getReviewImageMimeType } from '#lib/utils/review-image.js';
import {
	getReviewImagePath,
	isReviewImageFilename,
	matchesImageSignature,
	sanitizeReviewImage,
	uploadReviewImage
} from '#lib/server/review-images.js';
import { join } from 'path';
import { mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import sharp from 'sharp';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const createImageWithExif = async (mimeType: string): Promise<Buffer<ArrayBuffer>> => {
	const image = sharp({
		create: {
			width: 2,
			height: 2,
			channels: 3,
			background: { r: 220, g: 40, b: 40 }
		}
	}).withExif({
		IFD0: {
			Artist: 'tracking-data',
			Copyright: 'private-metadata'
		}
	});

	if (mimeType === 'image/jpeg') return image.jpeg().toBuffer();
	if (mimeType === 'image/png') return image.png().toBuffer();
	if (mimeType === 'image/webp') return image.webp().toBuffer();
	throw new Error(`Unsupported fixture type: ${mimeType}`);
};

describe('images', () => {
	it('returns the sanitized dimensions after EXIF rotation during upload', async () => {
		const directory = await mkdtemp(join(tmpdir(), 'review-image-dimensions-'));
		const previousDirectory = process.env.REVIEW_IMAGE_DIR;
		try {
			process.env.REVIEW_IMAGE_DIR = directory;
			const bytes = await sharp({
				create: { width: 120, height: 80, channels: 3, background: 'red' }
			})
				.withMetadata({ orientation: 6 })
				.jpeg()
				.toBuffer();
			const result = await uploadReviewImage(
				new File([bytes], 'photo.jpg', { type: 'image/jpeg' }),
				{
					required: true,
					writeFailureMessage: 'Kunde inte ladda upp bilden'
				}
			);
			expect(result).toMatchObject({
				ok: true,
				upload: { dimensions: { width: 80, height: 120 } }
			});
			if (!result.ok || !result.upload) throw new Error('Expected successful fixture upload');
			expect(await sharp(result.upload.path).metadata()).toMatchObject({ width: 80, height: 120 });
		} finally {
			if (previousDirectory === undefined) delete process.env.REVIEW_IMAGE_DIR;
			else process.env.REVIEW_IMAGE_DIR = previousDirectory;
			await rm(directory, { recursive: true, force: true });
		}
	});
	it('getImageExtension returns extension for allowed mime types', () => {
		expect(getImageExtension('image/jpeg')).toBe('jpg');
		expect(getImageExtension('image/png')).toBe('png');
		expect(getImageExtension('image/webp')).toBe('webp');
		expect(getImageExtension('image/gif')).toBeUndefined();
		expect(getImageExtension('application/pdf')).toBeUndefined();
	});

	it('recognizes persisted review image filenames and MIME types', () => {
		expect(isReviewImageFilename('6a1e9d487d43112acf4a0c36.jpg')).toBe(true);
		expect(isReviewImageFilename('6a1e9d487d43112acf4a0c36.jpeg')).toBe(true);
		expect(isReviewImageFilename('6a1e9d487d43112acf4a0c36.png')).toBe(true);
		expect(isReviewImageFilename('6a1e9d487d43112acf4a0c36.webp')).toBe(true);
		expect(isReviewImageFilename('../6a1e9d487d43112acf4a0c36.jpg')).toBe(false);
		expect(isReviewImageFilename('not-an-object-id.jpg')).toBe(false);
		expect(isReviewImageFilename('6a1e9d487d43112acf4a0c36.gif')).toBe(false);

		expect(getReviewImageMimeType('6a1e9d487d43112acf4a0c36.jpg')).toBe('image/jpeg');
		expect(getReviewImageMimeType('6a1e9d487d43112acf4a0c36.jpeg')).toBe('image/jpeg');
		expect(getReviewImageMimeType('6a1e9d487d43112acf4a0c36.png')).toBe('image/png');
		expect(getReviewImageMimeType('6a1e9d487d43112acf4a0c36.webp')).toBe('image/webp');
		expect(getReviewImageMimeType('6a1e9d487d43112acf4a0c36.gif')).toBeUndefined();
	});

	it('uses the production uploads directory for persisted review images', () => {
		const originalReviewImageDir = process.env.REVIEW_IMAGE_DIR;
		const originalNodeEnv = process.env.NODE_ENV;
		const filename = '6a1e9d487d43112acf4a0c36.jpg';

		try {
			process.env.NODE_ENV = 'production';
			delete process.env.REVIEW_IMAGE_DIR;

			expect(getReviewImagePath(filename)).toBe(join('/app/uploads/images', filename));
		} finally {
			if (originalReviewImageDir === undefined) {
				delete process.env.REVIEW_IMAGE_DIR;
			} else {
				process.env.REVIEW_IMAGE_DIR = originalReviewImageDir;
			}

			if (originalNodeEnv === undefined) {
				delete process.env.NODE_ENV;
			} else {
				process.env.NODE_ENV = originalNodeEnv;
			}
		}
	});

	it('keeps development uploads outside the publicly served static directory', () => {
		const originalReviewImageDir = process.env.REVIEW_IMAGE_DIR;
		const originalNodeEnv = process.env.NODE_ENV;
		const filename = '6a1e9d487d43112acf4a0c36.jpg';

		try {
			process.env.NODE_ENV = 'development';
			delete process.env.REVIEW_IMAGE_DIR;

			expect(getReviewImagePath(filename)).toBe(join(process.cwd(), 'uploads', 'images', filename));
		} finally {
			if (originalReviewImageDir === undefined) {
				delete process.env.REVIEW_IMAGE_DIR;
			} else {
				process.env.REVIEW_IMAGE_DIR = originalReviewImageDir;
			}

			if (originalNodeEnv === undefined) {
				delete process.env.NODE_ENV;
			} else {
				process.env.NODE_ENV = originalNodeEnv;
			}
		}
	});

	it('matchesImageSignature validates jpeg/png/webp magic bytes and rejects gif', () => {
		expect(matchesImageSignature(new Uint8Array([0xff, 0xd8, 0xff, 0x00]), 'image/jpeg')).toBe(
			true
		);
		expect(
			matchesImageSignature(
				new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
				'image/png'
			)
		).toBe(true);

		const riffWebp = new Uint8Array([
			0x52, 0x49, 0x46, 0x46, 0x00, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50
		]);
		expect(matchesImageSignature(riffWebp, 'image/webp')).toBe(true);
		expect(
			matchesImageSignature(new Uint8Array([0x47, 0x49, 0x46, 0x38, 0x39, 0x61]), 'image/gif')
		).toBe(false);
		expect(matchesImageSignature(new Uint8Array([0x00, 0x01, 0x02]), 'image/jpeg')).toBe(false);
	});

	it('sanitizeReviewImage strips exif metadata and keeps valid image signatures', async () => {
		for (const mimeType of ['image/jpeg', 'image/png', 'image/webp']) {
			const original = await createImageWithExif(mimeType);
			expect((await sharp(original).metadata()).exif).toBeDefined();

			const sanitized = await sanitizeReviewImage(original, mimeType);
			const sanitizedMetadata = await sharp(sanitized.bytes).metadata();

			expect(matchesImageSignature(sanitized.bytes, mimeType)).toBe(true);
			expect(sanitizedMetadata.exif).toBeUndefined();
		}
	});

	it('uploadReviewImage maps missing optional and required images to expected results', async () => {
		await expect(
			uploadReviewImage(null, {
				required: false,
				writeFailureMessage: 'Kunde inte uppdatera recensionen'
			})
		).resolves.toEqual({ ok: true, upload: null });

		await expect(
			uploadReviewImage(null, {
				required: true,
				writeFailureMessage: 'Kunde inte ladda upp bilden'
			})
		).resolves.toMatchObject({
			ok: false,
			problem: { pointer: '/image', message: 'Ogiltig fil' }
		});
	});

	it('uploadReviewImage rejects unsupported image types before writing', async () => {
		const result = await uploadReviewImage(new File(['gif'], 'image.gif', { type: 'image/gif' }), {
			required: true,
			writeFailureMessage: 'Kunde inte ladda upp bilden'
		});

		expect(result).toMatchObject({
			ok: false,
			problem: {
				pointer: '/image',
				message: 'Ogiltig filtyp. Endast JPEG, PNG och WebP är tillåtna'
			}
		});
	});

	const unsupportedImages = [
		{
			format: 'SVG',
			mimeType: 'image/svg+xml',
			bytes: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><rect width="1" /></svg>')
		},
		{
			format: 'HEIC',
			mimeType: 'image/heic',
			bytes: Buffer.from('000000186674797068656963000000006d69663168656963', 'hex')
		}
	];

	for (const { format, mimeType, bytes } of unsupportedImages) {
		it.each([mimeType, 'image/jpeg', 'image/png', 'image/webp'])(
			`rejects ${format} content advertised as %s without writing files`,
			async (advertisedMimeType) => {
				const directory = await mkdtemp(join(tmpdir(), 'review-image-rejection-'));
				const previousDirectory = process.env.REVIEW_IMAGE_DIR;
				process.env.REVIEW_IMAGE_DIR = directory;
				try {
					const result = await uploadReviewImage(
						new File([bytes], `upload.${getImageExtension(advertisedMimeType) ?? format}`, {
							type: advertisedMimeType
						}),
						{ required: true, writeFailureMessage: 'Kunde inte ladda upp bilden' }
					);
					expect(result).toEqual({
						ok: false,
						problem: {
							status: 400,
							pointer: '/image',
							message:
								advertisedMimeType === mimeType
									? 'Ogiltig filtyp. Endast JPEG, PNG och WebP är tillåtna'
									: 'Bildens innehåll matchar inte filtypen'
						}
					});
					expect(await readdir(directory)).toEqual([]);
				} finally {
					if (previousDirectory === undefined) delete process.env.REVIEW_IMAGE_DIR;
					else process.env.REVIEW_IMAGE_DIR = previousDirectory;
					await rm(directory, { recursive: true, force: true });
				}
			}
		);
	}
});

describe('review image uploads', () => {
	let directory: string;

	beforeEach(async () => {
		directory = await mkdtemp(join(tmpdir(), 'review-image-upload-'));
		vi.stubEnv('REVIEW_IMAGE_DIR', directory);
	});

	afterEach(async () => {
		vi.unstubAllEnvs();
		await rm(directory, { recursive: true, force: true });
	});

	const options = { required: true, writeFailureMessage: 'Kunde inte ladda upp bilden' };
	const jpeg = (bytes: Buffer<ArrayBuffer>) =>
		new File([bytes], 'image.jpg', { type: 'image/jpeg' });

	it('accepts a 25 MiB web file and rejects one more byte before reading', async () => {
		const bytes = Buffer.alloc(25 * 1024 * 1024 + 1);
		(await createImageWithExif('image/jpeg')).copy(bytes);
		const oversized = jpeg(bytes);
		const read = vi.spyOn(oversized, 'bytes');
		await expect(uploadReviewImage(oversized, options)).resolves.toMatchObject({
			ok: false,
			problem: { status: 400, pointer: '/image', message: 'Bilden är för stor (max 25 MB)' }
		});
		expect(read).not.toHaveBeenCalled();
		expect(await readdir(directory)).toEqual([]);
		await expect(uploadReviewImage(jpeg(bytes.subarray(0, -1)), options)).resolves.toMatchObject({
			ok: true,
			upload: { dimensions: { width: 2, height: 2 } }
		});
	});

	it('accepts 55 megapixels, rejects larger originals without writing, and releases capacity', async () => {
		const create = async (width: number) =>
			jpeg(
				await sharp({
					create: { width, height: 5000, channels: 3, background: 'white' }
				})
					.jpeg()
					.toBuffer()
			);
		await expect(uploadReviewImage(await create(11_001), options)).resolves.toMatchObject({
			ok: false,
			problem: { status: 400, pointer: '/image', message: 'Bilden får ha högst 55 megapixlar.' }
		});
		expect(await readdir(directory)).toEqual([]);
		await expect(uploadReviewImage(await create(11_000), options)).resolves.toMatchObject({
			ok: true,
			upload: { dimensions: { width: 11_000, height: 5000 } }
		});
	}, 20_000);

	it('rejects concurrent uploads before reading bytes and permits a retry after failure', async () => {
		const first = jpeg(Buffer.from('invalid'));
		const second = jpeg(await createImageWithExif('image/jpeg'));
		const read = vi.spyOn(second, 'bytes');
		const pending = uploadReviewImage(first, options);
		const busy = uploadReviewImage(second, { ...options, required: false });
		await expect(pending).resolves.toMatchObject({ ok: false, problem: { status: 400 } });
		await expect(busy).resolves.toMatchObject({
			ok: false,
			problem: { status: 503, code: 'image_busy', pointer: '/image' }
		});
		expect(read).not.toHaveBeenCalled();
		expect(await readdir(directory)).toEqual([]);
		await expect(uploadReviewImage(second, options)).resolves.toMatchObject({ ok: true });
	});

	it.each([
		['photo.jpg', 'image/jpeg'],
		['photo.jpeg', 'image/jpeg'],
		['photo.JPEG', 'image/jpeg'],
		['photo.png', 'image/png'],
		['photo.webp', 'image/webp']
	])('accepts %s with matching contents', async (name, type) => {
		const bytes = await createImageWithExif(type);
		const result = await uploadReviewImage(new File([bytes], name, { type }), options);

		expect(result).toMatchObject({ ok: true, upload: { dimensions: { width: 2, height: 2 } } });
		expect(await readdir(directory)).toEqual([
			expect.stringMatching(/^[\da-f]{24}\.(jpg|png|webp)$/)
		]);
	});

	it.each(['photo.png', 'photo.gif', 'photo', 'jpg', 'photo.jpg.png'])(
		'rejects JPEG content named %s without writing a file',
		async (name) => {
			const type = 'image/jpeg';
			const bytes = await createImageWithExif(type);

			await expect(
				uploadReviewImage(new File([bytes], name, { type }), {
					required: false,
					writeFailureMessage: 'Kunde inte uppdatera recensionen'
				})
			).resolves.toEqual({
				ok: false,
				problem: { status: 400, pointer: '/image', message: 'Filändelsen matchar inte bildtypen' }
			});
			expect(await readdir(directory)).toEqual([]);
		}
	);
});
