import { execFile } from 'node:child_process';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { afterEach, describe, expect, it } from 'vitest';

const execFileAsync = promisify(execFile);
const GUARD_PATH = fileURLToPath(new URL('./check-no-source-maps.mjs', import.meta.url));

type GuardResult = {
	code: number;
	stdout: string;
	stderr: string;
};

const fixtures: string[] = [];

async function createFixture(files: Record<string, string> = {}): Promise<string> {
	const root = await mkdtemp(join(tmpdir(), 'source-leak-guard-'));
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

describe('check-no-source-maps', () => {
	it('passes a clean build, including CommonJS output', async () => {
		const cwd = await createFixture({
			'index.html': '<!doctype html><title>Clean</title>',
			'_app/immutable/app.js': 'console.log("clean");',
			'_app/immutable/worker.cjs': 'module.exports = {};'
		});

		const result = await runGuard(cwd);

		expect(result.code).toBe(0);
		expect(result.stdout).toContain('no maps or raw sources');
	});

	it('fails when build/ is missing', async () => {
		const cwd = await createFixture();

		const result = await runGuard(cwd);

		expect(result.code).toBe(1);
		expect(result.stderr).toContain('build/ not found');
	});

	it('fails on nested source map files', async () => {
		const cwd = await createFixture({
			'_app/immutable/chunks/chunk.js': 'console.log("clean");',
			'_app/immutable/chunks/chunk.js.map': '{}'
		});

		const result = await runGuard(cwd);

		expect(result.code).toBe(1);
		expect(result.stderr).toContain('chunk.js.map: source map file');
	});

	it('fails on raw source files', async () => {
		const cwd = await createFixture({
			'src/App.svelte': '<script>let value = 1;</script>'
		});

		const result = await runGuard(cwd);

		expect(result.code).toBe(1);
		expect(result.stderr).toContain('App.svelte: raw source file');
	});

	it('fails on sourceMappingURL references in JavaScript', async () => {
		const cwd = await createFixture({
			'_app/immutable/app.js': 'console.log("clean");\n//# sourceMappingURL=app.js.map\n'
		});

		const result = await runGuard(cwd);

		expect(result.code).toBe(1);
		expect(result.stderr).toContain('app.js: sourceMappingURL reference');
	});

	it('fails on inline data: source maps', async () => {
		const cwd = await createFixture({
			'_app/immutable/app.js':
				'console.log("clean");\n//# sourceMappingURL=data:application/json;base64,eyJ2ZXJzaW9uIjozfQ==\n'
		});

		const result = await runGuard(cwd);

		expect(result.code).toBe(1);
		expect(result.stderr).toContain('app.js: sourceMappingURL reference');
	});

	it('fails on sourceMappingURL references in CommonJS', async () => {
		const cwd = await createFixture({
			'_app/immutable/worker.cjs': 'module.exports = {};\n//# sourceMappingURL=worker.cjs.map\n'
		});

		const result = await runGuard(cwd);

		expect(result.code).toBe(1);
		expect(result.stderr).toContain('worker.cjs: sourceMappingURL reference');
	});
});
