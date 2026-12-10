#!/usr/bin/env node
/**
 * Production source-leak guard.
 *
 * The deployed site is the contents of `build/`, served verbatim by
 * Cloudflare Pages and Firebase Hosting. Fail the build if that directory
 * contains source maps, raw framework sources, or sourceMappingURL references.
 */

import { readdir, readFile } from 'node:fs/promises';
import { extname, join, relative } from 'node:path';

const BUILD_DIR = join(process.cwd(), 'build');

// Raw sources that should never appear in a deployed frontend bundle.
const RAW_SOURCE_EXTENSIONS = new Set(['.ts', '.tsx', '.svelte', '.jsx', '.vue']);

// Covers `//# sourceMappingURL=` and `/*# sourceMappingURL=` variants.
const SOURCE_MAP_REFERENCE = /sourceMappingURL\s*=/;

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
		console.error('[source-leak] build/ not found; run `vite build` first.');
		process.exit(1);
	}
	throw error;
}

const problems = [];

for (const file of files) {
	const path = relative(process.cwd(), file);
	const extension = extname(file).toLowerCase();

	if (extension === '.map') {
		problems.push(`${path}: source map file`);
		continue;
	}

	if (RAW_SOURCE_EXTENSIONS.has(extension)) {
		problems.push(`${path}: raw source file`);
		continue;
	}

	// Only text assets can carry a sourceMappingURL comment.
	if (['.js', '.mjs', '.cjs', '.css', '.html'].includes(extension)) {
		const contents = await readFile(file, 'utf8');
		if (SOURCE_MAP_REFERENCE.test(contents)) {
			problems.push(`${path}: sourceMappingURL reference`);
		}
	}
}

if (problems.length > 0) {
	console.error('[source-leak] production build contains source artifacts:');
	for (const problem of problems) console.error(`  - ${problem}`);
	process.exit(1);
}

console.log(`[source-leak] clean: ${files.length} files, no maps or raw sources.`);
