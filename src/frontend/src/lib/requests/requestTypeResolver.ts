/**
 * Tracks the in-flight request-type resolution so a stale lookup cannot clear
 * a newer lookup's ownership marker.
 */
export class RequestTypeResolverTracker {
	private key = '';
	private sequence = 0;

	canStart(key: string, currentRequestSequence: number): boolean {
		return !(this.key === key && this.sequence === currentRequestSequence);
	}

	start(key: string, sequence: number): void {
		this.key = key;
		this.sequence = sequence;
	}

	clear(sequence: number): void {
		if (this.sequence === sequence) {
			this.key = '';
			this.sequence = 0;
		}
	}
}
