import type { Attachment } from '$lib/types';

/** The two contract families the backend accepts. */
export type ContractKind = 'expert_contract' | 'material_contract';

/** Where the contract form lives, which changes its copy and submit label. */
export type ContractFormMode = 'create' | 'edit';

/** The request context shown above the form and linked to the contract. */
export type ContractRequestContext = {
	id: string;
	type: 'work' | 'material';
	title: string;
	href: string;
};

/**
 * What the shared contract form hands back. Pages own the API calls so the
 * form can be reused for both creation and revision edits without knowing
 * whether attachments are uploaded before or after the record is saved.
 */
export type ContractFormValues = {
	workDetails: string;
	agreementSummary: string;
	contractDate: string;
	totalAmount: number;
	paymentTerms: string;
	advanceAmount: number | null;
	startDate: string;
	expectedCompletionDate: string;
	warrantyPeriod: string;
	cancellationPolicy: string;
	termsAndConditions: string;
	newFiles: File[];
	keptAttachments: Attachment[];
	removedAttachmentNames: string[];
};
