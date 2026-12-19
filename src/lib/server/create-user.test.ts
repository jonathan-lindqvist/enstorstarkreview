import { PassThrough } from 'node:stream';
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

const runCreateUser = async (...args: string[]) => {
	const originalArgs = process.argv;
	const originalExitCode = process.exitCode;
	try {
		process.argv = ['bun', 'scripts/create-user.js', 'test-editor', ...args];
		await import('../../../scripts/create-user.js');
		return process.exitCode;
	} finally {
		process.argv = originalArgs;
		process.exitCode = originalExitCode ?? 0;
	}
};

const mockInput = (text: string, interactive = false) => {
	const input = Object.assign(new PassThrough(), { isTTY: interactive, setRawMode: vi.fn() });
	const output = Object.assign(new PassThrough(), { isTTY: interactive });
	const writes: string[] = [];
	output.on('data', (chunk) => writes.push(String(chunk)));
	vi.spyOn(process, 'stdin', 'get').mockReturnValue(input as unknown as typeof process.stdin);
	vi.spyOn(process, 'stderr', 'get').mockReturnValue(output as unknown as typeof process.stderr);
	input.end(text);
	return { input, writes };
};

describe('create-user script', () => {
	beforeEach(() => {
		vi.resetModules();
		vi.resetAllMocks();
		vi.stubEnv('MONGO_URI', 'mongodb://127.0.0.1:1/enstorstark');
		mocks.findOne.mockResolvedValue(null);
		mocks.hash.mockResolvedValue('synthetic-password-hash');
		vi.spyOn(Bun.password, 'hash').mockImplementation(mocks.hash);
		mocks.insertOne.mockResolvedValue({ insertedId: 'test-id' });
		vi.spyOn(console, 'log').mockImplementation(() => undefined);
		vi.spyOn(console, 'error').mockImplementation(() => undefined);
	});

	afterEach(() => {
		vi.restoreAllMocks();
		vi.unstubAllEnvs();
	});

	it.each(['a', '🍺'])('rejects a 14-character password before connecting', async (character) => {
		mockInput(`${character.repeat(14)}\n`);
		const exitCode = await runCreateUser('--password-stdin');

		expect(mocks.connect).not.toHaveBeenCalled();
		expect(mocks.hash).not.toHaveBeenCalled();
		expect(mocks.insertOne).not.toHaveBeenCalled();
		expect(exitCode).toBe(1);
	});

	it('creates an account with exactly 15 characters', async () => {
		const password = 'a'.repeat(15);
		mockInput(`${password}\n`);
		await runCreateUser('--password-stdin');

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
		mockInput(`${'a'.repeat(15)}\n`);
		await runCreateUser('--password-stdin', '--if-missing');

		expect(mocks.findOne).toHaveBeenCalledExactlyOnceWith({ username: 'test-editor' });
		expect(mocks.hash).not.toHaveBeenCalled();
		expect(mocks.insertOne).not.toHaveBeenCalled();
		expect(mocks.close).toHaveBeenCalledOnce();
	});

	it('prompts on a terminal and hashes the entered password without echoing or trimming it', async () => {
		const password = ' Påhittat 🍺 lösenord! ';
		const { input, writes } = mockInput(`${password}\r`, true);

		expect((await runCreateUser()) ?? 0).toBe(0);
		expect(writes.join('')).toBe('Lösenord: \n');
		expect(input.setRawMode.mock.calls).toEqual([[true], [false]]);
		expect(mocks.hash).toHaveBeenCalledExactlyOnceWith(password, expect.any(Object));
		expect(mocks.insertOne).toHaveBeenCalledOnce();
	});

	it('restores terminal settings and cancels without database work on Ctrl+C', async () => {
		const { input } = mockInput('partly typed\u0003', true);

		expect(await runCreateUser()).toBe(1);
		expect(input.setRawMode.mock.calls).toEqual([[true], [false]]);
		expect(mocks.connect).not.toHaveBeenCalled();
		expect(mocks.hash).not.toHaveBeenCalled();
	});

	it('cancels without database work if the terminal closes before Enter', async () => {
		const { input } = mockInput('unfinished-example-password', true);

		expect(await runCreateUser()).toBe(1);
		expect(input.setRawMode.mock.calls).toEqual([[true], [false]]);
		expect(mocks.connect).not.toHaveBeenCalled();
	});

	it('rejects positional passwords without printing them or connecting', async () => {
		const password = 'example-argv-password';
		const { writes } = mockInput('');

		expect(await runCreateUser(password)).toBe(1);
		expect(writes.join('')).not.toContain(password);
		expect(vi.mocked(console.error).mock.calls.flat().join(' ')).not.toContain(password);
		expect(vi.mocked(console.log).mock.calls.flat().join(' ')).not.toContain(password);
		expect(mocks.connect).not.toHaveBeenCalled();
	});

	it('requires the stdin flag for redirected input', async () => {
		mockInput('example-piped-password\n');

		expect(await runCreateUser()).toBe(1);
		expect(mocks.connect).not.toHaveBeenCalled();
	});

	it('rejects password-stdin on an echoing terminal', async () => {
		const { input } = mockInput('', true);

		expect(await runCreateUser('--password-stdin')).toBe(1);
		expect(input.setRawMode).not.toHaveBeenCalled();
		expect(mocks.connect).not.toHaveBeenCalled();
	});

	it('rejects a password above the UTF-16 limit before connecting', async () => {
		mockInput(`${'🍺'.repeat(128)}\n`);

		expect(await runCreateUser('--password-stdin')).toBe(1);
		expect(console.error).toHaveBeenCalledWith(
			'❌ Invalid password:',
			'Password must be at most 255 UTF-16 code units'
		);
		expect(mocks.connect).not.toHaveBeenCalled();
	});
});
