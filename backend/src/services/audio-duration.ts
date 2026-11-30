// backend/src/services/audio-duration.ts
//
// Server-side audio duration probe. MediaRecorder WebM files have no duration
// header, so the WebM path reads cluster/block timecodes directly. Other
// formats are handled by music-metadata.

interface Vint {
	value: number;
	length: number;
	unknown?: boolean;
}

interface WebmState {
	timecodeScale: number;
	duration?: number;
	maxTicks: number;
	hasCluster: boolean;
}

function readVint(buffer: Uint8Array, offset: number, end: number, isId: boolean): Vint | null {
	if (offset >= end) return null;
	const first = buffer[offset];
	if (first === 0) return null;

	let length = 1;
	let mask = 0x80;
	while (length <= 8 && (first & mask) === 0) {
		mask >>= 1;
		length += 1;
	}
	if (length > 8 || offset + length > end) return null;

	let value = isId ? first : first & (mask - 1);
	for (let i = 1; i < length; i += 1) value = value * 256 + buffer[offset + i];

	if (!isId) {
		const unknownMarker = 2 ** (7 * length) - 1;
		if (value === unknownMarker) return { value: 0, length, unknown: true };
	}
	return { value, length };
}

function readUint(buffer: Uint8Array, start: number, end: number): number {
	let value = 0;
	for (let i = start; i < end; i += 1) value = value * 256 + buffer[i];
	return value;
}

function readFloat(buffer: Uint8Array, start: number, end: number): number | undefined {
	const length = end - start;
	if (length !== 4 && length !== 8) return undefined;
	const view = new DataView(buffer.buffer, buffer.byteOffset + start, length);
	return length === 4 ? view.getFloat32(0) : view.getFloat64(0);
}

function readBlockRelative(buffer: Uint8Array, start: number, end: number): number | null {
	const track = readVint(buffer, start, end, false);
	if (!track) return null;
	const p = start + track.length;
	if (p + 2 > end) return null;
	const value = (buffer[p] << 8) | buffer[p + 1];
	return (value << 16) >> 16;
}

function blockGroupRelative(buffer: Uint8Array, start: number, end: number): number | null {
	let p = start;
	while (p < end) {
		const id = readVint(buffer, p, end, true);
		if (!id) return null;
		const size = readVint(buffer, p + id.length, end, false);
		if (!size) return null;
		const childStart = p + id.length + size.length;
		const childEnd = size.unknown ? end : Math.min(end, childStart + size.value);
		if (id.value === 0xa1) return readBlockRelative(buffer, childStart, childEnd);
		p = childEnd;
	}
	return null;
}

function finishCluster(state: WebmState, clusterTime: number, maxRel: number): void {
	state.hasCluster = true;
	state.maxTicks = Math.max(state.maxTicks, clusterTime + maxRel);
}

function parseCluster(buffer: Uint8Array, start: number, end: number, state: WebmState): number {
	let p = start;
	let clusterTime = 0;
	let maxRel = 0;

	while (p < end) {
		const id = readVint(buffer, p, end, true);
		if (!id) break;

		// Unknown-sized clusters end where the next cluster begins.
		if (id.value === 0x1f43b675) {
			finishCluster(state, clusterTime, maxRel);
			return p;
		}

		const size = readVint(buffer, p + id.length, end, false);
		if (!size) break;
		const dataStart = p + id.length + size.length;
		const dataEnd = size.unknown ? end : Math.min(end, dataStart + size.value);

		if (id.value === 0xe7) {
			clusterTime = readUint(buffer, dataStart, dataEnd);
		} else if (id.value === 0xa3) {
			const rel = readBlockRelative(buffer, dataStart, dataEnd);
			if (rel !== null) maxRel = Math.max(maxRel, rel);
		} else if (id.value === 0xa0) {
			const rel = blockGroupRelative(buffer, dataStart, dataEnd);
			if (rel !== null) maxRel = Math.max(maxRel, rel);
		}

		p = dataEnd;
	}

	finishCluster(state, clusterTime, maxRel);
	return p;
}

function walk(buffer: Uint8Array, start: number, end: number, state: WebmState): void {
	let offset = start;
	while (offset < end) {
		const id = readVint(buffer, offset, end, true);
		if (!id) return;
		const size = readVint(buffer, offset + id.length, end, false);
		if (!size) return;
		const dataStart = offset + id.length + size.length;
		const dataEnd = size.unknown ? end : Math.min(end, dataStart + size.value);

		if (id.value === 0x2ad7b1) {
			state.timecodeScale = readUint(buffer, dataStart, dataEnd) || 1_000_000;
		} else if (id.value === 0x4489) {
			state.duration = readFloat(buffer, dataStart, dataEnd);
		} else if (id.value === 0x18538067 || id.value === 0x1549a966) {
			walk(buffer, dataStart, dataEnd, state);
		} else if (id.value === 0x1f43b675) {
			offset = parseCluster(buffer, dataStart, dataEnd, state);
			continue;
		}

		offset = size.unknown ? end : dataEnd;
	}
}

/**
 * Returns duration in milliseconds from a WebM/Matroska buffer, or null when
 * the structure is not parseable. A safety margin covers the last block,
 * whose encoded frame duration is not stored in the container.
 */
export function webmDurationMs(buffer: Uint8Array): number | null {
	if (
		buffer.length < 4 ||
		buffer[0] !== 0x1a ||
		buffer[1] !== 0x45 ||
		buffer[2] !== 0xdf ||
		buffer[3] !== 0xa3
	) {
		return null;
	}

	const state: WebmState = {
		timecodeScale: 1_000_000,
		maxTicks: 0,
		hasCluster: false
	};
	walk(buffer, 0, buffer.length, state);

	const scaleMs = state.timecodeScale / 1_000_000;
	const declared =
		typeof state.duration === 'number' && Number.isFinite(state.duration)
			? state.duration * scaleMs
			: null;
	// MediaRecorder writes no Duration element, so use the last block time
	// plus a margin for the final encoded frame.
	const parsed = state.hasCluster ? (state.maxTicks + 1_000) * scaleMs : null;

	// Never trust a declared duration over the block timeline: a crafted file
	// can claim one second while containing many minutes of audio.
	if (declared !== null && parsed !== null) return Math.max(declared, parsed);
	return declared ?? parsed;
}

interface MusicMetadataModule {
	parseBuffer(
		buffer: Uint8Array,
		options: { mimeType: string; size: number }
	): Promise<{ format: { duration?: number } }>;
}

let metadataModule: Promise<MusicMetadataModule> | null = null;

function loadMusicMetadata(): Promise<MusicMetadataModule> {
	if (!metadataModule) {
		// music-metadata 13 is ESM-only; the backend compiles to CommonJS.
		// new Function keeps Node's real dynamic import instead of TS's require shim.
		const dynamicImport = new Function('specifier', 'return import(specifier)') as (
			specifier: string
		) => Promise<MusicMetadataModule>;
		metadataModule = dynamicImport('music-metadata').catch((error) => {
			metadataModule = null;
			throw error;
		});
	}
	return metadataModule;
}

/**
 * Probes the actual audio duration. Returns null when it cannot be read, so
 * the route can fail closed instead of trusting a client-supplied duration.
 */
export async function getAudioDurationMs(buffer: Buffer, mimeType: string): Promise<number | null> {
	const mime = mimeType.split(';')[0].trim().toLowerCase();

	// Probe the container header, not the client-declared MIME type. A WebM
	// file labelled audio/ogg must still use the cluster timeline.
	const webm = webmDurationMs(buffer);
	if (webm !== null) return webm;

	try {
		const metadata = await loadMusicMetadata();
		const parsed = await metadata.parseBuffer(new Uint8Array(buffer), {
			mimeType: mime,
			size: buffer.length
		});
		const seconds = parsed.format.duration;
		if (typeof seconds === 'number' && Number.isFinite(seconds) && seconds > 0) {
			return seconds * 1000;
		}
	} catch {
		// Fall through to null; the route fails closed.
	}

	return null;
}
