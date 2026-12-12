/**
 * Rich, deterministic demo data for the local Firestore emulator.
 *
 * This module is imported by `seed-local.ts`; it never talks to Firestore
 * itself. All names, phone numbers, emails, and addresses are fictional.
 * Photos/avatars are external placeholders and may fail offline.
 */

const now = Date.now();
const iso = (days = 0, hours = 0) =>
	new Date(now + days * 24 * 60 * 60 * 1000 + hours * 60 * 60 * 1000).toISOString();
const dateOnly = (days = 0) => iso(days).slice(0, 10);

const avatar = (seed: string) =>
	`https://api.dicebear.com/9.x/initials/svg?seed=${encodeURIComponent(seed)}&backgroundType=gradientLinear`;
const photo = (seed: string, index: number) =>
	`https://picsum.photos/seed/${encodeURIComponent(`${seed}-${index}`)}/900/600`;
const file = (key: string, name: string, type = 'application/pdf', size = 184320) => ({
	fileName: name,
	filePath: `https://files.example.test/${key}/${encodeURIComponent(name)}`,
	fileType: type,
	size
});

const clean = (value: Record<string, unknown>) =>
	Object.fromEntries(Object.entries(value).filter(([, entry]) => entry !== undefined));

// --- Users ----------------------------------------------------------------

const customer = (
	id: string,
	fullName: string,
	location: string,
	phone: string,
	email: string,
	daysAgo: number
) => ({
	id,
	email,
	phoneNumber: phone,
	userType: 'customer',
	profile: { fullName, phoneNumber: phone, location, avatarUrl: avatar(fullName) },
	createdAt: iso(-daysAgo),
	updatedAt: iso(-Math.max(0, daysAgo - 2)),
	isActive: true
});

const expert = (
	id: string,
	fullName: string,
	expertise: string,
	location: string,
	experience: string,
	phone: string,
	email: string,
	daysAgo: number,
	isActive = true
) => ({
	id,
	email,
	phoneNumber: phone,
	userType: 'expert',
	profile: {
		fullName,
		phoneNumber: phone,
		location,
		expertise,
		experience,
		avatarUrl: avatar(fullName)
	},
	createdAt: iso(-daysAgo),
	updatedAt: iso(-Math.max(0, daysAgo - 4)),
	isActive
});

const supplier = (
	id: string,
	companyName: string,
	contactName: string,
	category: string,
	location: string,
	experience: string,
	phone: string,
	email: string,
	daysAgo: number,
	isActive = true
) => ({
	id,
	email,
	phoneNumber: phone,
	userType: 'supplier',
	profile: {
		fullName: contactName,
		phoneNumber: phone,
		companyName,
		category,
		location,
		experience,
		avatarUrl: avatar(companyName)
	},
	createdAt: iso(-daysAgo),
	updatedAt: iso(-Math.max(0, daysAgo - 3)),
	isActive
});

export const extraUsers = [
	// Customers
	customer(
		'local-customer-vikram',
		'Vikram Shetty',
		'HSR Layout, Bengaluru',
		'+919900000006',
		'vikram.shetty@example.test',
		220
	),
	customer(
		'local-customer-priya',
		'Priya Nair',
		'Jayanagar, Bengaluru',
		'+919900000007',
		'priya.nair@example.test',
		180
	),
	customer(
		'local-customer-arjun',
		'Arjun Rao',
		'Hebbal, Bengaluru',
		'+919900000008',
		'arjun.rao@example.test',
		150
	),
	customer(
		'local-customer-fatima',
		'Fatima Khan',
		'Electronic City, Bengaluru',
		'+919900000009',
		'fatima.khan@example.test',
		130
	),
	customer(
		'local-customer-deepa',
		'Deepa Iyer',
		'Koramangala, Bengaluru',
		'+919900000010',
		'deepa.iyer@example.test',
		110
	),
	customer(
		'local-customer-sanjay',
		'Sanjay Patil',
		'BTM Layout, Bengaluru',
		'+919900000011',
		'sanjay.patil@example.test',
		95
	),
	customer(
		'local-customer-neha',
		'Neha Gupta',
		'Malleshwaram, Bengaluru',
		'+919900000012',
		'neha.gupta@example.test',
		80
	),
	{
		id: 'local-customer-incomplete',
		email: 'incomplete.profile@example.test',
		phoneNumber: '+919900000013',
		userType: 'customer',
		profile: {},
		createdAt: iso(-1),
		updatedAt: iso(-1),
		isActive: true
	},

	// Experts
	expert(
		'local-expert-suresh',
		'Suresh Gowda',
		'Plumbing',
		'HSR Layout, Bengaluru',
		'10 years',
		'+919900000014',
		'suresh.plumbing@example.test',
		260
	),
	expert(
		'local-expert-kiran',
		'Kiran Raj',
		'Waterproofing',
		'Whitefield, Bengaluru',
		'7 years',
		'+919900000015',
		'kiran.projects@example.test',
		240
	),
	expert(
		'local-expert-naveen',
		'Naveen Kumar',
		'Electrical',
		'Jayanagar, Bengaluru',
		'5 years',
		'+919900000016',
		'naveen.services@example.test',
		210
	),
	expert(
		'local-expert-ramesh',
		'Ramesh Babu',
		'Electrical',
		'Hebbal, Bengaluru',
		'12 years',
		'+919900000017',
		'ramesh.electricals@example.test',
		300
	),
	expert(
		'local-expert-prakash',
		'Prakash Shetty',
		'Carpentry',
		'BTM Layout, Bengaluru',
		'9 years',
		'+919900000018',
		'prakash.carpentry@example.test',
		190
	),
	expert(
		'local-expert-lakshmi',
		'Lakshmi Menon',
		'Painting',
		'Koramangala, Bengaluru',
		'11 years',
		'+919900000019',
		'lakshmi.interiors@example.test',
		280
	),
	expert(
		'local-expert-imran',
		'Imran Pasha',
		'HVAC',
		'Shivajinagar, Bengaluru',
		'6 years',
		'+919900000020',
		'imran.hvac@example.test',
		160
	),
	expert(
		'local-expert-vijay',
		'Vijay Kulkarni',
		'Tiling',
		'Rajajinagar, Bengaluru',
		'8 years',
		'+919900000021',
		'vijay.tiles@example.test',
		230
	),
	expert(
		'local-expert-anil',
		'Anil Reddy',
		'Roofing',
		'Yelahanka, Bengaluru',
		'15 years',
		'+919900000022',
		'anil.roofing@example.test',
		320
	),
	expert(
		'local-expert-sunita',
		'Sunita Devi',
		'Civil',
		'Sarjapur Road, Bengaluru',
		'7 years',
		'+919900000023',
		'sunita.civil@example.test',
		170
	),
	expert(
		'local-expert-pest',
		'Suresh Pest Solutions',
		'Pest Control',
		'Whitefield, Bengaluru',
		'6 years',
		'+919900000034',
		'suresh.pest@example.test',
		140
	),
	expert(
		'local-expert-inactive',
		'Inactive Expert',
		'Plumbing',
		'Whitefield, Bengaluru',
		'4 years',
		'+919900000024',
		'inactive.expert@example.test',
		200,
		false
	),

	// Suppliers
	supplier(
		'local-supplier-buildmart',
		'BuildMart',
		'Rakesh Menon',
		'Cement & Steel',
		'Peenya, Bengaluru',
		'10 years',
		'+919900000025',
		'buildmart@example.test',
		300
	),
	supplier(
		'local-supplier-tilehouse',
		'TileHouse',
		'Sneha Kulkarni',
		'Tiles & Sanitaryware',
		'Rajajinagar, Bengaluru',
		'8 years',
		'+919900000026',
		'tilehouse@example.test',
		250
	),
	supplier(
		'local-supplier-paintpro',
		'PaintPro',
		'Manoj Pillai',
		'Paints & Finishes',
		'Jayanagar, Bengaluru',
		'9 years',
		'+919900000027',
		'paintpro@example.test',
		220
	),
	supplier(
		'local-supplier-electric',
		'Electricals Hub',
		'Harish Rao',
		'Electrical Supplies',
		'Hebbal, Bengaluru',
		'11 years',
		'+919900000028',
		'electricals.hub@example.test',
		270
	),
	supplier(
		'local-supplier-sanitary',
		'Sanitary World',
		'Rekha Jain',
		'Plumbing Materials',
		'Chickpet, Bengaluru',
		'7 years',
		'+919900000029',
		'sanitary.world@example.test',
		190
	),
	supplier(
		'local-supplier-hardware',
		'Hardware Junction',
		'Sameer Ali',
		'Tools & Equipment',
		'SP Road, Bengaluru',
		'6 years',
		'+919900000030',
		'hardware.junction@example.test',
		170
	),
	supplier(
		'local-supplier-glass',
		'Glass & Alu Works',
		'Pooja Hegde',
		'Glass & Aluminium',
		'Bommanahalli, Bengaluru',
		'13 years',
		'+919900000031',
		'glass.alu@example.test',
		290
	),
	supplier(
		'local-supplier-timber',
		'Timber Depot',
		'Girish Naik',
		'Timber & Plywood',
		'Yeshwanthpur, Bengaluru',
		'14 years',
		'+919900000032',
		'timber.depot@example.test',
		310
	),
	supplier(
		'local-supplier-inactive',
		'Inactive Supplier',
		'No Contact',
		'Tiles & Sanitaryware',
		'Whitefield, Bengaluru',
		'5 years',
		'+919900000033',
		'inactive.supplier@example.test',
		180,
		false
	)
];

// --- Work requests --------------------------------------------------------

type QuoteStatus =
	'draft' | 'submitted' | 'under_review' | 'accepted' | 'rejected' | 'expired' | 'revised';
type ContractStatus =
	| 'draft'
	| 'revision_requested'
	| 'awaiting_signatures'
	| 'signed'
	| 'in_progress'
	| 'completed'
	| 'disputed'
	| 'cancelled'
	| 'terminated';
type WorkStatus =
	| 'open'
	| 'in_discussion'
	| 'awaiting_quotes'
	| 'contracted'
	| 'in_progress'
	| 'completed'
	| 'cancelled'
	| 'closed'
	| 'disputed'
	| 'expired';

type WorkSpec = {
	id: string;
	customer: string;
	title: string;
	description: string;
	category: string;
	location: string;
	budget: number;
	timeline: string;
	status: WorkStatus;
	daysAgo: number;
	updatedDaysAgo?: number;
	images?: number;
	experts?: string[];
	invited?: string[];
	quoteStatuses?: QuoteStatus[];
	contractStatus?: ContractStatus;
	expirationDays?: number;
	approvalId?: string;
	materialsSuggested?: string;
};

const workSpecs: WorkSpec[] = [
	{
		id: 'wr-extra-roof-waterproofing',
		customer: 'local-customer-vikram',
		title: 'Terrace roof waterproofing — independent house',
		description:
			'Terrace slab is seeping into the first-floor bedroom. Needs surface preparation, crack filling, and a UV-resistant waterproof coating.',
		category: 'Waterproofing',
		location: 'Yelahanka, Bengaluru',
		budget: 68000,
		timeline: '3 weeks',
		status: 'open',
		daysAgo: 1,
		images: 3,
		experts: ['local-expert-kiran', 'local-expert-anil'],
		invited: ['local-expert-kiran'],
		quoteStatuses: [],
		expirationDays: 21
	},
	{
		id: 'wr-extra-bathroom-tiles',
		customer: 'local-customer-priya',
		title: 'Bathroom wall tiling — 2 bathrooms',
		description:
			'Remove old tiles and install 600x600 matt finish tiles in two bathrooms. Include skirting and grouting.',
		category: 'Tiling',
		location: 'Jayanagar, Bengaluru',
		budget: 52000,
		timeline: '10 days',
		status: 'awaiting_quotes',
		daysAgo: 6,
		images: 2,
		experts: ['local-expert-vijay', 'local-expert-kiran'],
		quoteStatuses: ['submitted', 'under_review', 'submitted'],
		expirationDays: 14
	},
	{
		id: 'wr-extra-house-rewiring',
		customer: 'local-customer-arjun',
		title: 'Full house rewiring — 3BHK',
		description:
			'Replace old wiring, add new points for a home office, and install a separate circuit for the kitchen appliances.',
		category: 'Electrical',
		location: 'Hebbal, Bengaluru',
		budget: 185000,
		timeline: '4 weeks',
		status: 'in_discussion',
		daysAgo: 9,
		images: 1,
		experts: ['local-expert-naveen', 'local-expert-ramesh'],
		quoteStatuses: ['under_review', 'draft'],
		expirationDays: 30
	},
	{
		id: 'wr-extra-interior-painting',
		customer: 'local-customer-fatima',
		title: 'Interior painting — 2BHK',
		description:
			'Two coats of washable interior emulsion with putty and primer. Off-white for bedrooms, light grey for the living room.',
		category: 'Painting',
		location: 'Electronic City, Bengaluru',
		budget: 78000,
		timeline: '2 weeks',
		status: 'awaiting_quotes',
		daysAgo: 5,
		experts: ['local-expert-lakshmi'],
		quoteStatuses: ['submitted', 'under_review'],
		expirationDays: 12
	},
	{
		id: 'wr-extra-wardrobe',
		customer: 'local-customer-deepa',
		title: 'Built-in wardrobe — master bedroom',
		description:
			'Design and install a floor-to-ceiling wardrobe with soft-close shutters, internal drawers, and a mirror panel.',
		category: 'Carpentry',
		location: 'Koramangala, Bengaluru',
		budget: 85000,
		timeline: '3 weeks',
		status: 'open',
		daysAgo: 2,
		images: 2,
		experts: ['local-expert-prakash'],
		quoteStatuses: [],
		expirationDays: 25
	},
	{
		id: 'wr-extra-ac-install',
		customer: 'local-customer-sanjay',
		title: 'Split AC installation — 3 units',
		description:
			'Install three 1.5-ton split ACs with copper piping, wall brackets, and drainage. Units are already purchased.',
		category: 'HVAC',
		location: 'BTM Layout, Bengaluru',
		budget: 24000,
		timeline: '3 days',
		status: 'awaiting_quotes',
		daysAgo: 4,
		experts: ['local-expert-imran'],
		quoteStatuses: ['submitted', 'submitted'],
		expirationDays: 10
	},
	{
		id: 'wr-extra-compound-wall',
		customer: 'local-customer-neha',
		title: 'Compound wall construction — 60 ft',
		description:
			'Build a 60 ft compound wall with RCC posts, plastering, and a gate opening. Soil is soft near the rear boundary.',
		category: 'Civil',
		location: 'Malleshwaram, Bengaluru',
		budget: 240000,
		timeline: '6 weeks',
		status: 'in_progress',
		daysAgo: 20,
		images: 2,
		experts: ['local-expert-sunita', 'local-expert-kiran'],
		quoteStatuses: ['accepted', 'rejected'],
		contractStatus: 'in_progress'
	},
	{
		id: 'wr-extra-solar',
		customer: 'local-customer',
		title: 'Rooftop solar — 3 kW',
		description:
			'Grid-tied 3 kW rooftop solar with mounting structure, inverter, and net-metering paperwork.',
		category: 'Solar',
		location: 'Whitefield, Bengaluru',
		budget: 180000,
		timeline: '3 weeks',
		status: 'open',
		daysAgo: 3,
		images: 1,
		experts: ['local-expert-ramesh', 'local-expert-naveen'],
		quoteStatuses: [],
		expirationDays: 30
	},
	{
		id: 'wr-extra-pest',
		customer: 'local-customer',
		title: 'Pest control — 2BHK',
		description:
			'Cockroach and termite treatment for a 2BHK, including kitchen cabinets and skirting.',
		category: 'Pest Control',
		location: 'Whitefield, Bengaluru',
		budget: 4500,
		timeline: '1 day',
		status: 'completed',
		daysAgo: 40,
		experts: ['local-expert-pest', 'local-expert-sunita'],
		quoteStatuses: ['accepted', 'rejected'],
		contractStatus: 'completed'
	},
	{
		id: 'wr-extra-flooring',
		customer: 'local-customer-vikram',
		title: 'Vitrified flooring — living and dining',
		description:
			'Remove existing flooring and install 800x800 vitrified tiles in the living and dining area. Include skirting.',
		category: 'Flooring',
		location: 'HSR Layout, Bengaluru',
		budget: 95000,
		timeline: '2 weeks',
		status: 'contracted',
		daysAgo: 15,
		images: 2,
		experts: ['local-expert-vijay', 'local-expert-kiran'],
		quoteStatuses: ['accepted', 'rejected'],
		contractStatus: 'signed'
	},
	{
		id: 'wr-extra-false-ceiling',
		customer: 'local-customer-priya',
		title: 'False ceiling — living room',
		description:
			'Gypsum false ceiling with cove lighting and a recessed fan point for a 300 sq ft living room.',
		category: 'Interior Design',
		location: 'Jayanagar, Bengaluru',
		budget: 42000,
		timeline: '1 week',
		status: 'in_discussion',
		daysAgo: 7,
		experts: ['local-expert-lakshmi', 'local-expert-prakash'],
		quoteStatuses: ['submitted'],
		expirationDays: 20
	},
	{
		id: 'wr-extra-plumbing-pipeline',
		customer: 'local-customer-arjun',
		title: 'Replace water supply pipeline — 3BHK',
		description:
			'Replace the old GI water supply lines with CPVC and fix low pressure on the first floor.',
		category: 'Plumbing',
		location: 'Hebbal, Bengaluru',
		budget: 36000,
		timeline: '4 days',
		status: 'completed',
		daysAgo: 30,
		experts: ['local-expert-suresh', 'local-expert-2'],
		quoteStatuses: ['accepted', 'rejected'],
		contractStatus: 'completed'
	},
	{
		id: 'wr-extra-water-tank',
		customer: 'local-customer-fatima',
		title: 'Water tank replacement — 1000L',
		description:
			'Remove the old tank and install a 1000L triple-layer tank on the utility terrace, with new fittings.',
		category: 'Plumbing',
		location: 'Electronic City, Bengaluru',
		budget: 18000,
		timeline: '1 day',
		status: 'cancelled',
		daysAgo: 12,
		experts: ['local-expert-suresh'],
		quoteStatuses: ['accepted', 'rejected'],
		contractStatus: 'cancelled',
		expirationDays: -2
	},
	{
		id: 'wr-extra-gate',
		customer: 'local-customer-deepa',
		title: 'MS gate fabrication and installation',
		description:
			'Fabricate and install a 6 ft MS gate with primer and enamel finish, including hinges and a latch.',
		category: 'Fabrication',
		location: 'Koramangala, Bengaluru',
		budget: 65000,
		timeline: '2 weeks',
		status: 'expired',
		daysAgo: 25,
		experts: ['local-expert-anil'],
		quoteStatuses: ['expired'],
		expirationDays: -5
	},
	{
		id: 'wr-extra-modular-kitchen',
		customer: 'local-customer-sanjay',
		title: 'Modular kitchen — L-shaped',
		description:
			'L-shaped modular kitchen with marine ply carcass, acrylic shutters, quartz countertop, and tall units.',
		category: 'Renovation',
		location: 'BTM Layout, Bengaluru',
		budget: 320000,
		timeline: '5 weeks',
		status: 'contracted',
		daysAgo: 18,
		images: 3,
		experts: ['local-expert-kiran', 'local-expert-prakash'],
		quoteStatuses: ['accepted', 'rejected', 'submitted'],
		contractStatus: 'signed'
	},
	{
		id: 'wr-extra-bathroom-renovation',
		customer: 'local-customer-neha',
		title: 'Bathroom renovation — 2 bathrooms',
		description:
			'Complete renovation: demolish old tiles, redo plumbing, waterproofing, tiling, sanitaryware, and false ceiling.',
		category: 'Renovation',
		location: 'Malleshwaram, Bengaluru',
		budget: 280000,
		timeline: '4 weeks',
		status: 'in_progress',
		daysAgo: 22,
		images: 2,
		experts: ['local-expert-kiran', 'local-expert-suresh'],
		quoteStatuses: ['accepted', 'rejected'],
		contractStatus: 'in_progress'
	},
	{
		id: 'wr-extra-house-painting',
		customer: 'local-customer',
		title: 'Full house painting — 3BHK',
		description:
			'Exterior and interior painting for a 3BHK. Include crack repair, primer, and two coats of weatherproof exterior paint.',
		category: 'Painting',
		location: 'Whitefield, Bengaluru',
		budget: 110000,
		timeline: '3 weeks',
		status: 'awaiting_quotes',
		daysAgo: 6,
		images: 2,
		experts: [
			'local-expert-lakshmi',
			'local-expert-lakshmi',
			'local-expert-kiran',
			'local-expert-kiran'
		],
		quoteStatuses: ['revised', 'submitted', 'submitted', 'submitted'],
		expirationDays: 15
	},
	{
		id: 'wr-extra-electrical-fix',
		customer: 'local-customer-vikram',
		title: 'Short circuit diagnosis and repair',
		description:
			'Frequent tripping in the kitchen circuit. Diagnose the short circuit and replace damaged switches or wiring.',
		category: 'Electrical',
		location: 'HSR Layout, Bengaluru',
		budget: 6000,
		timeline: '1 day',
		status: 'disputed',
		daysAgo: 14,
		experts: ['local-expert-naveen'],
		quoteStatuses: ['accepted'],
		contractStatus: 'disputed'
	},
	{
		id: 'wr-extra-terrace-leak',
		customer: 'local-customer-priya',
		title: 'Terrace seepage repair',
		description: 'Repair seepage along the parapet and two cracks. Previous coating has failed.',
		category: 'Waterproofing',
		location: 'Jayanagar, Bengaluru',
		budget: 45000,
		timeline: '2 weeks',
		status: 'completed',
		daysAgo: 60,
		images: 2,
		experts: ['local-expert-kiran', 'local-expert-anil'],
		quoteStatuses: ['accepted', 'rejected'],
		contractStatus: 'completed'
	},
	{
		id: 'wr-extra-door-repair',
		customer: 'local-customer-arjun',
		title: 'Main door repair and polish',
		description: 'Repair the main teak door, replace the lock, and apply a fresh polish.',
		category: 'Carpentry',
		location: 'Hebbal, Bengaluru',
		budget: 9000,
		timeline: '2 days',
		status: 'open',
		daysAgo: 1,
		experts: ['local-expert-prakash'],
		quoteStatuses: [],
		expirationDays: 15
	},
	{
		id: 'wr-extra-window-grills',
		customer: 'local-customer-fatima',
		title: 'Window grills — 6 windows',
		description:
			'Fabricate and install MS window grills for six windows, with primer and white enamel finish.',
		category: 'Fabrication',
		location: 'Electronic City, Bengaluru',
		budget: 48000,
		timeline: '2 weeks',
		status: 'open',
		daysAgo: 4,
		experts: ['local-expert-anil'],
		quoteStatuses: [],
		expirationDays: 20
	},
	{
		id: 'wr-extra-garden',
		customer: 'local-customer-deepa',
		title: 'Terrace garden setup',
		description:
			'Set up a low-maintenance terrace garden with planters, drip irrigation, and seating.',
		category: 'Landscaping',
		location: 'Koramangala, Bengaluru',
		budget: 35000,
		timeline: '3 weeks',
		status: 'closed',
		daysAgo: 18,
		experts: ['local-expert-prakash'],
		quoteStatuses: ['accepted', 'rejected'],
		contractStatus: 'terminated',
		expirationDays: -1
	},
	{
		id: 'wr-extra-sump',
		customer: 'local-customer-sanjay',
		title: 'Sump and pump room waterproofing',
		description:
			'Waterproof the sump and pump room, replace the lid, and improve drainage around the shaft.',
		category: 'Civil',
		location: 'BTM Layout, Bengaluru',
		budget: 72000,
		timeline: '2 weeks',
		status: 'in_progress',
		daysAgo: 16,
		images: 1,
		experts: ['local-expert-sunita', 'local-expert-kiran'],
		quoteStatuses: ['accepted', 'rejected'],
		contractStatus: 'in_progress'
	},
	{
		id: 'wr-extra-long-title',
		customer: 'local-customer-neha',
		title:
			'Complete exterior painting, crack repair, and waterproofing for a 25-year-old independent house with a terrace garden',
		description:
			'Long-title edge case. Exterior walls have hairline cracks and peeling paint. The terrace garden needs drainage corrections before the waterproof coating.',
		category: 'Renovation',
		location: 'Sarjapur Road, Bengaluru — near the Wipro Corporate Office junction',
		budget: 999999,
		timeline: '8 weeks',
		status: 'open',
		daysAgo: 1,
		images: 3,
		experts: ['local-expert-kiran', 'local-expert-lakshmi'],
		quoteStatuses: [],
		expirationDays: 45,
		materialsSuggested: 'Exterior emulsion, waterproof coating, crack filler'
	}
];

const quoteFactor = [0.94, 1.02, 0.88, 0.97, 0.91];
const quoteTerms = [
	'Includes materials, labour, and site cleanup.',
	'Payment: 40% advance, 60% on completion.',
	'Includes a 1-year workmanship warranty.',
	'Price valid for 10 days from the site visit.'
];

// Expected material totals used only to generate realistic quote amounts.
const materialBudgets: Record<string, number> = {
	'mr-extra-ultratech': 22400,
	'mr-extra-jsw-steel': 125000,
	'mr-extra-asian-paint': 24000,
	'mr-extra-jaquar': 24000,
	'mr-extra-havells': 14000,
	'mr-extra-tiles-living': 60000,
	'mr-extra-ply': 30000,
	'mr-extra-glass': 30000,
	'mr-extra-waterproofing-chem': 9000,
	'mr-extra-hardware': 14000,
	'mr-extra-cpvc': 7000,
	'mr-extra-grout': 7000,
	'mr-extra-led': 12000,
	'mr-extra-door-fittings': 6000,
	'mr-extra-sand': 26000,
	'mr-extra-timber': 75000,
	'mr-extra-water-tank': 9000,
	'mr-extra-bath-fittings': 26000,
	'mr-extra-cement-2': 11000,
	'mr-extra-safety': 10000
};

export const extraWorkRequests: any[] = [];
export const extraQuotes: any[] = [];
export const extraContracts: any[] = [];

function makeWorkContract(spec: WorkSpec, accepted: any) {
	const status = spec.contractStatus!;
	const amount = accepted?.amount ?? spec.budget;
	const expertId = accepted?.expertSupplierId ?? spec.experts?.[0] ?? 'local-expert';
	const signed = ['signed', 'in_progress', 'completed', 'disputed', 'terminated'].includes(status);
	const awaiting = status === 'awaiting_signatures';
	const customerSigned = signed || (awaiting && spec.daysAgo % 2 === 0);
	const expertSigned = signed || (awaiting && spec.daysAgo % 2 !== 0);
	const completed = status === 'completed';
	const disputed = status === 'disputed';
	const revision = status === 'revision_requested';

	return clean({
		id: `ct-${spec.id}`,
		customerId: spec.customer,
		expertSupplierId: expertId,
		requestType: 'work',
		contractType: 'expert_contract',
		workRequestId: spec.id,
		workDetails: spec.description,
		agreementSummary: `${spec.title} — ${spec.location}`,
		contractDate: dateOnly(-Math.max(1, spec.daysAgo - 2)),
		totalAmount: amount,
		paymentTerms: '40% advance, 40% on delivery, 20% on completion',
		advanceAmount: Math.round(amount * 0.4),
		startDate: dateOnly(-Math.max(0, spec.daysAgo - 5)),
		expectedCompletionDate: dateOnly(Math.max(7, 7 + (spec.daysAgo % 4) * 7)),
		actualCompletionDate: completed ? dateOnly(-1) : undefined,
		termsAndConditions:
			'Scope changes require a written revision request. Site access from 9am to 6pm. Work area to be cleaned daily.',
		warrantyPeriod: '1 year',
		cancellationPolicy:
			'Cancel with 7 days notice. Advance is refundable before material procurement.',
		attachments: [file(`ct-${spec.id}`, 'contract-draft.pdf')],
		comments: revision
			? [
					{
						id: `comment-${spec.id}-1`,
						authorId: spec.customer,
						comment: 'Please add the start date and the warranty terms before signing.',
						timestamp: iso(-1),
						type: 'revision_request'
					}
				]
			: disputed
				? [
						{
							id: `comment-${spec.id}-1`,
							authorId: spec.customer,
							comment: 'The repair did not resolve the tripping. Please inspect the circuit again.',
							timestamp: iso(-2),
							type: 'general'
						}
					]
				: [],
		customerSigned,
		customerSignatureTimestamp: customerSigned ? iso(-Math.max(1, spec.daysAgo - 2)) : undefined,
		expertSupplierSigned: expertSigned,
		expertSupplierSignatureTimestamp: expertSigned
			? iso(-Math.max(1, spec.daysAgo - 2))
			: undefined,
		status,
		createdAt: iso(-Math.max(1, spec.daysAgo - 3)),
		updatedAt: iso(-1)
	});
}

for (const spec of workSpecs) {
	const quoteStatuses = spec.quoteStatuses ?? [];
	const experts = spec.experts ?? [];
	const quoteIds: string[] = [];

	const request = clean({
		id: spec.id,
		customerId: spec.customer,
		title: spec.title,
		description: spec.description,
		images: Array.from({ length: spec.images ?? 0 }, (_, index) => photo(spec.id, index + 1)),
		location: spec.location,
		expectedCost: spec.budget,
		timeline: spec.timeline,
		category: spec.category,
		status: spec.status,
		createdAt: iso(-spec.daysAgo),
		updatedAt: iso(-(spec.updatedDaysAgo ?? Math.max(0, spec.daysAgo - 1))),
		interestedExperts: [...new Set(experts)],
		invitedExperts: spec.invited ?? [],
		quotes: [],
		expirationDate: spec.expirationDays !== undefined ? dateOnly(spec.expirationDays) : undefined,
		approvalId: spec.approvalId,
		materialsSuggested: spec.materialsSuggested
	});
	extraWorkRequests.push(request);

	for (let index = 0; index < quoteStatuses.length; index += 1) {
		const author = experts[index % Math.max(1, experts.length)] ?? 'local-expert';
		const status = quoteStatuses[index];
		const previousAuthor = index > 0 ? experts[index - 1] : undefined;
		const isRevisionChild =
			status === 'submitted' &&
			quoteStatuses[index - 1] === 'revised' &&
			previousAuthor === author;
		const amount = Math.round(spec.budget * quoteFactor[index % quoteFactor.length]);
		const quoteId = `q-${spec.id}-${index + 1}`;
		const submitted = iso(-Math.max(0, spec.daysAgo - 1), 3 + index * 5);
		extraQuotes.push(
			clean({
				id: quoteId,
				requestId: spec.id,
				requestType: 'work',
				expertSupplierId: author,
				customerId: spec.customer,
				status,
				title: `${spec.title} — ${index === 0 ? 'site visit included' : `option ${index + 1}`}`,
				description: `Includes ${spec.category.toLowerCase()} work, materials, and site cleanup.`,
				amount,
				currency: 'INR',
				validityDays: 7 + index * 3,
				validityDate: status === 'expired' ? dateOnly(-2) : dateOnly(7 + index * 3),
				additionalTerms: quoteTerms[index % quoteTerms.length],
				files: index === 0 ? [file(quoteId, 'quotation.pdf')] : [],
				submittedAt: submitted,
				updatedAt: submitted,
				version: isRevisionChild ? 2 : 1,
				parentQuoteId: isRevisionChild ? `q-${spec.id}-${index}` : undefined
			})
		);
		quoteIds.push(quoteId);
	}

	request.quotes = quoteIds;

	if (spec.contractStatus) {
		const accepted = extraQuotes.find(
			(quote) => quote.requestId === spec.id && quote.status === 'accepted'
		);
		extraContracts.push(makeWorkContract(spec, accepted));
	}
}

// --- Material requests ----------------------------------------------------

type MaterialStatus =
	'open' | 'quoting' | 'ordered' | 'contracted' | 'completed' | 'cancelled' | 'expired';

type MaterialSpec = {
	id: string;
	customer: string;
	title: string;
	description: string;
	deliveryLocation: string;
	deliveryDays: number;
	items: Array<{ itemName: string; quantity: string; notes?: string }>;
	status: MaterialStatus;
	daysAgo: number;
	updatedDaysAgo?: number;
	suppliers?: string[];
	invited?: string[];
	quoteStatuses?: QuoteStatus[];
	contractStatus?: ContractStatus;
	expirationDays?: number;
	linkedWorkRequestId?: string;
	approvalId?: string;
	attachments?: boolean;
};

const materialSpecs: MaterialSpec[] = [
	{
		id: 'mr-extra-ultratech',
		customer: 'local-customer',
		title: 'UltraTech OPC 53 cement — 50 bags',
		description: 'Need 50 bags of UltraTech OPC 53 grade cement delivered to the site this week.',
		deliveryLocation: 'HSR Layout, Bengaluru',
		deliveryDays: 3,
		items: [{ itemName: 'UltraTech OPC 53 cement', quantity: '50 bags', notes: '50 kg bags' }],
		status: 'quoting',
		daysAgo: 4,
		suppliers: ['local-supplier-2', 'local-supplier-buildmart'],
		invited: ['local-supplier-2'],
		quoteStatuses: ['submitted', 'under_review', 'submitted'],
		expirationDays: 10,
		attachments: true
	},
	{
		id: 'mr-extra-jsw-steel',
		customer: 'local-customer-vikram',
		title: 'JSW TMT bars — 2 tonnes',
		description: 'TMT bars for slab work. Need 12 mm and 16 mm bars, 2 tonnes total.',
		deliveryLocation: 'HSR Layout, Bengaluru',
		deliveryDays: 7,
		items: [
			{ itemName: 'JSW TMT 12 mm', quantity: '1 tonne' },
			{ itemName: 'JSW TMT 16 mm', quantity: '1 tonne' }
		],
		status: 'open',
		daysAgo: 2,
		suppliers: ['local-supplier-buildmart', 'local-supplier-2'],
		quoteStatuses: [],
		expirationDays: 20
	},
	{
		id: 'mr-extra-asian-paint',
		customer: 'local-customer-priya',
		title: 'Asian Paints interior emulsion — 40 L',
		description: 'Interior emulsion and primer for a 2BHK. Need two off-white shades.',
		deliveryLocation: 'Jayanagar, Bengaluru',
		deliveryDays: 5,
		items: [
			{ itemName: 'Asian Paints Apcolite emulsion', quantity: '30 L', notes: 'Off-white' },
			{ itemName: 'Asian Paints primer', quantity: '10 L' }
		],
		status: 'quoting',
		daysAgo: 5,
		suppliers: ['local-supplier-paintpro'],
		quoteStatuses: ['submitted', 'submitted'],
		expirationDays: 12
	},
	{
		id: 'mr-extra-jaquar',
		customer: 'local-customer-arjun',
		title: 'Jaquar bathroom fittings — 2 bathrooms',
		description: 'Jaquar chrome fittings, health faucets, and angle valves for two bathrooms.',
		deliveryLocation: 'Hebbal, Bengaluru',
		deliveryDays: 4,
		items: [
			{ itemName: 'Jaquar basin mixer', quantity: '2 units' },
			{ itemName: 'Jaquar health faucet', quantity: '2 units' },
			{ itemName: 'Angle valves', quantity: '4 units' }
		],
		status: 'ordered',
		daysAgo: 8,
		suppliers: ['local-supplier-sanitary', 'local-supplier-tilehouse'],
		invited: ['local-supplier-sanitary'],
		quoteStatuses: ['accepted', 'rejected'],
		contractStatus: 'signed',
		expirationDays: 5
	},
	{
		id: 'mr-extra-havells',
		customer: 'local-customer-fatima',
		title: 'Havells switches and sockets — 60 units',
		description: 'Modular switches, sockets, and plates for a full house. Havells or Legrand.',
		deliveryLocation: 'Electronic City, Bengaluru',
		deliveryDays: 6,
		items: [
			{ itemName: 'Havells modular switches', quantity: '40 units' },
			{ itemName: 'Havells 16A sockets', quantity: '20 units' }
		],
		status: 'open',
		daysAgo: 3,
		suppliers: ['local-supplier-electric', 'local-supplier-2'],
		quoteStatuses: [],
		expirationDays: 18
	},
	{
		id: 'mr-extra-tiles-living',
		customer: 'local-customer-deepa',
		title: 'Vitrified tiles — living room 600 sq ft',
		description: '800x800 vitrified tiles for a living room. Matt finish, light grey.',
		deliveryLocation: 'Koramangala, Bengaluru',
		deliveryDays: 8,
		items: [{ itemName: 'Vitrified tile 800x800', quantity: '600 sq ft', notes: 'Matt finish' }],
		status: 'contracted',
		daysAgo: 14,
		suppliers: ['local-supplier-tilehouse', 'local-supplier'],
		quoteStatuses: ['accepted', 'rejected'],
		contractStatus: 'in_progress',
		expirationDays: 10,
		linkedWorkRequestId: 'wr-extra-wardrobe'
	},
	{
		id: 'mr-extra-ply',
		customer: 'local-customer-sanjay',
		title: 'BWR plywood — 18 mm, 12 sheets',
		description: 'BWR-grade plywood for kitchen cabinets and wardrobes.',
		deliveryLocation: 'BTM Layout, Bengaluru',
		deliveryDays: 5,
		items: [{ itemName: 'BWR plywood 18 mm', quantity: '12 sheets', notes: '8x4 ft' }],
		status: 'completed',
		daysAgo: 25,
		suppliers: ['local-supplier-timber', 'local-supplier-hardware'],
		quoteStatuses: ['accepted', 'rejected'],
		contractStatus: 'completed',
		linkedWorkRequestId: 'wr-extra-modular-kitchen'
	},
	{
		id: 'mr-extra-glass',
		customer: 'local-customer-neha',
		title: 'Toughened glass — shower partitions',
		description: '10 mm toughened glass for two shower partitions with hinges and handles.',
		deliveryLocation: 'Malleshwaram, Bengaluru',
		deliveryDays: 10,
		items: [{ itemName: 'Toughened glass 10 mm', quantity: '2 partitions', notes: 'Clear glass' }],
		status: 'cancelled',
		daysAgo: 9,
		suppliers: ['local-supplier-glass'],
		quoteStatuses: ['accepted', 'rejected'],
		contractStatus: 'cancelled',
		expirationDays: -1,
		linkedWorkRequestId: 'wr-extra-bathroom-renovation'
	},
	{
		id: 'mr-extra-waterproofing-chem',
		customer: 'local-customer',
		title: 'Dr. Fixit waterproofing chemicals',
		description: 'Waterproofing chemicals for a terrace and two bathrooms.',
		deliveryLocation: 'Whitefield, Bengaluru',
		deliveryDays: 2,
		items: [
			{ itemName: 'Dr. Fixit LW+', quantity: '20 L' },
			{ itemName: 'Dr. Fixit crack filler', quantity: '5 kg' }
		],
		status: 'open',
		daysAgo: 1,
		suppliers: ['local-supplier-buildmart', 'local-supplier-paintpro'],
		quoteStatuses: [],
		expirationDays: 14
	},
	{
		id: 'mr-extra-hardware',
		customer: 'local-customer-vikram',
		title: 'Door hardware and hinges — 12 sets',
		description: 'Stainless steel hinges, handles, and locks for 12 doors.',
		deliveryLocation: 'HSR Layout, Bengaluru',
		deliveryDays: 3,
		items: [
			{ itemName: 'SS hinges', quantity: '36 units' },
			{ itemName: 'Door handles', quantity: '12 units' },
			{ itemName: 'Mortise locks', quantity: '12 units' }
		],
		status: 'quoting',
		daysAgo: 4,
		suppliers: ['local-supplier-hardware'],
		quoteStatuses: ['submitted', 'under_review'],
		expirationDays: 10
	},
	{
		id: 'mr-extra-cpvc',
		customer: 'local-customer-priya',
		title: 'CPVC pipes and fittings — 1 bathroom',
		description: 'CPVC hot and cold water pipes with fittings for one bathroom.',
		deliveryLocation: 'Jayanagar, Bengaluru',
		deliveryDays: 2,
		items: [
			{ itemName: 'CPVC pipe 1/2 inch', quantity: '10 lengths' },
			{ itemName: 'CPVC fittings', quantity: '1 set' }
		],
		status: 'ordered',
		daysAgo: 7,
		suppliers: ['local-supplier-sanitary', 'local-supplier-2'],
		quoteStatuses: ['accepted', 'rejected'],
		contractStatus: 'signed',
		expirationDays: 4
	},
	{
		id: 'mr-extra-grout',
		customer: 'local-customer-arjun',
		title: 'Tile adhesive and grout — 20 bags',
		description: 'Tile adhesive and epoxy grout for bathroom and kitchen tiling.',
		deliveryLocation: 'Hebbal, Bengaluru',
		deliveryDays: 4,
		items: [
			{ itemName: 'Tile adhesive', quantity: '15 bags' },
			{ itemName: 'Epoxy grout', quantity: '5 kg' }
		],
		status: 'open',
		daysAgo: 2,
		suppliers: ['local-supplier-buildmart', 'local-supplier-tilehouse'],
		quoteStatuses: ['draft'],
		expirationDays: 15
	},
	{
		id: 'mr-extra-led',
		customer: 'local-customer-fatima',
		title: 'LED panel lights — 24 units',
		description: '24 W LED panels for false ceiling. Warm white and neutral white mix.',
		deliveryLocation: 'Electronic City, Bengaluru',
		deliveryDays: 4,
		items: [{ itemName: '24 W LED panel', quantity: '24 units' }],
		status: 'contracted',
		daysAgo: 10,
		suppliers: ['local-supplier-electric'],
		quoteStatuses: ['accepted'],
		contractStatus: 'signed',
		linkedWorkRequestId: 'wr-extra-false-ceiling'
	},
	{
		id: 'mr-extra-door-fittings',
		customer: 'local-customer-deepa',
		title: 'Main door lock and fittings',
		description: 'Premium main door lock, peephole, and door stopper.',
		deliveryLocation: 'Koramangala, Bengaluru',
		deliveryDays: 1,
		items: [
			{ itemName: 'Main door lock', quantity: '1 unit' },
			{ itemName: 'Door stopper', quantity: '2 units' }
		],
		status: 'open',
		daysAgo: 1,
		suppliers: ['local-supplier-hardware'],
		quoteStatuses: [],
		expirationDays: 10
	},
	{
		id: 'mr-extra-sand',
		customer: 'local-customer-sanjay',
		title: 'M-sand and aggregates — 3 loads',
		description: 'M-sand and 20 mm aggregates for slab and plastering work.',
		deliveryLocation: 'BTM Layout, Bengaluru',
		deliveryDays: 3,
		items: [
			{ itemName: 'M-sand', quantity: '2 loads' },
			{ itemName: '20 mm aggregate', quantity: '1 load' }
		],
		status: 'completed',
		daysAgo: 20,
		suppliers: ['local-supplier-buildmart', 'local-supplier-2'],
		quoteStatuses: ['accepted', 'rejected'],
		contractStatus: 'completed'
	},
	{
		id: 'mr-extra-timber',
		customer: 'local-customer-neha',
		title: 'Teak wood — 20 cft',
		description: 'Teak wood for main door and window frames.',
		deliveryLocation: 'Malleshwaram, Bengaluru',
		deliveryDays: 8,
		items: [{ itemName: 'Teak wood', quantity: '20 cft', notes: 'First quality' }],
		status: 'expired',
		daysAgo: 30,
		suppliers: ['local-supplier-timber'],
		quoteStatuses: ['expired'],
		expirationDays: -6
	},
	{
		id: 'mr-extra-water-tank',
		customer: 'local-customer',
		title: 'Sintex water tank — 1000L',
		description: 'Triple-layer 1000L water tank with lid and fittings.',
		deliveryLocation: 'Whitefield, Bengaluru',
		deliveryDays: 5,
		items: [{ itemName: 'Sintex 1000L tank', quantity: '1 unit' }],
		status: 'open',
		daysAgo: 2,
		suppliers: ['local-supplier-sanitary', 'local-supplier-hardware'],
		quoteStatuses: [],
		expirationDays: 15,
		linkedWorkRequestId: 'wr-extra-water-tank'
	},
	{
		id: 'mr-extra-bath-fittings',
		customer: 'local-customer-vikram',
		title: 'Bathroom fittings — 2 bathrooms',
		description: 'Overhead showers, diverters, and drain channels for two bathrooms.',
		deliveryLocation: 'HSR Layout, Bengaluru',
		deliveryDays: 6,
		items: [
			{ itemName: 'Overhead shower', quantity: '2 units' },
			{ itemName: 'Diverters', quantity: '2 units' },
			{ itemName: 'Drain channel', quantity: '2 units' }
		],
		status: 'quoting',
		daysAgo: 5,
		suppliers: [
			'local-supplier-tilehouse',
			'local-supplier-tilehouse',
			'local-supplier-sanitary'
		],
		quoteStatuses: ['revised', 'submitted', 'submitted'],
		expirationDays: 12
	},
	{
		id: 'mr-extra-cement-2',
		customer: 'local-customer-priya',
		title: 'ACC cement — 25 bags',
		description: 'ACC OPC 43 grade cement for plastering and tile work.',
		deliveryLocation: 'Jayanagar, Bengaluru',
		deliveryDays: 3,
		items: [{ itemName: 'ACC OPC 43 cement', quantity: '25 bags' }],
		status: 'ordered',
		daysAgo: 6,
		suppliers: ['local-supplier-2', 'local-supplier-buildmart'],
		quoteStatuses: ['accepted', 'rejected'],
		contractStatus: 'signed',
		expirationDays: 5
	},
	{
		id: 'mr-extra-safety',
		customer: 'local-customer-arjun',
		title: 'Site safety equipment — helmets, harnesses',
		description: 'Safety equipment for a three-person crew during the rewiring work.',
		deliveryLocation: 'Hebbal, Bengaluru',
		deliveryDays: 4,
		items: [
			{ itemName: 'Safety helmets', quantity: '6 units' },
			{ itemName: 'Safety harnesses', quantity: '3 units' }
		],
		status: 'cancelled',
		daysAgo: 11,
		suppliers: ['local-supplier-hardware'],
		quoteStatuses: ['accepted', 'rejected'],
		contractStatus: 'cancelled',
		expirationDays: -2
	}
];

export const extraMaterialRequests: any[] = [];

function makeMaterialContract(spec: MaterialSpec, accepted: any, amount: number) {
	const status = spec.contractStatus!;
	const supplierId = accepted?.expertSupplierId ?? spec.suppliers?.[0] ?? 'local-supplier';
	const signed = ['signed', 'in_progress', 'completed', 'disputed', 'terminated'].includes(status);
	const awaiting = status === 'awaiting_signatures';
	const customerSigned = signed || (awaiting && spec.daysAgo % 2 === 0);
	const supplierSigned = signed || (awaiting && spec.daysAgo % 2 !== 0);
	const completed = status === 'completed';

	return clean({
		id: `ct-${spec.id}`,
		customerId: spec.customer,
		expertSupplierId: supplierId,
		requestType: 'material',
		contractType: 'material_contract',
		materialRequestId: spec.id,
		workDetails: spec.items.map((item) => `${item.itemName} — ${item.quantity}`).join('; '),
		agreementSummary: `${spec.title} — ${spec.deliveryLocation}`,
		contractDate: dateOnly(-Math.max(1, spec.daysAgo - 2)),
		totalAmount: amount,
		paymentTerms: '100% on delivery',
		startDate: dateOnly(-Math.max(0, spec.daysAgo - 3)),
		expectedCompletionDate: dateOnly(spec.deliveryDays),
		actualCompletionDate: completed ? dateOnly(-1) : undefined,
		termsAndConditions:
			'Delivery to the site gate. Breakage to be replaced. Invoice with GST required.',
		warrantyPeriod: 'Manufacturer warranty',
		cancellationPolicy: 'Cancel before dispatch. Transport charges apply after dispatch.',
		attachments: [file(`ct-${spec.id}`, 'supply-agreement.pdf')],
		customerSigned,
		customerSignatureTimestamp: customerSigned ? iso(-Math.max(1, spec.daysAgo - 2)) : undefined,
		expertSupplierSigned: supplierSigned,
		expertSupplierSignatureTimestamp: supplierSigned
			? iso(-Math.max(1, spec.daysAgo - 2))
			: undefined,
		status,
		createdAt: iso(-Math.max(1, spec.daysAgo - 3)),
		updatedAt: iso(-1)
	});
}

for (const spec of materialSpecs) {
	const quoteStatuses = spec.quoteStatuses ?? [];
	const suppliers = spec.suppliers ?? [];
	const quoteIds: string[] = [];

	const request = clean({
		id: spec.id,
		customerId: spec.customer,
		title: spec.title,
		description: spec.description,
		deliveryLocation: spec.deliveryLocation,
		deliveryDate: dateOnly(spec.deliveryDays),
		linkedWorkRequestId: spec.linkedWorkRequestId,
		attachments: spec.attachments ? [file(spec.id, 'material-list.pdf')] : undefined,
		expirationDate: spec.expirationDays !== undefined ? dateOnly(spec.expirationDays) : undefined,
		items: spec.items,
		status: spec.status,
		createdAt: iso(-spec.daysAgo),
		updatedAt: iso(-(spec.updatedDaysAgo ?? Math.max(0, spec.daysAgo - 1))),
		interestedSuppliers: [...new Set(suppliers)],
		invitedSuppliers: spec.invited ?? [],
		quotes: [],
		approvalId: spec.approvalId
	});
	extraMaterialRequests.push(request);

	for (let index = 0; index < quoteStatuses.length; index += 1) {
		const author = suppliers[index % Math.max(1, suppliers.length)] ?? 'local-supplier';
		const status = quoteStatuses[index];
		const previousAuthor = index > 0 ? suppliers[index - 1] : undefined;
		const isRevisionChild =
			status === 'submitted' &&
			quoteStatuses[index - 1] === 'revised' &&
			previousAuthor === author;
		const amount = Math.round(
			(materialBudgets[spec.id] ?? 12000 * spec.items.length) *
				quoteFactor[index % quoteFactor.length]
		);
		const quoteId = `q-${spec.id}-${index + 1}`;
		const submitted = iso(-Math.max(0, spec.daysAgo - 1), 2 + index * 4);
		extraQuotes.push(
			clean({
				id: quoteId,
				requestId: spec.id,
				requestType: 'material',
				expertSupplierId: author,
				customerId: spec.customer,
				status,
				title: `${spec.title} — ${index === 0 ? 'delivered' : `option ${index + 1}`}`,
				description: spec.items.map((item) => `${item.itemName} (${item.quantity})`).join(', '),
				amount,
				currency: 'INR',
				validityDays: 7 + index * 3,
				validityDate: status === 'expired' ? dateOnly(-2) : dateOnly(7 + index * 3),
				additionalTerms: 'Delivery included. Breakage replacement on delivery.',
				files: index === 0 ? [file(quoteId, 'material-quote.pdf')] : [],
				submittedAt: submitted,
				updatedAt: submitted,
				version: isRevisionChild ? 2 : 1,
				parentQuoteId: isRevisionChild ? `q-${spec.id}-${index}` : undefined
			})
		);
		quoteIds.push(quoteId);
	}

	request.quotes = quoteIds;

	if (spec.contractStatus) {
		const accepted = extraQuotes.find(
			(quote) => quote.requestId === spec.id && quote.status === 'accepted'
		);
		extraContracts.push(
			makeMaterialContract(
				spec,
				accepted,
				accepted?.amount ?? materialBudgets[spec.id] ?? 12000 * spec.items.length
			)
		);
	}
}

// --- Chats ----------------------------------------------------------------

type ChatMessageSpec = {
	sender: string;
	content: string;
	hours?: number;
	messageType?: 'text' | 'quote' | 'file';
	images?: number;
	attachment?: boolean;
	quote?: {
		id: string;
		requestId: string;
		requestType: 'work' | 'material';
		amount: number;
		validity: string;
		title: string;
	};
};

type ChatSpec = {
	id: string;
	participants: [string, string];
	workRequestId?: string;
	materialRequestId?: string;
	daysAgo: number;
	messages: ChatMessageSpec[];
};

const chatSpecs: ChatSpec[] = [
	{
		id: 'chat-extra-roof',
		participants: ['local-customer-vikram', 'local-expert-kiran'],
		workRequestId: 'wr-extra-roof-waterproofing',
		daysAgo: 2,
		messages: [
			{
				sender: 'local-customer-vikram',
				content:
					'Hi Kiran, please review the terrace waterproofing request. The seepage is spreading into the bedroom.',
				hours: 0
			},
			{
				sender: 'local-expert-kiran',
				content: 'I can inspect tomorrow at 10am. Is the terrace accessible from the staircase?',
				hours: 2
			},
			{
				sender: 'local-customer-vikram',
				content: 'Yes, there is direct access. I will share the site photos here.',
				hours: 3,
				images: 2
			},
			{
				sender: 'local-expert-kiran',
				content: 'Thanks. I will bring a moisture meter and share a quote after the inspection.',
				hours: 5
			}
		]
	},
	{
		id: 'chat-extra-tiles',
		participants: ['local-customer-priya', 'local-expert-vijay'],
		workRequestId: 'wr-extra-bathroom-tiles',
		daysAgo: 5,
		messages: [
			{
				sender: 'local-customer-priya',
				content: 'Can you do both bathrooms in 10 days? The tiles are already purchased.',
				hours: 0
			},
			{
				sender: 'local-expert-vijay',
				content:
					'Yes, if the old tiles are removed by Monday. I have sent a quote with skirting and grouting.',
				hours: 2
			},
			{
				sender: 'local-expert-vijay',
				content: 'Quote sent for the tiling work.',
				hours: 3,
				messageType: 'quote',
				quote: {
					id: 'q-wr-extra-bathroom-tiles-1',
					requestId: 'wr-extra-bathroom-tiles',
					requestType: 'work',
					amount: 48880,
					validity: dateOnly(10),
					title: 'Bathroom wall tiling — 2 bathrooms'
				}
			},
			{
				sender: 'local-customer-priya',
				content: 'Received. Does the quote include waterproofing behind the tiles?',
				hours: 5
			},
			{
				sender: 'local-expert-vijay',
				content: 'Yes, a basic membrane is included. I can add a 1-year workmanship warranty.',
				hours: 6
			}
		]
	},
	{
		id: 'chat-extra-rewiring',
		participants: ['local-customer-arjun', 'local-expert-ramesh'],
		workRequestId: 'wr-extra-house-rewiring',
		daysAgo: 8,
		messages: [
			{
				sender: 'local-customer-arjun',
				content: 'The old wiring is aluminium and the kitchen trips often. Can you inspect?',
				hours: 0
			},
			{
				sender: 'local-expert-ramesh',
				content: 'Yes. I will check the load distribution and the earthing first.',
				hours: 1
			},
			{
				sender: 'local-expert-ramesh',
				content: 'Sharing the load calculation and a draft quote.',
				hours: 4,
				attachment: true
			},
			{
				sender: 'local-customer-arjun',
				content: 'Please include the home office points in the quote.',
				hours: 6
			}
		]
	},
	{
		id: 'chat-extra-painting',
		participants: ['local-customer-fatima', 'local-expert-lakshmi'],
		workRequestId: 'wr-extra-interior-painting',
		daysAgo: 4,
		messages: [
			{
				sender: 'local-customer-fatima',
				content: 'We want washable paint for the bedrooms and a light grey living room.',
				hours: 0
			},
			{
				sender: 'local-expert-lakshmi',
				content: 'I can start on Saturday. Putty and primer will take two days.',
				hours: 2
			},
			{
				sender: 'local-expert-lakshmi',
				content: 'Quote sent for 2BHK interior painting.',
				hours: 3,
				messageType: 'quote',
				quote: {
					id: 'q-wr-extra-interior-painting-1',
					requestId: 'wr-extra-interior-painting',
					requestType: 'work',
					amount: 73320,
					validity: dateOnly(9),
					title: 'Interior painting — 2BHK'
				}
			},
			{
				sender: 'local-customer-fatima',
				content: 'Does it include the ceiling and the balcony wall?',
				hours: 4
			}
		]
	},
	{
		id: 'chat-extra-wardrobe',
		participants: ['local-customer-deepa', 'local-expert-prakash'],
		workRequestId: 'wr-extra-wardrobe',
		daysAgo: 2,
		messages: [
			{
				sender: 'local-customer-deepa',
				content: 'Can you share a rough layout for the wardrobe? The room is 12 ft by 10 ft.',
				hours: 0,
				images: 1
			},
			{
				sender: 'local-expert-prakash',
				content: 'I will measure on Wednesday and share two layout options.',
				hours: 2
			},
			{
				sender: 'local-customer-deepa',
				content: 'Soft-close shutters and a mirror inside would be good.',
				hours: 3
			}
		]
	},
	{
		id: 'chat-extra-ac',
		participants: ['local-customer-sanjay', 'local-expert-imran'],
		workRequestId: 'wr-extra-ac-install',
		daysAgo: 3,
		messages: [
			{
				sender: 'local-customer-sanjay',
				content: 'The three units are already delivered. Need installation only.',
				hours: 0
			},
			{
				sender: 'local-expert-imran',
				content: 'I can install all three on Friday. Copper piping is extra; I can quote both.',
				hours: 2
			},
			{
				sender: 'local-expert-imran',
				content: 'Quote sent with and without copper piping.',
				hours: 3,
				messageType: 'quote',
				quote: {
					id: 'q-wr-extra-ac-install-1',
					requestId: 'wr-extra-ac-install',
					requestType: 'work',
					amount: 24480,
					validity: dateOnly(8),
					title: 'Split AC installation — 3 units'
				}
			}
		]
	},
	{
		id: 'chat-extra-modular',
		participants: ['local-customer-sanjay', 'local-expert-kiran'],
		workRequestId: 'wr-extra-modular-kitchen',
		daysAgo: 16,
		messages: [
			{
				sender: 'local-customer-sanjay',
				content: 'We finalized the L-shaped layout. Need the tall unit and quartz counter.',
				hours: 0
			},
			{
				sender: 'local-expert-kiran',
				content: 'The signed contract is attached. I will start the carcass work on Monday.',
				hours: 4,
				attachment: true
			},
			{
				sender: 'local-customer-sanjay',
				content: 'Please confirm the quartz shade before ordering.',
				hours: 6
			},
			{ sender: 'local-expert-kiran', content: 'I will share three samples tomorrow.', hours: 8 }
		]
	},
	{
		id: 'chat-extra-renovation',
		participants: ['local-customer-neha', 'local-expert-suresh'],
		workRequestId: 'wr-extra-bathroom-renovation',
		daysAgo: 20,
		messages: [
			{
				sender: 'local-customer-neha',
				content: 'The demolition is done. Please check the plumbing before tiling starts.',
				hours: 0,
				images: 2
			},
			{
				sender: 'local-expert-suresh',
				content: 'I will replace the old GI lines and redo the drain slope.',
				hours: 3
			},
			{
				sender: 'local-expert-suresh',
				content: 'The concealed piping is complete. Waterproofing is next.',
				hours: 24
			},
			{ sender: 'local-customer-neha', content: 'Please share the progress photos.', hours: 26 }
		]
	},
	{
		id: 'chat-extra-painting-house',
		participants: ['local-customer', 'local-expert-lakshmi'],
		workRequestId: 'wr-extra-house-painting',
		daysAgo: 5,
		messages: [
			{
				sender: 'local-customer',
				content: 'Three quotes are in. Can you compare the exterior paint brands for us?',
				hours: 0
			},
			{
				sender: 'local-expert-lakshmi',
				content:
					'Yes. The Apex Ultima quote has the strongest warranty; the other is a basic exterior emulsion.',
				hours: 2
			},
			{
				sender: 'local-expert-lakshmi',
				content: 'Sharing the brand comparison.',
				hours: 3,
				attachment: true
			},
			{
				sender: 'local-customer',
				content: 'Thanks. Please hold the Saturday start date.',
				hours: 4
			}
		]
	},
	{
		id: 'chat-extra-cement',
		participants: ['local-customer', 'local-supplier-buildmart'],
		materialRequestId: 'mr-extra-ultratech',
		daysAgo: 3,
		messages: [
			{
				sender: 'local-customer',
				content: 'Need 50 bags of UltraTech OPC 53 delivered to HSR Layout by Thursday.',
				hours: 0
			},
			{
				sender: 'local-supplier-buildmart',
				content: 'We can deliver Thursday morning. Quote sent with transport included.',
				hours: 2,
				messageType: 'quote',
				quote: {
					id: 'q-mr-extra-ultratech-2',
					requestId: 'mr-extra-ultratech',
					requestType: 'material',
					amount: 21080,
					validity: dateOnly(7),
					title: 'UltraTech OPC 53 cement — 50 bags'
				}
			},
			{ sender: 'local-customer', content: 'Is the rate inclusive of GST?', hours: 3 },
			{
				sender: 'local-supplier-buildmart',
				content: 'Yes, GST invoice will be provided. We can unload at the site gate.',
				hours: 4
			}
		]
	},
	{
		id: 'chat-extra-paint',
		participants: ['local-customer-priya', 'local-supplier-paintpro'],
		materialRequestId: 'mr-extra-asian-paint',
		daysAgo: 4,
		messages: [
			{
				sender: 'local-customer-priya',
				content: 'Need 30 litres of Apcolite emulsion and 10 litres of primer.',
				hours: 0
			},
			{
				sender: 'local-supplier-paintpro',
				content: 'We have both in stock. Quote sent with delivery.',
				hours: 2,
				messageType: 'quote',
				quote: {
					id: 'q-mr-extra-asian-paint-1',
					requestId: 'mr-extra-asian-paint',
					requestType: 'material',
					amount: 24480,
					validity: dateOnly(9),
					title: 'Asian Paints interior emulsion — 40 L'
				}
			},
			{ sender: 'local-customer-priya', content: 'Can you deliver on Saturday morning?', hours: 4 },
			{ sender: 'local-supplier-paintpro', content: 'Yes, Saturday before 11am works.', hours: 5 }
		]
	},
	{
		id: 'chat-extra-hardware',
		participants: ['local-customer-vikram', 'local-supplier-hardware'],
		materialRequestId: 'mr-extra-hardware',
		daysAgo: 3,
		messages: [
			{
				sender: 'local-customer-vikram',
				content: 'Please quote 12 sets of hinges, handles, and mortise locks.',
				hours: 0
			},
			{
				sender: 'local-supplier-hardware',
				content: 'Do you want SS or brass finish? Brass is 15% more.',
				hours: 1
			},
			{ sender: 'local-customer-vikram', content: 'SS is fine. Send the quote.', hours: 2 },
			{
				sender: 'local-supplier-hardware',
				content: 'Quote sent for SS hardware.',
				hours: 3,
				messageType: 'quote',
				quote: {
					id: 'q-mr-extra-hardware-1',
					requestId: 'mr-extra-hardware',
					requestType: 'material',
					amount: 11280,
					validity: dateOnly(8),
					title: 'Door hardware and hinges — 12 sets'
				}
			}
		]
	},
	{
		id: 'chat-extra-jaquar',
		participants: ['local-customer-arjun', 'local-supplier-sanitary'],
		materialRequestId: 'mr-extra-jaquar',
		daysAgo: 7,
		messages: [
			{
				sender: 'local-customer-arjun',
				content: 'The order is confirmed. Please deliver the Jaquar fittings on Friday.',
				hours: 0
			},
			{
				sender: 'local-supplier-sanitary',
				content: 'Confirmed. Invoice and warranty cards will be included.',
				hours: 3
			},
			{
				sender: 'local-supplier-sanitary',
				content: 'Delivery scheduled for Friday between 10am and 12pm.',
				hours: 6
			}
		]
	},
	{
		id: 'chat-extra-glass',
		participants: ['local-customer-neha', 'local-supplier-glass'],
		materialRequestId: 'mr-extra-glass',
		daysAgo: 8,
		messages: [
			{
				sender: 'local-customer-neha',
				content: 'Can you do 10 mm toughened glass shower partitions with black hinges?',
				hours: 0
			},
			{
				sender: 'local-supplier-glass',
				content: 'Yes. I will measure both bathrooms this week.',
				hours: 2
			},
			{
				sender: 'local-customer-neha',
				content: 'We have paused the bathroom work for now. Will come back next month.',
				hours: 4
			},
			{
				sender: 'local-supplier-glass',
				content: 'No problem. The quote is valid for 30 days.',
				hours: 5
			}
		]
	},
	{
		id: 'chat-extra-safety',
		participants: ['local-customer-arjun', 'local-supplier-hardware'],
		materialRequestId: 'mr-extra-safety',
		daysAgo: 10,
		messages: [
			{
				sender: 'local-customer-arjun',
				content: 'Need six helmets and three harnesses for the rewiring crew.',
				hours: 0
			},
			{
				sender: 'local-supplier-hardware',
				content: 'We have ISI-marked helmets and double-lanyard harnesses.',
				hours: 1
			},
			{
				sender: 'local-customer-arjun',
				content: 'The work is postponed. Closing this for now.',
				hours: 3
			}
		]
	}
];

export const extraChats: any[] = [];
export const extraMessages: Record<string, any[]> = {};

for (const spec of chatSpecs) {
	const messages = spec.messages.map((message, index) => {
		const quote = message.quote;
		const quoteDoc = quote ? extraQuotes.find((candidate) => candidate.id === quote.id) : undefined;
		const messageId = `msg-${spec.id}-${index + 1}`;
		if (quoteDoc) {
			quoteDoc.chatId = spec.id;
			quoteDoc.messageId = messageId;
		}
		return clean({
			id: messageId,
			senderId: message.sender,
			content: message.content,
			timestamp: iso(-spec.daysAgo, message.hours ?? index * 2),
			messageType: message.messageType ?? 'text',
			images:
				message.images !== undefined
					? Array.from({ length: message.images }, (_, imageIndex) =>
							photo(spec.id, imageIndex + 1)
						)
					: undefined,
			attachments: message.attachment
				? [file(spec.id, index === 0 ? 'site-photos.pdf' : 'scope-and-quote.pdf')]
				: undefined,
			quoteId: quote?.id,
			requestId: quote?.requestId ?? quoteDoc?.requestId,
			requestType: quote?.requestType ?? quoteDoc?.requestType,
			quoteAmount: quoteDoc?.amount ?? quote?.amount,
			quoteCurrency: quote ? 'INR' : undefined,
			quoteValidity: quoteDoc?.validityDate ?? quote?.validity,
			quoteTitle: quoteDoc?.title ?? quote?.title
		});
	});

	const last = messages[messages.length - 1];
	extraChats.push(
		clean({
			id: spec.id,
			participants: spec.participants,
			workRequestId: spec.workRequestId,
			materialRequestId: spec.materialRequestId,
			createdAt: iso(-spec.daysAgo),
			updatedAt: last.timestamp,
			lastMessage: {
				id: last.id,
				content: last.content,
				timestamp: last.timestamp,
				senderId: last.senderId
			}
		})
	);
	extraMessages[spec.id] = messages;
}

// --- Agent approvals ------------------------------------------------------

const approval = (
	id: string,
	userId: string,
	action: string,
	status: 'claimed' | 'completed',
	href: string,
	label: string,
	minsAgo: number,
	completedMinsAgo?: number
) => {
	const claimedAt = new Date(Date.now() - minsAgo * 60 * 1000).toISOString();
	const completedAt =
		completedMinsAgo !== undefined
			? new Date(Date.now() - completedMinsAgo * 60 * 1000).toISOString()
			: '';
	return clean({
		id,
		userId,
		action,
		status,
		claimToken: `seed-claim-${id}`,
		claimedAt,
		completedAt,
		href,
		label,
		createdAt: claimedAt,
		updatedAt: completedAt || claimedAt
	});
};

export const extraApprovals = [
	approval(
		'approval-extra-work-painting',
		'local-customer',
		'work_request',
		'completed',
		'/requests/wr-extra-house-painting',
		'View request',
		45,
		43
	),
	approval(
		'approval-extra-quotes-tiles',
		'local-customer-priya',
		'quote',
		'claimed',
		'/requests/wr-extra-bathroom-tiles',
		'Review quotes',
		12
	),
	approval(
		'approval-extra-contract-kitchen',
		'local-customer-sanjay',
		'contract',
		'completed',
		'/contracts/ct-wr-extra-modular-kitchen',
		'Open contract',
		180,
		178
	),
	approval(
		'approval-extra-chat-renovation',
		'local-expert-suresh',
		'chat_message',
		'completed',
		'/chat/chat-extra-renovation',
		'Open chat',
		75,
		73
	),
	approval(
		'approval-extra-quote-ultratech',
		'local-supplier-buildmart',
		'quote',
		'claimed',
		'/requests/mr-extra-ultratech',
		'Review request',
		8
	),
	approval(
		'approval-extra-stale',
		'local-customer',
		'work_request',
		'claimed',
		'/requests/wr-extra-solar',
		'View request',
		180
	),
	approval(
		'approval-extra-contract-flooring',
		'local-customer-vikram',
		'contract',
		'completed',
		'/contracts/ct-wr-extra-flooring',
		'Open contract',
		300,
		298
	),
	approval(
		'approval-extra-quote-paint',
		'local-expert-lakshmi',
		'quote',
		'claimed',
		'/requests/wr-extra-interior-painting',
		'Review quotes',
		30
	)
];
