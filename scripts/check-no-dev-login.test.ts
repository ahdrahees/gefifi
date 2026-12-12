import { execFile } from 'node:child_process';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { afterEach, describe, expect, it } from 'vitest';

const execFileAsync = promisify(execFile);
const GUARD_PATH = fileURLToPath(new URL('./check-no-dev-login.mjs', import.meta.url));

type GuardResult = {
	code: number;
	stdout: string;
	stderr: string;
};

const fixtures: string[] = [];

async function createFixture(files: Record<string, string> = {}): Promise<string> {
	const root = await mkdtemp(join(tmpdir(), 'dev-login-guard-'));
	fixtures.push(root);

	for (const [path, contents] of Object.entries(files)) {
		const filePath = join(root, 'build', path);
		await mkdir(dirname(filePath), { recursive: true });
		await writeFile(filePath, contents);
	}

	return root;
}

async function runGuard(cwd: string): Promise<GuardResult> {
	try {
		const { stdout, stderr } = await execFileAsync(process.execPath, [GUARD_PATH], { cwd });
		return { code: 0, stdout, stderr };
	} catch (error) {
		const failure = error as { code?: number; stdout?: string; stderr?: string };
		return {
			code: failure.code ?? 1,
			stdout: failure.stdout ?? '',
			stderr: failure.stderr ?? ''
		};
	}
}

afterEach(async () => {
	await Promise.all(fixtures.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});

describe('check-no-dev-login', () => {
	it('passes a clean production build', async () => {
		const cwd = await createFixture({
			'index.html': '<!doctype html><title>Clean</title>',
			'_app/immutable/app.js': 'console.log("clean");'
		});

		const result = await runGuard(cwd);

		expect(result.code).toBe(0);
		expect(result.stdout).toContain('no dev-only login code');
	});

	it('fails when build/ is missing', async () => {
		const cwd = await createFixture();

		const result = await runGuard(cwd);

		expect(result.code).toBe(1);
		expect(result.stderr).toContain('build/ not found');
	});

	it('fails when the dev endpoint reaches the bundle', async () => {
		const cwd = await createFixture({
			'_app/immutable/chunk.js': 'fetch("/__dev-test/users");'
		});

		const result = await runGuard(cwd);

		expect(result.code).toBe(1);
		expect(result.stderr).toContain('dev-login marker "__dev-test"');
	});

	it('fails when the test-user UI label reaches the bundle', async () => {
		const cwd = await createFixture({
			'index.html': '<span>Local dev · test users</span>'
		});

		const result = await runGuard(cwd);

		expect(result.code).toBe(1);
		expect(result.stderr).toContain('dev-login marker');
	});

	it('fails when a seeded account reaches the bundle', async () => {
		const cwd = await createFixture({
			'_app/immutable/chunk.js': 'const email = "ravi.menon@example.test";'
		});

		const result = await runGuard(cwd);

		expect(result.code).toBe(1);
		expect(result.stderr).toContain('seeded @example.test account');
	});
});
