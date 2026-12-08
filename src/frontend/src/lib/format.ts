/**
 * Shared formatting for money, dates, and status labels.
 *
 * Values are formatted once here so the agent, tables, and cards cannot drift
 * between "₹1,45,000" and "145000" or "18/11" and "18 Nov 2026".
 */

const inr = new Intl.NumberFormat('en-IN', {
	style: 'currency',
	currency: 'INR',
	minimumFractionDigits: 0,
	maximumFractionDigits: 2
});

const moneyFormatters = new Map<string, Intl.NumberFormat>([['INR', inr]]);

function moneyFormatter(currency: string): Intl.NumberFormat {
	const code = currency.trim().toUpperCase() || 'INR';
	const cached = moneyFormatters.get(code);
	if (cached) return cached;

	try {
		const formatter = new Intl.NumberFormat('en-IN', {
			style: 'currency',
			currency: code,
			minimumFractionDigits: 0,
			maximumFractionDigits: 2
		});
		moneyFormatters.set(code, formatter);
		return formatter;
	} catch {
		moneyFormatters.set(code, inr);
		return inr;
	}
}

const number = new Intl.NumberFormat('en-IN');

const dateFormatter = new Intl.DateTimeFormat('en-IN', {
	day: 'numeric',
	month: 'short',
	year: 'numeric'
});

const dateTimeFormatter = new Intl.DateTimeFormat('en-IN', {
	day: 'numeric',
	month: 'short',
	year: 'numeric',
	hour: 'numeric',
	minute: '2-digit'
});

const timeFormatter = new Intl.DateTimeFormat('en-IN', {
	hour: 'numeric',
	minute: '2-digit'
});

const relativeFormatter = new Intl.RelativeTimeFormat('en-IN', { numeric: 'auto' });

function toDate(value: string | number | Date | null | undefined): Date | null {
	if (value === null || value === undefined || value === '') return null;
	if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value;
	if (typeof value === 'number') {
		// ADK session/event timestamps are epoch seconds; API dates are epoch
		// milliseconds. Anything before 2001 in milliseconds is far more likely
		// to be a seconds value from the agent.
		const ms = value < 1_000_000_000_000 ? value * 1000 : value;
		const date = new Date(ms);
		return Number.isNaN(date.getTime()) ? null : date;
	}
	// Date-only strings are calendar dates; parse them as local midnight so a
	// timezone offset cannot move them to the previous day.
	const date = /^\d{4}-\d{2}-\d{2}$/.test(value) ? new Date(`${value}T00:00:00`) : new Date(value);
	return Number.isNaN(date.getTime()) ? null : date;
}

function toNumber(value: number | string | null | undefined): number | null {
	if (value === null || value === undefined || value === '') return null;
	const parsed = typeof value === 'number' ? value : Number(value);
	return Number.isFinite(parsed) ? parsed : null;
}

/** ₹1,45,000 or US$5,000. Defaults to INR for budgets and contracts. */
export function formatMoney(value: number | string | null | undefined, currency = 'INR'): string {
	const amount = toNumber(value);
	return amount === null ? '—' : moneyFormatter(currency).format(amount);
}

/** 1,45,000. Use for counts and quantities. */
export function formatNumber(value: number | string | null | undefined): string {
	const amount = toNumber(value);
	return amount === null ? '—' : number.format(amount);
}

/** 18 Nov 2026. */
export function formatDate(value: string | number | Date | null | undefined): string {
	const date = toDate(value);
	return date ? dateFormatter.format(date) : '—';
}

/** 18 Nov 2026, 4:42 pm. */
export function formatDateTime(value: string | number | Date | null | undefined): string {
	const date = toDate(value);
	return date ? dateTimeFormatter.format(date) : '—';
}

/** 4:42 pm. */
export function formatTime(value: string | number | Date | null | undefined): string {
	const date = toDate(value);
	return date ? timeFormatter.format(date) : '—';
}

/** "2 hours ago", "in 3 days", or "just now". */
export function formatRelativeTime(value: string | number | Date | null | undefined): string {
	const date = toDate(value);
	if (!date) return '—';

	const diffSeconds = Math.round((date.getTime() - Date.now()) / 1000);
	const abs = Math.abs(diffSeconds);

	if (abs < 45) return 'just now';
	if (abs < 60 * 60) return relativeFormatter.format(Math.round(diffSeconds / 60), 'minute');
	if (abs < 60 * 60 * 24) return relativeFormatter.format(Math.round(diffSeconds / 3600), 'hour');
	if (abs < 60 * 60 * 24 * 30) {
		return relativeFormatter.format(Math.round(diffSeconds / (60 * 60 * 24)), 'day');
	}
	if (abs < 60 * 60 * 24 * 365) {
		return relativeFormatter.format(Math.round(diffSeconds / (60 * 60 * 24 * 30)), 'month');
	}
	return relativeFormatter.format(Math.round(diffSeconds / (60 * 60 * 24 * 365)), 'year');
}

/** "in progress" / "awaiting signatures". */
export function formatStatus(status: string | null | undefined): string {
	if (!status) return 'Unknown';
	const words = status.replace(/_/g, ' ').toLowerCase();
	return words.charAt(0).toUpperCase() + words.slice(1);
}

/** 2.4 MB. */
export function formatFileSize(bytes: number | null | undefined): string {
	if (!bytes || bytes <= 0) return '—';
	if (bytes < 1024) return `${bytes} B`;
	if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
	return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/** +91 98765 43210 for Indian numbers; the original string otherwise. */
export function formatPhone(value: string | null | undefined): string {
	if (!value) return '—';
	if (/^\+91\d{10}$/.test(value)) {
		return `+91 ${value.slice(3, 8)} ${value.slice(8)}`;
	}
	return value;
}
