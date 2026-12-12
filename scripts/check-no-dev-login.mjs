#!/usr/bin/env node
/**
 * Production dev-login leak guard.
 *
 * The local test-user login panel is dev-server only: its UI is guarded by
 * `import.meta.env.DEV` and its token minting lives in `vite.local.config.ts`.
 * The deployed site is the contents of `build/`, so fail the build if any
 * dev-login marker, endpoint, or seeded test account survives into it.
 */

import { readdir, readFile } from 'node:fs/promises';
import { extname, join, relative } from 'node:path';

const BUILD_DIR = join(process.cwd(), 'build');

// Markers that must never appear in a deployed frontend bundle.
const FORBIDDEN_MARKERS = [
	'__dev-test',
	'devTestLogin',
	'DevTestUser',
	'Local dev · test users',
	'ENABLE_DEV_TEST_LOGIN'
];

// Seeded local accounts use @example.test; real users must never be seeded.
const SEEDED_EMAIL = /@example\.test\b/;

const TEXT_EXTENSIONS = new Set(['.js', '.mjs', '.cjs', '.css', '.html', '.json']);

async function walk(dir) {
	const entries = await readdir(dir, { withFileTypes: true });
	const files = [];

	for (const entry of entries) {
		const fullPath = join(dir, entry.name);
		if (entry.isDirectory()) files.push(...(await walk(fullPath)));
		else if (entry.isFile()) files.push(fullPath);
	}

	return files;
}

let files;
try {
	files = await walk(BUILD_DIR);
} catch (error) {
	if (error.code === 'ENOENT') {
		console.error('[dev-login-leak] build/ not found; run `vite build` first.');
		process.exit(1);
	}
	throw error;
}

const problems = [];

for (const file of files) {
	if (!TEXT_EXTENSIONS.has(extname(file).toLowerCase())) continue;

	const contents = await readFile(file, 'utf8');
	const path = relative(process.cwd(), file);

	for (const marker of FORBIDDEN_MARKERS) {
		if (contents.includes(marker)) problems.push(`${path}: dev-login marker "${marker}"`);
	}
	if (SEEDED_EMAIL.test(contents)) {
		problems.push(`${path}: seeded @example.test account`);
	}
}

if (problems.length > 0) {
	console.error('[dev-login-leak] production build contains dev-only test login code:');
	for (const problem of problems) console.error(`  - ${problem}`);
	console.error('Keep the test-user panel behind import.meta.env.DEV and its token');
	console.error('minting in vite.local.config.ts (dev server only).');
	process.exit(1);
}

console.log(`[dev-login-leak] clean: ${files.length} files, no dev-only login code.`);
