/**
 * Seed the local Firestore emulator with deterministic demo data.
 *
 * Run from `backend/`:
 *   FIRESTORE_EMULATOR_HOST=127.0.0.1:8080 bun scripts/seed-local.ts
 *
 * The script also mints local-only JWTs for the seeded users and writes them to
 * `.tmp/local-tokens.json` (gitignored). It never touches production.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import dotenv from 'dotenv';
import { Firestore } from '@google-cloud/firestore';
import jwt from 'jsonwebtoken';

import {
	extraApprovals,
	extraChats,
	extraContracts,
	extraMaterialRequests,
	extraMessages,
	extraQuotes,
	extraUsers,
	extraWorkRequests
} from './seed-local-extra';

dotenv.config({ path: path.resolve(import.meta.dir, '../.env') });

const projectId = process.env.FIREBASE_PROJECT_ID || 'gefifi-demo-app';
process.env.FIRESTORE_EMULATOR_HOST ||= '127.0.0.1:8080';

const emulatorHost = process.env.FIRESTORE_EMULATOR_HOST;
if (!emulatorHost || !/^(127\.0\.0\.1|localhost)(:\d+)?$/.test(emulatorHost.trim())) {
	throw new Error(
		'Refusing to seed a non-local Firestore. Set FIRESTORE_EMULATOR_HOST to the local emulator (127.0.0.1:8080).'
	);
}
const [emulatorHostname, emulatorPort] = emulatorHost.trim().split(':');
console.log(`Seeding local Firestore emulator at ${emulatorHost.trim()} (project ${projectId}).`);

const db = new Firestore({
	projectId,
	host: emulatorHostname,
	port: Number(emulatorPort ?? 8080),
	ssl: false
});

const now = Date.now();
const iso = (days = 0, hours = 0) =>
	new Date(now + days * 24 * 60 * 60 * 1000 + hours * 60 * 60 * 1000).toISOString();
const dateOnly = (days = 0) => iso(days).slice(0, 10);

const users = [
	{
		id: 'local-customer',
		email: 'ravi.menon@example.test',
		phoneNumber: '+919900000001',
		userType: 'customer',
		profile: {
			fullName: 'Ravi Menon',
			phoneNumber: '+919900000001',
			location: 'Whitefield, Bengaluru'
		},
		createdAt: iso(-90),
		updatedAt: iso(-1),
		isActive: true
	},
	{
		id: 'local-new-customer',
		email: 'new.customer@example.test',
		phoneNumber: '+919900000099',
		userType: 'customer',
		profile: {
			fullName: 'Anita Shah',
			phoneNumber: '+919900000099',
			location: 'Bengaluru'
		},
		createdAt: iso(-1),
		updatedAt: iso(-1),
		isActive: true
	},
	{
		id: 'local-expert',
		email: 'ganesh.kumar@example.test',
		phoneNumber: '+919900000002',
		userType: 'expert',
		profile: {
			fullName: 'Ganesh Kumar',
			phoneNumber: '+919900000002',
			location: 'HSR Layout, Bengaluru',
			expertise: 'Waterproofing',
			experience: '8 years'
		},
		createdAt: iso(-120),
		updatedAt: iso(-2),
		isActive: true
	},
	{
		id: 'local-expert-2',
		email: 'meera.rao@example.test',
		phoneNumber: '+919900000003',
		userType: 'expert',
		profile: {
			fullName: 'Meera Rao',
			phoneNumber: '+919900000003',
			location: 'Indiranagar, Bengaluru',
			expertise: 'Plumbing',
			experience: '6 years'
		},
		createdAt: iso(-80),
		updatedAt: iso(-3),
		isActive: true
	},
	{
		id: 'local-supplier',
		email: 'ark.flooring@example.test',
		phoneNumber: '+919900000004',
		userType: 'supplier',
		profile: {
			fullName: 'Naseem',
			phoneNumber: '+919900000004',
			companyName: 'ARK Flooring',
			category: 'Tiles, Marbles, Granites, Flooring Materials',
			experience: '15 years',
			location: 'Bangalore'
		},
		createdAt: iso(-200),
		updatedAt: iso(-1),
		isActive: true
	},
	{
		id: 'local-supplier-2',
		email: 'naseem.traders@example.test',
		phoneNumber: '+919900000005',
		userType: 'supplier',
		profile: {
			fullName: 'Naseem Traders',
			phoneNumber: '+919900000005',
			companyName: 'Naseem Traders',
			category: 'Cement, Steel, Electricals',
			experience: '12 years',
			location: 'Bangalore'
		},
		createdAt: iso(-180),
		updatedAt: iso(-4),
		isActive: true
	}
];

const workRequests = [
	{
		id: 'wr-waterproofing',
		customerId: 'local-customer',
		title: 'Bathroom waterproofing — 2BHK',
		description:
			'Two bathrooms need surface preparation and a waterproofing membrane before tiling. Please include a two-year workmanship warranty.',
		images: [],
		location: 'Whitefield, Bengaluru',
		expectedCost: 45000,
		timeline: '2 weeks',
		category: 'Waterproofing',
		status: 'awaiting_quotes',
		createdAt: iso(-8),
		updatedAt: iso(-1),
		quotes: ['q-wp-1', 'q-wp-2', 'q-wp-3'],
		interestedExperts: ['local-expert', 'local-expert-2'],
		invitedExperts: ['local-expert']
	},
	{
		id: 'wr-plumbing',
		customerId: 'local-customer',
		title: 'Sink leak repair',
		description:
			'Leak under the kitchen sink. Please inspect the source and replace any damaged fittings.',
		images: [],
		location: 'HSR Layout, Bengaluru',
		expectedCost: 5000,
		timeline: 'This week',
		category: 'Plumbing',
		status: 'in_discussion',
		createdAt: iso(-3),
		updatedAt: iso(-1),
		quotes: [],
		interestedExperts: ['local-expert-2'],
		invitedExperts: []
	},
	{
		id: 'wr-renovation',
		customerId: 'local-customer',
		title: 'Kitchen renovation',
		description: 'Full kitchen renovation including cabinets, countertop, and plumbing.',
		images: [],
		location: 'Whitefield, Bengaluru',
		expectedCost: 250000,
		timeline: '6 weeks',
		category: 'Renovation',
		status: 'contracted',
		createdAt: iso(-40),
		updatedAt: iso(-5),
		quotes: [],
		interestedExperts: ['local-expert'],
		invitedExperts: ['local-expert']
	},
	{
		id: 'wr-balcony',
		customerId: 'local-customer',
		title: 'Balcony waterproofing',
		description: 'Balcony slab is seeping into the room below. Needs inspection and repair.',
		images: [],
		location: 'Whitefield, Bengaluru',
		expectedCost: 18000,
		timeline: 'Flexible',
		category: 'Waterproofing',
		status: 'open',
		createdAt: iso(-1),
		updatedAt: iso(0, -2),
		quotes: [],
		interestedExperts: [],
		invitedExperts: []
	},
	{
		id: 'wr-awaiting-empty',
		customerId: 'local-customer',
		title: 'Modular kitchen electricals',
		description: 'New points, chimney wiring, and under-cabinet lighting for a modular kitchen.',
		images: [],
		location: 'Whitefield, Bengaluru',
		expectedCost: 12000,
		timeline: '2 weeks',
		category: 'Electrical',
		status: 'awaiting_quotes',
		createdAt: iso(-2),
		updatedAt: iso(-1),
		quotes: [],
		interestedExperts: [],
		invitedExperts: []
	},
	{
		id: 'wr-long-title',
		customerId: 'local-customer',
		title:
			'Full terrace waterproofing, parapet repair, and drainage correction for a 30-year-old independent house',
		description:
			'Long-title edge case. Terrace seepage into the first floor, cracked parapet, and blocked rainwater outlets.',
		images: [],
		location: 'Sarjapur Road, Bengaluru — near the Wipro Corporate Office junction',
		expectedCost: 99999,
		timeline: '3 weeks',
		category: 'Waterproofing',
		status: 'open',
		createdAt: iso(0, -1),
		updatedAt: iso(0, -1),
		quotes: [],
		interestedExperts: [],
		invitedExperts: []
	}
];

const materialRequests = [
	{
		id: 'mr-cement',
		customerId: 'local-customer',
		title: 'OPC 53 cement — 10 bags',
		description: 'Need OPC 53 grade cement delivered to the site this week.',
		deliveryLocation: 'HSR Layout, Bengaluru',
		deliveryDate: dateOnly(4),
		items: [{ itemName: 'OPC 53 cement', quantity: '10 bags', notes: 'Grade 43' }],
		status: 'open',
		createdAt: iso(-4),
		updatedAt: iso(-1),
		quotes: ['q-cement-1'],
		interestedSuppliers: ['local-supplier-2'],
		invitedSuppliers: ['local-supplier-2']
	},
	{
		id: 'mr-tiles',
		customerId: 'local-customer',
		title: 'Cera white tiles — 45 units',
		description: 'Cera white tiles, 600x600, for two bathrooms. Please quote delivery.',
		deliveryLocation: 'Whitefield, Bengaluru',
		deliveryDate: dateOnly(7),
		items: [{ itemName: 'Cera white tile 600x600', quantity: '45 units', notes: 'Matt finish' }],
		status: 'quoting',
		createdAt: iso(-7),
		updatedAt: iso(-2),
		quotes: ['q-tiles-1', 'q-tiles-2'],
		interestedSuppliers: ['local-supplier'],
		invitedSuppliers: ['local-supplier']
	},
	{
		id: 'mr-paint',
		customerId: 'local-customer',
		title: 'Interior paint and primer',
		description: 'Interior emulsion and primer for a 2BHK. Two coats.',
		deliveryLocation: 'Whitefield, Bengaluru',
		items: [
			{ itemName: 'Interior emulsion', quantity: '20 litres', notes: 'Off-white' },
			{ itemName: 'Primer', quantity: '10 litres' }
		],
		status: 'open',
		createdAt: iso(-2),
		updatedAt: iso(-1),
		quotes: [],
		interestedSuppliers: [],
		invitedSuppliers: []
	},
	{
		id: 'mr-ordered',
		customerId: 'local-customer',
		title: 'Electrical switches and cable',
		description: 'Switches, sockets, and 1.5 sq mm cable for the kitchen.',
		deliveryLocation: 'Whitefield, Bengaluru',
		deliveryDate: dateOnly(2),
		items: [
			{ itemName: 'Modular switches', quantity: '24 units' },
			{ itemName: '1.5 sq mm cable', quantity: '2 rolls' }
		],
		status: 'ordered',
		createdAt: iso(-10),
		updatedAt: iso(-4),
		quotes: [],
		interestedSuppliers: [],
		invitedSuppliers: []
	}
];

const quotes = [
	{
		id: 'q-wp-1',
		requestId: 'wr-waterproofing',
		requestType: 'work',
		expertSupplierId: 'local-expert',
		customerId: 'local-customer',
		status: 'submitted',
		title: '2BHK waterproofing — 2 coats',
		description: 'Surface preparation, crack filling, and two coats of membrane.',
		amount: 43000,
		currency: 'INR',
		validityDays: 14,
		validityDate: dateOnly(12),
		additionalTerms: 'Includes a two-year workmanship warranty.',
		files: [],
		submittedAt: iso(-5),
		updatedAt: iso(-5),
		version: 1
	},
	{
		id: 'q-wp-2',
		requestId: 'wr-waterproofing',
		requestType: 'work',
		expertSupplierId: 'local-expert-2',
		customerId: 'local-customer',
		status: 'submitted',
		title: 'Bathroom waterproofing — membrane',
		description: 'Two bathrooms, membrane system, and site cleanup.',
		amount: 46500,
		currency: 'INR',
		validityDays: 10,
		validityDate: dateOnly(8),
		additionalTerms: 'Payment: 50% advance, 50% on completion.',
		files: [],
		submittedAt: iso(-4),
		updatedAt: iso(-4),
		version: 1
	},
	{
		id: 'q-wp-3',
		requestId: 'wr-waterproofing',
		requestType: 'work',
		expertSupplierId: 'local-expert',
		customerId: 'local-customer',
		status: 'under_review',
		title: 'Waterproofing — extended warranty',
		description: 'Two bathrooms with a five-year membrane warranty.',
		amount: 48500,
		currency: 'INR',
		validityDays: 21,
		validityDate: dateOnly(18),
		additionalTerms: 'Includes a five-year membrane warranty.',
		files: [],
		submittedAt: iso(-2),
		updatedAt: iso(-2),
		version: 1
	},
	{
		id: 'q-tiles-1',
		requestId: 'mr-tiles',
		requestType: 'material',
		expertSupplierId: 'local-supplier',
		customerId: 'local-customer',
		status: 'submitted',
		title: 'Cera white tiles — delivered',
		description: '45 units of Cera 600x600 matt tiles, delivered to Whitefield.',
		amount: 38000,
		currency: 'INR',
		validityDays: 7,
		validityDate: dateOnly(5),
		additionalTerms: 'Delivery in 3 working days. Breakage replacement included.',
		files: [],
		submittedAt: iso(-3),
		updatedAt: iso(-3),
		version: 1
	},
	{
		id: 'q-tiles-2',
		requestId: 'mr-tiles',
		requestType: 'material',
		expertSupplierId: 'local-supplier-2',
		customerId: 'local-customer',
		status: 'submitted',
		title: 'Cera tiles — alternate supplier',
		description: 'Same tile specification, delivery included.',
		amount: 40200,
		currency: 'INR',
		validityDays: 10,
		validityDate: dateOnly(8),
		additionalTerms: 'Delivery in 5 working days.',
		files: [],
		submittedAt: iso(-2),
		updatedAt: iso(-2),
		version: 1
	},
	{
		id: 'q-cement-1',
		requestId: 'mr-cement',
		requestType: 'material',
		expertSupplierId: 'local-supplier-2',
		customerId: 'local-customer',
		status: 'submitted',
		title: '10 bags OPC 53 cement',
		description: 'Delivered to HSR Layout within 3 days.',
		amount: 4500,
		currency: 'INR',
		validityDays: 5,
		validityDate: dateOnly(3),
		additionalTerms: 'Transport included.',
		files: [],
		submittedAt: iso(-1),
		updatedAt: iso(-1),
		version: 1
	}
];

const contracts = [
	{
		id: 'ct-cement-awaiting',
		customerId: 'local-customer',
		expertSupplierId: 'local-supplier-2',
		requestType: 'material',
		contractType: 'material_contract',
		materialRequestId: 'mr-cement',
		workDetails: 'Supply 10 bags of OPC 53 cement to HSR Layout within 3 days.',
		agreementSummary: 'Supply and delivery of 10 bags of OPC 53 cement.',
		contractDate: dateOnly(-1),
		totalAmount: 4500,
		paymentTerms: '100% on delivery',
		startDate: dateOnly(1),
		expectedCompletionDate: dateOnly(4),
		termsAndConditions: 'Delivery to the site gate. Breakage to be replaced.',
		customerSigned: false,
		expertSupplierSigned: true,
		expertSupplierSignatureTimestamp: iso(-1),
		status: 'awaiting_signatures',
		createdAt: iso(-2),
		updatedAt: iso(-1)
	},
	{
		id: 'ct-work-awaiting',
		customerId: 'local-customer',
		expertSupplierId: 'local-expert-2',
		requestType: 'work',
		contractType: 'expert_contract',
		workRequestId: 'wr-plumbing',
		workDetails: 'Repair the kitchen sink leak and replace damaged fittings.',
		agreementSummary: 'Plumbing repair at HSR Layout.',
		contractDate: dateOnly(-1),
		totalAmount: 5000,
		paymentTerms: '50% advance, 50% on completion',
		startDate: dateOnly(1),
		expectedCompletionDate: dateOnly(2),
		termsAndConditions: 'Work to be completed within two working days.',
		customerSigned: true,
		customerSignatureTimestamp: iso(-1),
		expertSupplierSigned: false,
		status: 'awaiting_signatures',
		createdAt: iso(-2),
		updatedAt: iso(-1)
	},
	{
		id: 'ct-renovation-signed',
		customerId: 'local-customer',
		expertSupplierId: 'local-expert',
		requestType: 'work',
		contractType: 'expert_contract',
		workRequestId: 'wr-renovation',
		workDetails: 'Full kitchen renovation including cabinets, countertop, and plumbing.',
		agreementSummary: 'Kitchen renovation at Whitefield.',
		contractDate: dateOnly(-35),
		totalAmount: 250000,
		paymentTerms: '40% advance, 40% on delivery, 20% on completion',
		startDate: dateOnly(-30),
		expectedCompletionDate: dateOnly(10),
		termsAndConditions: 'Changes require a written revision request.',
		customerSigned: true,
		customerSignatureTimestamp: iso(-34),
		expertSupplierSigned: true,
		expertSupplierSignatureTimestamp: iso(-34),
		status: 'signed',
		createdAt: iso(-36),
		updatedAt: iso(-5)
	},
	{
		id: 'ct-draft',
		customerId: 'local-customer',
		expertSupplierId: 'local-supplier',
		requestType: 'material',
		contractType: 'material_contract',
		materialRequestId: 'mr-paint',
		workDetails: 'Supply interior paint and primer for a 2BHK.',
		agreementSummary: 'Paint and primer supply.',
		contractDate: dateOnly(0),
		totalAmount: 32000,
		paymentTerms: '100% on delivery',
		customerSigned: false,
		expertSupplierSigned: false,
		status: 'draft',
		createdAt: iso(-1),
		updatedAt: iso(-1)
	},
	{
		id: 'ct-revision',
		customerId: 'local-customer',
		expertSupplierId: 'local-supplier',
		requestType: 'material',
		contractType: 'material_contract',
		materialRequestId: 'mr-tiles',
		workDetails: 'Supply 45 units of Cera white tiles with delivery.',
		agreementSummary: 'Tile supply for two bathrooms.',
		contractDate: dateOnly(-2),
		totalAmount: 38000,
		paymentTerms: '100% on delivery',
		customerSigned: true,
		customerSignatureTimestamp: iso(-2),
		expertSupplierSigned: true,
		expertSupplierSignatureTimestamp: iso(-2),
		status: 'revision_requested',
		createdAt: iso(-3),
		updatedAt: iso(-1),
		comments: [
			{
				id: 'comment-revision-1',
				authorId: 'local-customer',
				comment: 'Please add a delivery date to the agreement before we proceed.',
				timestamp: iso(-1),
				type: 'revision_request'
			}
		]
	}
];

const chats = [
	{
		id: 'chat-waterproofing',
		participants: ['local-customer', 'local-expert'],
		workRequestId: 'wr-waterproofing',
		createdAt: iso(-5),
		updatedAt: iso(-1),
		lastMessage: {
			id: 'msg-wp-3',
			content: 'I can start on Monday. Sharing the surface-prep checklist now.',
			timestamp: iso(-1),
			senderId: 'local-expert'
		}
	},
	{
		id: 'chat-tiles',
		participants: ['local-customer', 'local-supplier'],
		materialRequestId: 'mr-tiles',
		createdAt: iso(-3),
		updatedAt: iso(-2),
		lastMessage: {
			id: 'msg-tiles-3',
			content: 'The quote includes delivery and breakage replacement.',
			timestamp: iso(-2),
			senderId: 'local-supplier'
		}
	},
	{
		id: 'chat-cement',
		participants: ['local-customer', 'local-supplier-2'],
		materialRequestId: 'mr-cement',
		createdAt: iso(-2),
		updatedAt: iso(-1),
		lastMessage: {
			id: 'msg-cement-3',
			content: 'Can you confirm the site gate timing for delivery?',
			timestamp: iso(-1),
			senderId: 'local-supplier-2'
		}
	},
	{
		id: 'chat-plumbing',
		participants: ['local-customer', 'local-expert-2'],
		workRequestId: 'wr-plumbing',
		createdAt: iso(-1),
		updatedAt: iso(0, -2),
		lastMessage: {
			id: 'msg-plumbing-3',
			content: 'I have the contract ready for your signature.',
			timestamp: iso(0, -2),
			senderId: 'local-customer'
		}
	}
];

const messages: Record<string, Array<Record<string, unknown>>> = {
	'chat-waterproofing': [
		{
			id: 'msg-wp-1',
			senderId: 'local-customer',
			content: 'Hi Ganesh, please review the waterproofing request. Two bathrooms.',
			timestamp: iso(-4),
			messageType: 'text'
		},
		{
			id: 'msg-wp-2',
			senderId: 'local-expert',
			content: 'Thanks. I have sent a quote with surface preparation and a two-year warranty.',
			timestamp: iso(-3),
			messageType: 'text'
		},
		{
			id: 'msg-wp-3',
			senderId: 'local-expert',
			content: 'I can start on Monday. Sharing the surface-prep checklist now.',
			timestamp: iso(-1),
			messageType: 'text'
		}
	],
	'chat-tiles': [
		{
			id: 'msg-tiles-1',
			senderId: 'local-customer',
			content: 'Do you have the Cera 600x600 matt tile in stock?',
			timestamp: iso(-3),
			messageType: 'text'
		},
		{
			id: 'msg-tiles-2',
			senderId: 'local-supplier',
			content: 'Yes. I have sent a quote for 45 units with delivery.',
			timestamp: iso(-3),
			messageType: 'text'
		},
		{
			id: 'msg-tiles-3',
			senderId: 'local-supplier',
			content: 'The quote includes delivery and breakage replacement.',
			timestamp: iso(-2),
			messageType: 'text'
		}
	],
	'chat-cement': [
		{
			id: 'msg-cement-1',
			senderId: 'local-customer',
			content: 'Please quote 10 bags of OPC 53 cement delivered to HSR Layout.',
			timestamp: iso(-2),
			messageType: 'text'
		},
		{
			id: 'msg-cement-2',
			senderId: 'local-supplier-2',
			content: 'Quote sent. Transport is included.',
			timestamp: iso(-2),
			messageType: 'text'
		},
		{
			id: 'msg-cement-3',
			senderId: 'local-supplier-2',
			content: 'Can you confirm the site gate timing for delivery?',
			timestamp: iso(-1),
			messageType: 'text'
		}
	],
	'chat-plumbing': [
		{
			id: 'msg-plumbing-1',
			senderId: 'local-expert-2',
			content: 'I can inspect the leak tomorrow morning.',
			timestamp: iso(-1),
			messageType: 'text'
		},
		{
			id: 'msg-plumbing-2',
			senderId: 'local-customer',
			content: 'That works. The contract is in the request thread.',
			timestamp: iso(0, -3),
			messageType: 'text'
		},
		{
			id: 'msg-plumbing-3',
			senderId: 'local-customer',
			content: 'I have the contract ready for your signature.',
			timestamp: iso(0, -2),
			messageType: 'text'
		}
	]
};

const usersAll = [...users, ...extraUsers];
const workRequestsAll = [...workRequests, ...extraWorkRequests];
const materialRequestsAll = [...materialRequests, ...extraMaterialRequests];
const quotesAll = [...quotes, ...extraQuotes];
const contractsAll = [...contracts, ...extraContracts];
const chatsAll = [...chats, ...extraChats];
const messagesAll = { ...messages, ...extraMessages };

const allCollections = [
	'users',
	'workRequests',
	'materialRequests',
	'contracts',
	'quotes',
	'chats',
	'agentApprovals',
	'otpSessions'
];

await Promise.all(
	allCollections.map(async (name) => {
		const docs = await db.collection(name).listDocuments();
		await Promise.all(docs.map((doc) => db.recursiveDelete(doc)));
	})
);

for (const user of usersAll) await db.collection('users').doc(user.id).set(user);
for (const request of workRequestsAll)
	await db.collection('workRequests').doc(request.id).set(request);
for (const request of materialRequestsAll) {
	await db.collection('materialRequests').doc(request.id).set(request);
}
for (const quote of quotesAll) await db.collection('quotes').doc(quote.id).set(quote);
for (const contract of contractsAll)
	await db.collection('contracts').doc(contract.id).set(contract);
for (const chat of chatsAll) {
	await db.collection('chats').doc(chat.id).set(chat);
	for (const message of messagesAll[chat.id] ?? []) {
		await db
			.collection('chats')
			.doc(chat.id)
			.collection('messages')
			.doc(String(message.id))
			.set(message);
	}
}
for (const approval of extraApprovals) {
	await db.collection('agentApprovals').doc(approval.id).set(approval);
}

const secret = process.env.JWT_SECRET;
if (!secret) throw new Error('JWT_SECRET is missing from backend/.env');

const tokenFor = (user: (typeof usersAll)[number]) => ({
	token: jwt.sign(
		{
			id: user.id,
			email: user.email,
			phoneNumber: user.phoneNumber,
			userType: user.userType
		},
		secret,
		{ expiresIn: '2d' }
	),
	user
});

const userById = (id: string) => {
	const user = usersAll.find((candidate) => candidate.id === id);
	if (!user) throw new Error(`Seed user not found: ${id}`);
	return user;
};

const primaryUsers = {
	customer: userById('local-customer'),
	newCustomer: userById('local-new-customer'),
	expert: userById('local-expert'),
	supplier: userById('local-supplier'),
	customer2: userById('local-customer-vikram'),
	customer3: userById('local-customer-priya'),
	expert2: userById('local-expert-2'),
	expert3: userById('local-expert-suresh'),
	expert4: userById('local-expert-kiran'),
	supplier2: userById('local-supplier-2'),
	supplier3: userById('local-supplier-buildmart'),
	incomplete: userById('local-customer-incomplete'),
	inactiveExpert: userById('local-expert-inactive')
};

const tokens = {
	...Object.fromEntries(Object.entries(primaryUsers).map(([key, user]) => [key, tokenFor(user)])),
	byId: Object.fromEntries(usersAll.map((user) => [user.id, tokenFor(user)]))
};

const repoRoot = path.resolve(import.meta.dir, '../..');
const tokenPath = path.join(repoRoot, '.tmp/local-tokens.json');
mkdirSync(path.dirname(tokenPath), { recursive: true });
writeFileSync(tokenPath, JSON.stringify(tokens, null, 2));

const messageCount = Object.values(messagesAll).reduce((count, list) => count + list.length, 0);
console.log(
	`Seeded ${usersAll.length} users, ${workRequestsAll.length} work requests, ${materialRequestsAll.length} material requests, ${quotesAll.length} quotes, ${contractsAll.length} contracts, ${chatsAll.length} chats, ${messageCount} messages, ${extraApprovals.length} approvals.`
);
console.log(
	`Token keys: ${Object.keys(primaryUsers).join(', ')}; plus byId for ${usersAll.length} users.`
);
console.log(`Local tokens written to ${tokenPath}`);
process.exit(0);
