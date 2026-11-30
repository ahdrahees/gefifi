// backend/src/routes/dictation.ts
//
// Authenticated dictation proxy. The browser uploads a short audio clip;
// this route transcribes it and optionally cleans the transcript, without
// persisting either the audio or the text.

import { Router, Response, NextFunction, Request } from 'express';
import multer from 'multer';
import { authenticateToken, AuthenticatedRequest } from '../auth';
import { getAudioDurationMs } from '../services/audio-duration';
import { dictationRateLimit } from './shared/dictation-rate-limit';
import {
	createDictationServiceFromEnv,
	DictationConfigError,
	DictationUpstreamError,
	normalizeLanguage
} from '../services/dictation';

const router = Router();

const MAX_AUDIO_BYTES = 5 * 1024 * 1024;
const MAX_OPUS_AUDIO_BYTES = 1.5 * 1024 * 1024;
const MAX_COMPRESSED_AUDIO_BYTES = 2.5 * 1024 * 1024;
const MAX_PCM_AUDIO_BYTES = 5 * 1024 * 1024;
const MAX_DURATION_MS = 150_000;

const PCM_AUDIO_TYPES = new Set([
	'audio/wav',
	'audio/x-wav',
	'audio/wave',
	'audio/flac',
	'audio/x-flac'
]);

const OPUS_AUDIO_TYPES = new Set(['audio/webm', 'video/webm', 'audio/ogg']);

const AUDIO_TYPES: Record<string, string> = {
	'audio/webm': 'webm',
	'video/webm': 'webm',
	'audio/ogg': 'ogg',
	'audio/mp4': 'm4a',
	'audio/x-m4a': 'm4a',
	'audio/m4a': 'm4a',
	'audio/mpeg': 'mp3',
	'audio/mp3': 'mp3',
	'audio/wav': 'wav',
	'audio/x-wav': 'wav',
	'audio/wave': 'wav',
	'audio/flac': 'flac',
	'audio/x-flac': 'flac'
};

const dictationUpload = multer({
	storage: multer.memoryStorage(),
	limits: {
		fileSize: MAX_AUDIO_BYTES,
		files: 1,
		// durationMs, language, vocabulary, cleanup
		fields: 4,
		// one file + four fields
		parts: 5,
		fieldSize: 8 * 1024
	},
	fileFilter: (_req, file, callback) => {
		const mime = file.mimetype.split(';')[0].trim().toLowerCase();
		if (AUDIO_TYPES[mime]) {
			callback(null, true);
			return;
		}
		const error = new Error('Unsupported audio type.');
		(error as Error & { code?: string }).code = 'UNSUPPORTED_AUDIO';
		callback(error);
	}
}).single('audio');

function uploadAudio(req: Request, res: Response, next: NextFunction): void {
	dictationUpload(req, res, (error: unknown) => {
		if (!error) {
			next();
			return;
		}

		if (
			error instanceof multer.MulterError &&
			['LIMIT_FILE_SIZE', 'LIMIT_FIELD_VALUE', 'LIMIT_PART_COUNT', 'LIMIT_FIELD_COUNT'].includes(
				error.code
			)
		) {
			res.status(413).json({ message: 'Audio request is too large.' });
			return;
		}

		if ((error as { code?: string }).code === 'UNSUPPORTED_AUDIO') {
			res.status(415).json({ message: 'Unsupported audio format.' });
			return;
		}

		res.status(400).json({ message: 'Could not read the audio upload.' });
	});
}

function asString(value: unknown): string | undefined {
	if (typeof value === 'string') return value;
	if (Array.isArray(value) && typeof value[0] === 'string') return value[0];
	return undefined;
}

router.post(
	'/dictation/transcribe',
	authenticateToken,
	dictationRateLimit,
	uploadAudio,
	async (req: AuthenticatedRequest, res: Response) => {
		res.setHeader('Cache-Control', 'no-store');

		if (!req.file || req.file.size === 0) {
			res.status(400).json({ message: 'No audio received.' });
			return;
		}

		const mime = req.file.mimetype.split(';')[0].trim().toLowerCase();
		const extension = AUDIO_TYPES[mime] ?? 'webm';
		const maxBytes = PCM_AUDIO_TYPES.has(mime)
			? MAX_PCM_AUDIO_BYTES
			: OPUS_AUDIO_TYPES.has(mime)
				? MAX_OPUS_AUDIO_BYTES
				: MAX_COMPRESSED_AUDIO_BYTES;
		if (req.file.size > maxBytes) {
			res.status(413).json({ message: 'Audio is too large for dictation.' });
			return;
		}

		let durationMs: number | null = null;
		try {
			durationMs = await getAudioDurationMs(req.file.buffer, mime);
		} catch {
			durationMs = null;
		}
		if (durationMs === null || !Number.isFinite(durationMs) || durationMs <= 0) {
			res.status(400).json({ message: 'Could not read the audio duration. Please try again.' });
			return;
		}
		if (durationMs > MAX_DURATION_MS) {
			res.status(413).json({ message: 'Audio is too long. Keep dictation under 2 minutes.' });
			return;
		}

		const rawLanguage = asString(req.body?.language);
		let language: string | undefined;
		if (rawLanguage && rawLanguage.trim().toLowerCase() !== 'auto') {
			language = normalizeLanguage(rawLanguage);
			if (!language) {
				res.status(400).json({ message: 'Unsupported dictation language.' });
				return;
			}
		}

		const vocabulary = asString(req.body?.vocabulary);
		const cleanup = asString(req.body?.cleanup) !== 'false';

		try {
			const service = createDictationServiceFromEnv();
			const result = await service.transcribeAndClean(
				{
					buffer: req.file.buffer,
					mimeType: req.file.mimetype,
					filename: `dictation.${extension}`
				},
				{ language, vocabulary, cleanup }
			);

			res.status(200).json(result);
		} catch (error) {
			if (error instanceof DictationConfigError) {
				res.status(503).json({ message: 'Dictation is not configured.' });
				return;
			}

			if (error instanceof DictationUpstreamError) {
				if (error.retryAfterSeconds !== undefined && error.status === 429) {
					res.setHeader('Retry-After', String(error.retryAfterSeconds));
				}
				// Never forward the provider body: it may contain transcript text.
				console.warn(`[dictation] provider error: HTTP ${error.status}`);
				const status = error.status === 429 || error.status === 504 ? error.status : 502;
				res.status(status).json({
					message:
						status === 429
							? 'Dictation is busy. Try again in a moment.'
							: status === 504
								? 'Dictation timed out. Try a shorter recording.'
								: 'Could not transcribe the audio.'
				});
				return;
			}

			console.error(
				'[dictation] unexpected error:',
				error instanceof Error ? error.name : 'unknown'
			);
			res.status(502).json({ message: 'Could not transcribe the audio.' });
		}
	}
);

export default router;
