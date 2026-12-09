import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
	connect: vi.fn(),
	close: vi.fn(),
	findOne: vi.fn(),
	insertOne: vi.fn(),
	hash: vi.fn()
}));

vi.mock('mongodb', async (importOriginal) => ({
	...(await importOriginal<typeof import('mongodb')>()),
	MongoClient: class {
		connect = mocks.connect;
		close = mocks.close;
		db = () => ({ collection: () => ({ findOne: mocks.findOne, insertOne: mocks.insertOne }) });
	}
}));

vi.mock('argon2', () => ({ hash: mocks.hash }));

const runCreateUser = async (password: string, ...args: string[]) => {
	const originalArgs = process.argv;
	const originalExitCode = process.exitCode;
	try {
		process.argv = ['node', 'scripts/create-user.js', 'test-editor', password, ...args];
		await import('../../../scripts/create-user.js');
		return process.exitCode;
	} finally {
		process.argv = originalArgs;
		process.exitCode = originalExitCode;
	}
};

describe('create-user script', () => {
	beforeEach(() => {
		vi.resetModules();
		vi.resetAllMocks();
		vi.stubEnv('MONGO_URI', 'mongodb://127.0.0.1:1/enstorstark');
		mocks.findOne.mockResolvedValue(null);
		mocks.hash.mockResolvedValue('synthetic-password-hash');
		mocks.insertOne.mockResolvedValue({ insertedId: 'test-id' });
		vi.spyOn(console, 'log').mockImplementation(() => undefined);
		vi.spyOn(console, 'error').mockImplementation(() => undefined);
	});

	afterEach(() => {
		vi.restoreAllMocks();
		vi.unstubAllEnvs();
	});

	it.each(['a', '🍺'])('rejects a 14-character password before connecting', async (character) => {
		const exitCode = await runCreateUser(character.repeat(14));

		expect(mocks.connect).not.toHaveBeenCalled();
		expect(mocks.hash).not.toHaveBeenCalled();
		expect(mocks.insertOne).not.toHaveBeenCalled();
		expect(exitCode).toBe(1);
	});

	it('creates an account with exactly 15 characters', async () => {
		const password = 'a'.repeat(15);
		await runCreateUser(password);

		expect(mocks.hash).toHaveBeenCalledExactlyOnceWith(password, expect.any(Object));
		expect(mocks.insertOne).toHaveBeenCalledExactlyOnceWith({
			_id: expect.anything(),
			username: 'test-editor',
			password: 'synthetic-password-hash'
		});
		expect(mocks.close).toHaveBeenCalledOnce();
	});

	it('preserves an existing account when using --if-missing', async () => {
		mocks.findOne.mockResolvedValue({ username: 'test-editor', password: 'legacy-hash' });
		await runCreateUser('a'.repeat(15), '--if-missing');

		expect(mocks.findOne).toHaveBeenCalledExactlyOnceWith({ username: 'test-editor' });
		expect(mocks.hash).not.toHaveBeenCalled();
		expect(mocks.insertOne).not.toHaveBeenCalled();
		expect(mocks.close).toHaveBeenCalledOnce();
	});
});
