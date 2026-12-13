// gefifi-2/backend/src/file-storage.ts
import { Storage } from '@google-cloud/storage';
import path from 'path';
import crypto from 'crypto';

// --- Configuration ---
const GCS_BUCKET_NAME = process.env.GCS_BUCKET_NAME;
const GCS_AUDIO_BUCKET_NAME = process.env.GCS_AUDIO_BUCKET_NAME;

// --- Lazy Initializer for GCS Client ---
let storage: Storage | null = null;
let audioStorage: Storage | null = null;

/**
 * Gets a singleton instance of the GCS client.
 * Initializes the client on the first call, which is safer for environments
 * like Cloud Run where env vars might not be immediately available on script load.
 * @returns The GCS client instance.
 */
function getStorageClient(): Storage {
	if (!storage) {
		console.log('[FileStorage] GCS client not initialized. Creating new instance...');
		if (!GCS_BUCKET_NAME) {
			throw new Error('[FileStorage] GCS_BUCKET_NAME must be set.');
		}

		const options: { projectId?: string; apiEndpoint?: string } = {
			projectId: process.env.GCP_PROJECT_ID || process.env.FIREBASE_PROJECT_ID
		};

		// If running in a development environment and the Storage emulator host is set,
		// connect to the emulator.
		if (process.env.NODE_ENV !== 'production' && process.env.STORAGE_EMULATOR_HOST) {
			console.log(
				`[FileStorage] Connecting to GCS Emulator at ${process.env.STORAGE_EMULATOR_HOST}`
			);
			// The gcloud-node library expects the full URL, including the protocol.
			// It doesn't need host/port separated like Firestore.
			options.apiEndpoint = `http://${process.env.STORAGE_EMULATOR_HOST}`;
		}

		storage = new Storage(options);
		console.log('[FileStorage] GCS client instance created successfully.');
	}
	return storage;
}

/**
 * Gets a singleton instance of the GCS client for audio files.
 * @returns The GCS client instance for audio storage.
 */
function getAudioStorageClient(): Storage {
	if (!audioStorage) {
		console.log('[FileStorage] Audio GCS client not initialized. Creating new instance...');
		if (!GCS_AUDIO_BUCKET_NAME) {
			throw new Error('[FileStorage] GCS_AUDIO_BUCKET_NAME must be set.');
		}

		const options: { projectId?: string; apiEndpoint?: string } = {
			projectId: process.env.GCP_PROJECT_ID || process.env.FIREBASE_PROJECT_ID
		};

		// If running in a development environment and the Storage emulator host is set,
		// connect to the emulator.
		if (process.env.NODE_ENV !== 'production' && process.env.STORAGE_EMULATOR_HOST) {
			console.log(
				`[FileStorage] Connecting to Audio GCS Emulator at ${process.env.STORAGE_EMULATOR_HOST}`
			);
			options.apiEndpoint = `http://${process.env.STORAGE_EMULATOR_HOST}`;
		}

		audioStorage = new Storage(options);
		console.log('[FileStorage] Audio GCS client instance created successfully.');
	}
	return audioStorage;
}

// No local directories needed - always use GCP buckets

// Remove writeFileAsync as we no longer use local file storage

const generateUniqueFilename = (originalName: string): string => {
	const extension = path.extname(originalName);
	const randomString = crypto.randomBytes(16).toString('hex');
	return `${Date.now()}-${randomString}${extension}`;
};

export class FileValidationError extends Error {
	readonly status = 400;
}

type FileSignature =
	| 'png'
	| 'jpeg'
	| 'gif'
	| 'webp'
	| 'bmp'
	| 'tiff'
	| 'heic'
	| 'avif'
	| 'pdf'
	| 'zip'
	| 'ole'
	| 'dwg'
	| 'dxf'
	| 'svg'
	| 'webm'
	| 'ogg'
	| 'mp3'
	| 'wav'
	| 'mp4';

function hasBytes(buffer: Buffer, offset: number, bytes: number[]): boolean {
	if (buffer.length < offset + bytes.length) return false;
	return bytes.every((byte, index) => buffer[offset + index] === byte);
}

function ascii(buffer: Buffer, length: number): string {
	return buffer.subarray(0, Math.min(length, buffer.length)).toString('utf8');
}

function detectSignature(buffer: Buffer): FileSignature | null {
	if (hasBytes(buffer, 0, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return 'png';
	if (hasBytes(buffer, 0, [0xff, 0xd8, 0xff])) return 'jpeg';
	if (ascii(buffer, 6) === 'GIF87a' || ascii(buffer, 6) === 'GIF89a') return 'gif';
	if (ascii(buffer, 4) === 'RIFF' && buffer.subarray(8, 12).toString('latin1') === 'WEBP')
		return 'webp';
	if (ascii(buffer, 2) === 'BM') return 'bmp';
	if (
		hasBytes(buffer, 0, [0x49, 0x49, 0x2a, 0x00]) ||
		hasBytes(buffer, 0, [0x4d, 0x4d, 0x00, 0x2a])
	)
		return 'tiff';
	if (ascii(buffer, 5) === '%PDF-') return 'pdf';
	if (hasBytes(buffer, 0, [0x50, 0x4b, 0x03, 0x04])) return 'zip';
	if (hasBytes(buffer, 0, [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1])) return 'ole';
	if (ascii(buffer, 4) === 'AC10') return 'dwg';
	if (buffer.subarray(0, 22).toString('latin1') === 'AutoCAD Binary DXF\r\n\x1A\0') return 'dxf';
	if (/^\uFEFF?\s*0\s*\r?\n\s*SECTION\b/i.test(ascii(buffer, 64))) return 'dxf';
	const text = ascii(buffer, 2048).toLowerCase();
	if (text.includes('<svg')) return 'svg';
	if (hasBytes(buffer, 0, [0x1a, 0x45, 0xdf, 0xa3])) return 'webm';
	if (ascii(buffer, 4) === 'OggS') return 'ogg';
	if (
		ascii(buffer, 3) === 'ID3' ||
		hasBytes(buffer, 0, [0xff, 0xfb]) ||
		hasBytes(buffer, 0, [0xff, 0xfa]) ||
		hasBytes(buffer, 0, [0xff, 0xf3]) ||
		hasBytes(buffer, 0, [0xff, 0xf2])
	) {
		return 'mp3';
	}
	if (ascii(buffer, 4) === 'RIFF' && buffer.subarray(8, 12).toString('latin1') === 'WAVE')
		return 'wav';
	if (buffer.subarray(4, 8).toString('latin1') === 'ftyp') {
		const brand = buffer.subarray(8, 12).toString('latin1');
		const boxSize = buffer.length >= 4 ? buffer.readUInt32BE(0) : 0;
		const boxLimit = boxSize >= 16 ? Math.min(buffer.length, boxSize) : buffer.length;
		const compatibleBrands: string[] = [];
		for (let offset = 16; offset + 4 <= boxLimit; offset += 4) {
			compatibleBrands.push(buffer.subarray(offset, offset + 4).toString('latin1'));
		}
		const brands = [brand, ...compatibleBrands];
		if (brands.some((candidate) => candidate === 'avif' || candidate === 'avis')) {
			return 'avif';
		}
		if (
			brands.some((candidate) =>
				['heic', 'heix', 'hevc', 'hevx', 'heis', 'heim', 'mif1', 'msf1'].includes(candidate)
			)
		) {
			return 'heic';
		}
		return 'mp4';
	}
	return null;
}

function expectedSignatures(file: Express.Multer.File): FileSignature[] | null {
	const extension = path.extname(file.originalname).toLowerCase();
	const byExtension: Record<string, FileSignature[]> = {
		'.png': ['png'],
		'.jpg': ['jpeg'],
		'.jpeg': ['jpeg'],
		'.gif': ['gif'],
		'.webp': ['webp'],
		'.bmp': ['bmp'],
		'.tif': ['tiff'],
		'.tiff': ['tiff'],
		'.heic': ['heic'],
		'.heif': ['heic'],
		'.avif': ['avif'],
		'.pdf': ['pdf'],
		'.docx': ['zip'],
		'.xlsx': ['zip'],
		'.doc': ['ole'],
		'.xls': ['ole'],
		'.dwg': ['dwg'],
		'.dxf': ['dxf'],
		'.svg': ['svg'],
		'.webm': ['webm'],
		'.ogg': ['ogg'],
		'.mp3': ['mp3'],
		'.wav': ['wav'],
		'.m4a': ['mp4'],
		'.mp4': ['mp4']
	};

	const byMime: Record<string, FileSignature[]> = {
		'image/png': ['png'],
		'image/jpeg': ['jpeg'],
		'image/jpg': ['jpeg'],
		'image/gif': ['gif'],
		'image/webp': ['webp'],
		'image/bmp': ['bmp'],
		'image/x-ms-bmp': ['bmp'],
		'image/tiff': ['tiff'],
		'image/heic': ['heic'],
		'image/heif': ['heic'],
		'image/avif': ['avif'],
		'image/svg+xml': ['svg'],
		'application/pdf': ['pdf'],
		'application/vnd.openxmlformats-officedocument.wordprocessingml.document': ['zip'],
		'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': ['zip'],
		'application/msword': ['ole'],
		'application/vnd.ms-excel': ['ole'],
		'application/octet-stream': ['dwg', 'dxf'],
		'audio/webm': ['webm'],
		'audio/ogg': ['ogg'],
		'audio/mpeg': ['mp3'],
		'audio/mp3': ['mp3'],
		'audio/wav': ['wav'],
		'audio/x-wav': ['wav'],
		'audio/mp4': ['mp4'],
		'audio/x-m4a': ['mp4']
	};

	const extensionSignatures = byExtension[extension] ?? [];
	// Browsers and MediaRecorder append parameters such as ";codecs=opus".
	const mimeType = (file.mimetype || '').split(';')[0].trim().toLowerCase();
	const mimeSignatures = byMime[mimeType] ?? [];

	if (extensionSignatures.length > 0 && mimeSignatures.length > 0) {
		// A recognized extension and a specific MIME type must agree. Treat
		// application/octet-stream as a generic fallback for CAD files.
		if (mimeType === 'application/octet-stream') {
			return extensionSignatures;
		}
		const intersection = extensionSignatures.filter((signature) =>
			mimeSignatures.includes(signature)
		);
		// Both sides are recognized but disagree: report a metadata mismatch
		// instead of an unsupported type that hides the real cause.
		return intersection.length > 0 ? intersection : null;
	}

	return extensionSignatures.length > 0 ? extensionSignatures : mimeSignatures;
}

/** Decode numeric XML character references inside an attribute value. */
function decodeSvgAttributeValue(value: string): string {
	return value
		.replace(/&#(x?)([0-9a-f]+);/gi, (_match, hex: string, code: string) => {
			const parsed = Number.parseInt(code, hex ? 16 : 10);
			return Number.isFinite(parsed) && parsed >= 0 && parsed <= 0x10ffff
				? String.fromCodePoint(parsed)
				: '';
		})
		.replace(/&colon;/gi, ':')
		.replace(/&tab;|&newline;/gi, '');
}

function findTagEnd(text: string, start: number): number {
	let quote = '';
	for (let index = start + 1; index < text.length; index += 1) {
		const character = text[index];
		if (quote) {
			if (character === quote) quote = '';
			continue;
		}
		if (character === '"' || character === "'") {
			quote = character;
			continue;
		}
		if (character === '>') return index;
	}
	return -1;
}

const UNSAFE_SVG_ELEMENTS = new Set(['script', 'foreignobject', 'iframe', 'object', 'embed']);
const URL_ATTRIBUTES = new Set(['href', 'src', 'action', 'formaction', 'style']);

/** Linear scan of one tag; avoids regex backtracking on malformed input. */
function isUnsafeSvgTag(tag: string): boolean {
	const lower = tag.toLowerCase();
	if (lower.startsWith('<!entity')) return true;

	const nameMatch = /^<\s*\/?\s*([a-z][a-z0-9:-]*)/i.exec(tag);
	if (nameMatch) {
		const qualified = nameMatch[1].toLowerCase();
		const localName = qualified.slice(qualified.lastIndexOf(':') + 1);
		if (UNSAFE_SVG_ELEMENTS.has(localName)) return true;
	}

	let index = 1;
	while (index < tag.length && /[a-z0-9:-]/i.test(tag[index])) index += 1;

	while (index < tag.length) {
		while (index < tag.length && /[\s/]/.test(tag[index])) index += 1;
		if (index >= tag.length || tag[index] === '>') break;

		const nameStart = index;
		while (index < tag.length && !/[\s=/>]/.test(tag[index])) index += 1;
		const name = tag.slice(nameStart, index).toLowerCase();
		while (index < tag.length && /\s/.test(tag[index])) index += 1;

		let value = '';
		if (tag[index] === '=') {
			index += 1;
			while (index < tag.length && /\s/.test(tag[index])) index += 1;
			if (tag[index] === '"' || tag[index] === "'") {
				const quote = tag[index];
				index += 1;
				const valueStart = index;
				while (index < tag.length && tag[index] !== quote) index += 1;
				value = tag.slice(valueStart, index);
				if (tag[index] === quote) index += 1;
			} else {
				const valueStart = index;
				while (index < tag.length && !/[\s>]/.test(tag[index])) index += 1;
				value = tag.slice(valueStart, index);
			}
		}

		const localName = name.slice(name.lastIndexOf(':') + 1);
		if (localName.startsWith('on') && localName.length > 2) return true;
		if (URL_ATTRIBUTES.has(localName)) {
			const decoded = decodeSvgAttributeValue(value)
				.toLowerCase()
				.replace(/[\u0000-\u0020]+/g, '');
			if (decoded.includes('javascript:') || decoded.includes('data:text/html')) return true;
		}
	}

	return false;
}

function hasSvgRoot(buffer: Buffer): boolean {
	return buffer.toString('utf8').toLowerCase().includes('<svg');
}

/** Linear, quote-aware scan for active content in an SVG upload. */
function hasUnsafeSvg(buffer: Buffer): boolean {
	const text = buffer.toString('utf8');
	if (text.toLowerCase().includes('<!entity')) return true;

	let index = 0;
	while ((index = text.indexOf('<', index)) !== -1) {
		if (text.startsWith('<!--', index)) {
			const end = text.indexOf('-->', index + 4);
			if (end === -1) return true;
			index = end + 3;
			continue;
		}
		if (text.startsWith('<![CDATA[', index)) {
			const end = text.indexOf(']]>', index + 9);
			if (end === -1) return true;
			index = end + 3;
			continue;
		}
		const end = findTagEnd(text, index);
		if (end === -1) return true;
		if (isUnsafeSvgTag(text.slice(index, end + 1))) return true;
		index = end + 1;
	}
	return false;
}

/**
 * Reject files whose bytes do not match their claimed extension or MIME type.
 * Multer's fileFilter only sees the client-provided metadata; this check runs
 * after the buffer is loaded and stops a text file renamed `.png` from being
 * published as a photo.
 */
export function assertFileContentType(file: Express.Multer.File): void {
	if (!file.buffer || file.buffer.length === 0) {
		throw new FileValidationError('The uploaded file is empty.');
	}

	const expected = expectedSignatures(file);
	if (expected === null) {
		throw new FileValidationError(
			`File extension does not match its MIME type (${file.originalname || 'unnamed'} / ${file.mimetype || 'unknown'}).`
		);
	}
	if (expected.length === 0) {
		throw new FileValidationError(`Unsupported file type: ${file.mimetype || 'unknown'}.`);
	}

	// XML permits a prologue/comment before the root element, so locate the
	// SVG root across the full accepted buffer instead of a fixed prefix.
	if (expected.includes('svg')) {
		if (!hasSvgRoot(file.buffer)) {
			throw new FileValidationError(
				`File content does not match its type (${file.originalname || file.mimetype}).`
			);
		}
		if (hasUnsafeSvg(file.buffer)) {
			throw new FileValidationError('SVG uploads cannot contain scripts or event handlers.');
		}
		return;
	}

	const detected = detectSignature(file.buffer);
	if (!detected || !expected.includes(detected)) {
		throw new FileValidationError(
			`File content does not match its type (${file.originalname || file.mimetype}).`
		);
	}
}

/** Best-effort removal for files uploaded by an attempt that was not saved. */
export async function deleteUploadedFile(filePath: string): Promise<void> {
	if (!filePath) return;
	try {
		const url = new URL(filePath);
		const parts = url.pathname.split('/').filter(Boolean);
		const bucketName = parts.shift();
		const objectPath = parts.join('/');
		if (!bucketName || !objectPath) return;
		await getStorageClient().bucket(bucketName).file(objectPath).delete({ ignoreNotFound: true });
	} catch (error) {
		console.warn('[FileStorage] Could not clean up an unsaved upload:', error);
	}
}

/**
 * The main file upload handler for general files.
 * @param file The file object from multer (Express.Multer.File).
 * @returns An object containing the public URL (`filePath`) and the `fileName`.
 */
export const uploadFile = async (
	file: Express.Multer.File
): Promise<{ filePath: string; fileName: string }> => {
	if (!file) {
		throw new Error('No file provided for upload.');
	}

	assertFileContentType(file);
	const uniqueFilename = generateUniqueFilename(file.originalname);

	// Always upload to GCS (both development and production)
	const gcsClient = getStorageClient();
	if (!GCS_BUCKET_NAME) {
		throw new Error('[FileStorage] GCS_BUCKET_NAME is not set.');
	}
	const bucket = gcsClient.bucket(GCS_BUCKET_NAME);
	const blob = bucket.file(uniqueFilename);

	const blobStream = blob.createWriteStream({
		resumable: false,
		contentType: file.mimetype
	});

	await new Promise<void>((resolve, reject) => {
		blobStream.on('error', (err) => {
			console.error('[FileStorage] GCS Upload Error:', err);
			reject(new Error('Failed to upload file to Google Cloud Storage.'));
		});
		blobStream.on('finish', () => {
			resolve();
		});
		blobStream.end(file.buffer);
	});

	let STORAGE_BASE_URL = 'https://storage.googleapis.com';

	if (process.env.NODE_ENV !== 'production' && process.env.STORAGE_EMULATOR_HOST) {
		console.log(
			`[FileStorage] Uploading file to GCS Emulator at ${process.env.STORAGE_EMULATOR_HOST}`
		);
		STORAGE_BASE_URL = `http://${process.env.STORAGE_EMULATOR_HOST}`;
	}

	const filePath = `${STORAGE_BASE_URL}/${GCS_BUCKET_NAME}/${uniqueFilename}`;
	return { filePath, fileName: uniqueFilename };
};

/**
 * Generic file upload handler for entity attachments.
 * Uploads files to organized folders: attachments/[entityType]/[entityId]/[unique_file_name]
 * @param file The file object from multer (Express.Multer.File).
 * @param entityType The type of entity (e.g., 'material-requests', 'contracts', 'work-requests').
 * @param entityId The ID of the entity this file belongs to.
 * @returns An object containing the public URL (`filePath`) and the `fileName`.
 */
export const uploadEntityAttachment = async (
	file: Express.Multer.File,
	entityType: string,
	entityId: string
): Promise<{ filePath: string; fileName: string }> => {
	if (!file) {
		throw new Error('No file provided for upload.');
	}

	if (!entityType || !entityId) {
		throw new Error('Entity type and entity ID are required for attachment upload.');
	}

	assertFileContentType(file);
	const uniqueFilename = generateUniqueFilename(file.originalname);
	const destinationPath = `attachments/${entityType}/${entityId}/${uniqueFilename}`;

	// Always upload to GCS (both development and production)
	const gcsClient = getStorageClient();
	if (!GCS_BUCKET_NAME) {
		throw new Error('[FileStorage] GCS_BUCKET_NAME is not set.');
	}

	const bucket = gcsClient.bucket(GCS_BUCKET_NAME);
	const blob = bucket.file(destinationPath);

	const blobStream = blob.createWriteStream({
		resumable: false,
		contentType: file.mimetype,
		metadata: {
			metadata: {
				entityType: entityType,
				entityId: entityId,
				uploadedAt: new Date().toISOString()
			}
		}
	});

	await new Promise<void>((resolve, reject) => {
		blobStream.on('error', (err) => {
			console.error('[FileStorage] Entity Attachment GCS Upload Error:', err);
			reject(new Error('Failed to upload attachment to Google Cloud Storage.'));
		});
		blobStream.on('finish', () => {
			resolve();
		});
		blobStream.end(file.buffer);
	});

	let STORAGE_BASE_URL = 'https://storage.googleapis.com';

	if (process.env.NODE_ENV !== 'production' && process.env.STORAGE_EMULATOR_HOST) {
		console.log(
			`[FileStorage] Uploading entity attachment to GCS Emulator at ${process.env.STORAGE_EMULATOR_HOST}`
		);
		STORAGE_BASE_URL = `http://${process.env.STORAGE_EMULATOR_HOST}`;
	}

	const filePath = `${STORAGE_BASE_URL}/${GCS_BUCKET_NAME}/${destinationPath}`;
	return { filePath, fileName: uniqueFilename };
};

/**
 * Uploads a user avatar image.
 * Files are organized by userId in separate folders.
 * @param file The image file object from multer.
 * @param userId The ID of the user this avatar belongs to.
 * @returns An object containing the public storage path and the fileName.
 */
export const uploadUserAvatar = async (
	file: Express.Multer.File,
	userId: string
): Promise<{ filePath: string; fileName: string }> => {
	if (!file) {
		throw new Error('No avatar file provided for upload.');
	}

	if (!userId) {
		throw new Error('User ID is required for avatar upload.');
	}

	// Validate image file
	const allowedImageTypes = [
		'image/jpeg',
		'image/jpg',
		'image/png',
		'image/gif',
		'image/webp',
		'image/heic',
		'image/heif',
		'image/avif',
		'image/bmp',
		'image/tiff',
		'image/svg+xml'
	];

	if (!allowedImageTypes.includes(file.mimetype)) {
		throw new Error('File must be an image (JPG, PNG, GIF, WebP, HEIC, AVIF, BMP, TIFF, SVG).');
	}

	assertFileContentType(file);
	const uniqueFilename = generateUniqueFilename(file.originalname);
	const destinationPath = `users/${userId}/avatar/${uniqueFilename}`;

	// Always upload to GCS (both development and production)
	const gcsClient = getStorageClient();
	if (!GCS_BUCKET_NAME) {
		throw new Error('[FileStorage] GCS_BUCKET_NAME is not set.');
	}

	const bucket = gcsClient.bucket(GCS_BUCKET_NAME);
	const blob = bucket.file(destinationPath);

	const blobStream = blob.createWriteStream({
		resumable: false,
		contentType: file.mimetype,
		metadata: {
			metadata: {
				userId: userId,
				uploadedAt: new Date().toISOString()
			}
		}
	});

	await new Promise<void>((resolve, reject) => {
		blobStream.on('error', (err) => {
			console.error('[FileStorage] User Avatar GCS Upload Error:', err);
			reject(new Error('Failed to upload avatar to Google Cloud Storage.'));
		});
		blobStream.on('finish', () => {
			resolve();
		});
		blobStream.end(file.buffer);
	});

	let STORAGE_BASE_URL = 'https://storage.googleapis.com';

	if (process.env.NODE_ENV !== 'production' && process.env.STORAGE_EMULATOR_HOST) {
		console.log(
			`[FileStorage] Uploading user avatar to GCS Emulator at ${process.env.STORAGE_EMULATOR_HOST}`
		);
		STORAGE_BASE_URL = `http://${process.env.STORAGE_EMULATOR_HOST}`;
	}

	const filePath = `${STORAGE_BASE_URL}/${GCS_BUCKET_NAME}/${destinationPath}`;
	return { filePath, fileName: uniqueFilename };
};

/**
 * Uploads an audio file for voice messages.
 * Files are organized by chatId in separate folders.
 * @param file The audio file object from multer.
 * @param chatId The ID of the chat this audio belongs to.
 * @param messageId The ID of the message (used for filename).
 * @returns An object containing the private storage path and the fileName.
 */
export const uploadAudioFile = async (
	file: Express.Multer.File,
	chatId: string,
	messageId: string
): Promise<{ filePath: string; fileName: string }> => {
	if (!file) {
		throw new Error('No audio file provided for upload.');
	}

	if (!chatId || !messageId) {
		throw new Error('ChatId and messageId are required for audio upload.');
	}

	// Validate audio file
	if (!file.mimetype.startsWith('audio/')) {
		throw new Error('File must be an audio file.');
	}

	assertFileContentType(file);

	// Generate filename from the normalized MIME type. MediaRecorder appends
	// codec parameters, and Safari records audio/mp4 rather than WebM.
	const normalizedMimeType = (file.mimetype || '').split(';')[0].trim().toLowerCase();
	const extensionByMimeType: Record<string, string> = {
		'audio/webm': '.webm',
		'audio/ogg': '.ogg',
		'audio/mp4': '.m4a',
		'audio/x-m4a': '.m4a',
		'audio/mpeg': '.mp3',
		'audio/mp3': '.mp3',
		'audio/wav': '.wav',
		'audio/x-wav': '.wav'
	};
	const fileExtension = extensionByMimeType[normalizedMimeType] ?? '.webm';
	const fileName = `${messageId}${fileExtension}`;
	const chatFolderPath = `${chatId}/${fileName}`;

	// Always upload to GCS audio bucket (both development and production)
	const gcsClient = getAudioStorageClient();
	if (!GCS_AUDIO_BUCKET_NAME) {
		throw new Error('[FileStorage] GCS_AUDIO_BUCKET_NAME is not set.');
	}

	const bucket = gcsClient.bucket(GCS_AUDIO_BUCKET_NAME);
	const blob = bucket.file(chatFolderPath);

	const blobStream = blob.createWriteStream({
		resumable: false,
		contentType: file.mimetype,
		metadata: {
			metadata: {
				chatId: chatId,
				messageId: messageId,
				uploadedAt: new Date().toISOString()
			}
		}
	});

	await new Promise<void>((resolve, reject) => {
		blobStream.on('error', (err) => {
			console.error('[FileStorage] Audio GCS Upload Error:', err);
			reject(new Error('Failed to upload audio file to Google Cloud Storage.'));
		});
		blobStream.on('finish', () => {
			resolve();
		});
		blobStream.end(file.buffer);
	});

	// Return the private GCS path (not a public URL)
	const filePath = chatFolderPath;
	return { filePath, fileName };
};

/**
 * Local audio does not need a real signed URL. The storage emulator rejects
 * anonymous reads, so return a same-origin dev route that the backend proxies
 * with emulator admin credentials. This path is never used in production.
 */
export function getLocalAudioUrl(filePath: string): string | null {
	if (process.env.NODE_ENV === 'production' || !process.env.STORAGE_EMULATOR_HOST) return null;

	const parts = filePath.trim().replace(/^\/+/, '').split('/');
	if (parts.length !== 2) return null;
	const [chatId, fileName] = parts;
	if (!/^[\w-]{1,128}$/.test(chatId)) return null;
	if (!/^[\w.-]{1,180}$/.test(fileName) || fileName.includes('..')) return null;
	if (!/\.(webm|ogg|m4a|mp4|mp3|wav)$/i.test(fileName)) return null;

	return `/api/dev/voice/${encodeURIComponent(chatId)}/${encodeURIComponent(fileName)}`;
}

/**
 * Streaming URL for the local voice proxy. The emulator treats `Bearer owner`
 * as an admin request, which bypasses the deny-all production storage rules.
 */
export function getLocalAudioObjectUrl(filePath: string): string | null {
	const host = process.env.STORAGE_EMULATOR_HOST;
	if (process.env.NODE_ENV === 'production' || !host || !GCS_AUDIO_BUCKET_NAME) return null;

	return `http://${host}/v0/b/${encodeURIComponent(GCS_AUDIO_BUCKET_NAME)}/o/${encodeURIComponent(
		filePath
	)}?alt=media`;
}

/**
 * Generates a signed URL for accessing a private audio file.
 * @param filePath The private GCS path of the audio file.
 * @param expirationMinutes The number of minutes until the URL expires (default: 15).
 * @returns The signed URL for accessing the file.
 */
export const getSignedAudioUrl = async (
	filePath: string,
	expirationMinutes: number = 15
): Promise<string> => {
	const localUrl = getLocalAudioUrl(filePath);
	if (localUrl) return localUrl;

	// Always use GCS signed URLs in production.
	const gcsClient = getAudioStorageClient();
	if (!GCS_AUDIO_BUCKET_NAME) {
		throw new Error('[FileStorage] GCS_AUDIO_BUCKET_NAME is not set for signed URL generation.');
	}

	const bucket = gcsClient.bucket(GCS_AUDIO_BUCKET_NAME);
	const file = bucket.file(filePath);

	const [url] = await file.getSignedUrl({
		action: 'read',
		expires: Date.now() + expirationMinutes * 60 * 1000
	});

	return url;
};

/**
 * Extracts the object path for the main attachments bucket from a public or
 * signed storage URL, or accepts an already-relative object path.
 */
export function extractMainBucketObjectPath(filePath: string): string | null {
	if (!GCS_BUCKET_NAME || typeof filePath !== 'string') return null;
	const trimmed = filePath.trim();
	if (!trimmed) return null;

	if (trimmed.startsWith('https://') || trimmed.startsWith('http://')) {
		try {
			const url = new URL(trimmed);
			if (url.hostname !== 'storage.googleapis.com') return null;
			const parts = url.pathname.split('/').filter(Boolean);
			if (parts[0] !== GCS_BUCKET_NAME || parts.length < 2) return null;
			return decodeURIComponent(parts.slice(1).join('/'));
		} catch {
			return null;
		}
	}

	if (trimmed.startsWith('gs://')) {
		const withoutScheme = trimmed.slice(5);
		const slash = withoutScheme.indexOf('/');
		if (slash === -1 || withoutScheme.slice(0, slash) !== GCS_BUCKET_NAME) return null;
		return decodeURIComponent(withoutScheme.slice(slash + 1));
	}

	// Relative paths are useful when a route wants to store the object key
	// instead of a full public URL. Require a known folder shape so ordinary
	// prose that happens to start with "users/" or "attachments/" is not
	// mistaken for a file.
	if (/^(attachments|chat-attachments)\/[^/]+\/[^/]+\//.test(trimmed)) return trimmed;
	if (/^users\/[^/]+\/avatar\//.test(trimmed)) return trimmed;
	if (/^[0-9]+-[a-f0-9]+\.[a-z0-9]{1,10}$/i.test(trimmed)) return trimmed;
	return null;
}

/**
 * Converts any accepted storage reference into the stable public URL form used
 * by uploads. This keeps signed query strings out of persisted records.
 */
export function toCanonicalStorageUrl(filePath: string): string | null {
	const objectPath = extractMainBucketObjectPath(filePath);
	if (!objectPath || !GCS_BUCKET_NAME) return null;
	return `https://storage.googleapis.com/${GCS_BUCKET_NAME}/${objectPath
		.split('/')
		.map(encodeURIComponent)
		.join('/')}`;
}

const attachmentUrlCache = new Map<string, { promise: Promise<string>; expiresAt: number }>();
const ATTACHMENT_URL_TTL_MINUTES = 60;
const ATTACHMENT_CACHE_MS = 10 * 60 * 1000;

async function signAttachmentObject(
	objectPath: string,
	expirationMinutes: number
): Promise<string> {
	const bucket = getStorageClient().bucket(GCS_BUCKET_NAME!);
	const file = bucket.file(objectPath);
	let timer: ReturnType<typeof setTimeout> | undefined;
	const timeout = new Promise<never>((_, reject) => {
		timer = setTimeout(() => reject(new Error('Timed out signing attachment URL.')), 5000);
	});
	try {
		const [url] = await Promise.race([
			file.getSignedUrl({
				action: 'read',
				expires: Date.now() + expirationMinutes * 60 * 1000
			}),
			timeout
		]);
		return url;
	} finally {
		if (timer) clearTimeout(timer);
	}
}

/**
 * Generates a short-lived signed URL for an object in the main attachments
 * bucket. Returns null when the value is not one of our objects.
 */
export const getSignedAttachmentUrl = async (
	filePath: string,
	expirationMinutes: number = ATTACHMENT_URL_TTL_MINUTES
): Promise<string | null> => {
	const objectPath = extractMainBucketObjectPath(filePath);
	if (!objectPath || !GCS_BUCKET_NAME) return null;

	const now = Date.now();
	for (const [key, entry] of attachmentUrlCache) {
		if (entry.expiresAt <= now) attachmentUrlCache.delete(key);
	}

	const cached = attachmentUrlCache.get(objectPath);
	if (cached && cached.expiresAt > now) return cached.promise;

	const promise = signAttachmentObject(objectPath, expirationMinutes);
	attachmentUrlCache.set(objectPath, {
		promise,
		expiresAt: now + ATTACHMENT_CACHE_MS
	});
	try {
		return await promise;
	} catch (error) {
		attachmentUrlCache.delete(objectPath);
		throw error;
	}
};

/**
 * Uploads a file attachment for chat messages.
 * Files are organized by chatId in separate folders.
 * @param file The file object from multer (Express.Multer.File).
 * @param chatId The ID of the chat this file belongs to.
 * @param messageId The ID of the message (used for filename).
 * @returns An object containing the public URL (`filePath`) and the `fileName`.
 */
export const uploadChatAttachment = async (
	file: Express.Multer.File,
	chatId: string,
	messageId?: string
): Promise<{ filePath: string; fileName: string; uniqueFilename: string; messageId: string }> => {
	if (!file) {
		throw new Error('No file provided for upload.');
	}

	if (!chatId) {
		throw new Error('ChatId is required for chat attachment upload.');
	}

	assertFileContentType(file);

	// Generate messageId if not provided
	if (!messageId) {
		messageId = crypto.randomUUID();
	}

	const uniqueFilename = generateUniqueFilename(file.originalname);
	const destinationPath = `chat-attachments/${chatId}/${messageId}/${uniqueFilename}`;

	// Always upload to GCS (both development and production)
	const gcsClient = getStorageClient();
	if (!GCS_BUCKET_NAME) {
		throw new Error('[FileStorage] GCS_BUCKET_NAME is not set.');
	}

	const bucket = gcsClient.bucket(GCS_BUCKET_NAME);
	const blob = bucket.file(destinationPath);

	const blobStream = blob.createWriteStream({
		resumable: false,
		contentType: file.mimetype,
		metadata: {
			metadata: {
				chatId: chatId,
				messageId: messageId,
				uploadedAt: new Date().toISOString()
			}
		}
	});

	await new Promise<void>((resolve, reject) => {
		blobStream.on('error', (err) => {
			console.error('[FileStorage] Chat Attachment GCS Upload Error:', err);
			reject(new Error('Failed to upload chat attachment to Google Cloud Storage.'));
		});
		blobStream.on('finish', () => {
			resolve();
		});
		blobStream.end(file.buffer);
	});

	let STORAGE_BASE_URL = 'https://storage.googleapis.com';

	if (process.env.NODE_ENV !== 'production' && process.env.STORAGE_EMULATOR_HOST) {
		console.log(
			`[FileStorage] Uploading chat attachment to GCS Emulator at ${process.env.STORAGE_EMULATOR_HOST}`
		);
		STORAGE_BASE_URL = `http://${process.env.STORAGE_EMULATOR_HOST}`;
	}

	const filePath = `${STORAGE_BASE_URL}/${GCS_BUCKET_NAME}/${destinationPath}`;
	return { filePath, fileName: file.originalname, uniqueFilename, messageId };
};
