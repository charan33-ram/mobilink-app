import fs from 'fs';
import path from 'path';
import type {
  MobilinkNotification,
  PricingConfig,
  RideRecord,
  RideReview,
  SafetyComplaint,
  SavedRoute,
  UserAccount,
} from '../src/types/mobilink.ts';
import {
  calculateSmartFare,
  calculateTrustScore,
  DEFAULT_PRICING_CONFIG,
} from '../src/utils/mobilinkEngine.ts';

const DB_DIR = path.resolve(process.cwd(), 'data');
const DB_FILE = path.join(DB_DIR, 'mobilink-db.json');

export const AVATAR_ARJUN = '/src/assets/images/avatar_driver_arjun_1797675989553.jpg';
export const AVATAR_MAYA = '/src/assets/images/avatar_passenger_maya_1797675989649.jpg';
export const AVATAR_CARLOS = '/src/assets/images/avatar_driver_carlos_1797675991240.jpg';

export interface OtpChallenge {
  phone: string;
  otp: string;
  fullName?: string;
  avatarUrl?: string;
  currentLocation?: string;
  locationPermission?: boolean;
  notificationPermission?: boolean;
  emergencyName?: string;
  emergencyPhone?: string;
  expiresAt: number;
}

export interface MobilinkDatabase {
  users: UserAccount[];
  rides: RideRecord[];
  reviews: RideReview[];
  savedRoutes: SavedRoute[];
  notifications: MobilinkNotification[];
  complaints: SafetyComplaint[];
  pricingConfig: PricingConfig;
  otps: Record<string, OtpChallenge>;
}

function createSeedDatabase(): MobilinkDatabase {
  const now = new Date().toISOString();
  const demoRider: UserAccount = {
    id: 'user-demo',
    fullName: 'Ananya Rao',
    phone: '+91 98765 43210',
    avatarUrl: AVATAR_MAYA,
    currentLocation: 'Hitech City Cyber Towers',
    locationPermission: true,
    notificationPermission: true,
    activeMode: 'rider',
    isAdmin: true,
    createdAt: '2026-10-02T08:00:00.000Z',
    preferredLanguage: 'hi',
    emergencyContacts: [
      { id: 'ec-1', name: 'Vikram Rao', relation: 'Brother', phone: '+91 98480 11223' },
      { id: 'ec-2', name: 'Emergency Desk', relation: 'National Helpline', phone: '112' },
    ],
    favouriteCaptainIds: ['cap-arjun', 'cap-carlos'],
    riderStats: {
      acceptedRides: 28,
      completedRides: 27,
      legitimateCancellations: 1,
      unjustifiedCancellations: 0,
      onTimeEvents: 26,
      totalTrackedEvents: 27,
      verifiedRatingsSum: 129,
      verifiedRatingsCount: 27,
      systemDefaultRatingsCount: 1,
    },
    captainStats: {
      acceptedRides: 12,
      completedRides: 12,
      legitimateCancellations: 0,
      unjustifiedCancellations: 0,
      onTimeEvents: 11,
      totalTrackedEvents: 12,
      verifiedRatingsSum: 57,
      verifiedRatingsCount: 12,
      systemDefaultRatingsCount: 0,
    },
    captain: {
      vehicleType: 'car',
      registrationNumber: 'TS09 ML 8042',
      vehicleModel: 'Hyundai Verna SX (Black)',
      licenceNumber: 'TS09-2019-448912',
      seatsAvailable: 3,
      preferredLocations: ['Hitech City Cyber Towers', 'Gachibowli Financial District'],
      workingHours: '08:00 AM – 08:00 PM',
      maxPickupDistanceKm: 8,
      online: true,
      verificationStatus: 'verified',
      earningsToday: 840,
      earningsWeek: 4620,
      earningsMonth: 18940,
      pendingPayout: 1280,
    },
  };

  const captains: UserAccount[] = [
    {
      id: 'cap-arjun',
      fullName: 'Arjun Nair',
      phone: '+91 98491 22001',
      avatarUrl: AVATAR_ARJUN,
      currentLocation: 'Madhapur Metro Station',
      locationPermission: true,
      notificationPermission: true,
      activeMode: 'captain',
      createdAt: '2026-08-14T06:00:00.000Z',
      preferredLanguage: 'en',
      emergencyContacts: [],
      favouriteCaptainIds: [],
      riderStats: {
        acceptedRides: 6,
        completedRides: 6,
        legitimateCancellations: 0,
        unjustifiedCancellations: 0,
        onTimeEvents: 6,
        totalTrackedEvents: 6,
        verifiedRatingsSum: 29,
        verifiedRatingsCount: 6,
        systemDefaultRatingsCount: 0,
      },
      captainStats: {
        acceptedRides: 112,
        completedRides: 110,
        legitimateCancellations: 2,
        unjustifiedCancellations: 0,
        onTimeEvents: 106,
        totalTrackedEvents: 110,
        verifiedRatingsSum: 534,
        verifiedRatingsCount: 109,
        systemDefaultRatingsCount: 1,
      },
      captain: {
        vehicleType: 'car',
        registrationNumber: 'TS09 EQ 4512',
        vehicleModel: 'Honda City ZX · Obsidian Black',
        licenceNumber: 'TS09-2017-990124',
        seatsAvailable: 4,
        preferredLocations: ['Hitech City Cyber Towers', 'Gachibowli Financial District', 'Banjara Hills Road No. 12'],
        workingHours: '07:30 AM – 09:00 PM',
        maxPickupDistanceKm: 9,
        online: true,
        verificationStatus: 'verified',
        earningsToday: 1480,
        earningsWeek: 7920,
        earningsMonth: 32400,
        pendingPayout: 2150,
      },
    },
    {
      id: 'cap-carlos',
      fullName: 'Karthik Reddy',
      phone: '+91 97012 33004',
      avatarUrl: AVATAR_CARLOS,
      currentLocation: 'Gachibowli Financial District',
      locationPermission: true,
      notificationPermission: true,
      activeMode: 'captain',
      createdAt: '2026-09-01T07:00:00.000Z',
      preferredLanguage: 'te',
      emergencyContacts: [],
      favouriteCaptainIds: [],
      riderStats: {
        acceptedRides: 4,
        completedRides: 4,
        legitimateCancellations: 0,
        unjustifiedCancellations: 0,
        onTimeEvents: 4,
        totalTrackedEvents: 4,
        verifiedRatingsSum: 19,
        verifiedRatingsCount: 4,
        systemDefaultRatingsCount: 0,
      },
      captainStats: {
        acceptedRides: 68,
        completedRides: 66,
        legitimateCancellations: 1,
        unjustifiedCancellations: 1,
        onTimeEvents: 61,
        totalTrackedEvents: 66,
        verifiedRatingsSum: 312,
        verifiedRatingsCount: 65,
        systemDefaultRatingsCount: 1,
      },
      captain: {
        vehicleType: 'car',
        registrationNumber: 'TS07 GH 9021',
        vehicleModel: 'Toyota Hyryder · Metallic Black',
        licenceNumber: 'TS07-2018-551882',
        seatsAvailable: 3,
        preferredLocations: ['Gachibowli Financial District', 'Jubilee Hills Check Post', 'Hitech City Cyber Towers'],
        workingHours: '08:00 AM – 08:30 PM',
        maxPickupDistanceKm: 10,
        online: true,
        verificationStatus: 'verified',
        earningsToday: 960,
        earningsWeek: 5440,
        earningsMonth: 21800,
        pendingPayout: 1420,
      },
    },
    {
      id: 'cap-rohan',
      fullName: 'Rohan Verma',
      phone: '+91 96662 44019',
      avatarUrl: '',
      currentLocation: 'Kondapur Botanical Garden',
      locationPermission: true,
      notificationPermission: true,
      activeMode: 'captain',
      createdAt: '2026-12-10T09:00:00.000Z',
      preferredLanguage: 'hi',
      emergencyContacts: [],
      favouriteCaptainIds: [],
      riderStats: {
        acceptedRides: 2,
        completedRides: 2,
        legitimateCancellations: 0,
        unjustifiedCancellations: 0,
        onTimeEvents: 2,
        totalTrackedEvents: 2,
        verifiedRatingsSum: 9,
        verifiedRatingsCount: 2,
        systemDefaultRatingsCount: 0,
      },
      captainStats: {
        acceptedRides: 2,
        completedRides: 2,
        legitimateCancellations: 0,
        unjustifiedCancellations: 0,
        onTimeEvents: 2,
        totalTrackedEvents: 2,
        verifiedRatingsSum: 9,
        verifiedRatingsCount: 2,
        systemDefaultRatingsCount: 0,
      },
      captain: {
        vehicleType: 'car',
        registrationNumber: 'TS09 KT 3109',
        vehicleModel: 'Maruti Brezza ZXi · Charcoal',
        licenceNumber: 'TS09-2024-771023',
        seatsAvailable: 4,
        preferredLocations: ['Kondapur Botanical Garden', 'Hitech City Cyber Towers'],
        workingHours: '09:00 AM – 07:00 PM',
        maxPickupDistanceKm: 8,
        online: true,
        verificationStatus: 'pending',
        earningsToday: 310,
        earningsWeek: 890,
        earningsMonth: 890,
        pendingPayout: 890,
      },
    },
    {
      id: 'cap-siddharth',
      fullName: 'Siddharth Kulkarni',
      phone: '+91 99123 55088',
      avatarUrl: '',
      currentLocation: 'Hitech City Cyber Towers',
      locationPermission: true,
      notificationPermission: true,
      activeMode: 'captain',
      createdAt: '2026-07-22T06:00:00.000Z',
      preferredLanguage: 'en',
      emergencyContacts: [],
      favouriteCaptainIds: [],
      riderStats: {
        acceptedRides: 8,
        completedRides: 8,
        legitimateCancellations: 0,
        unjustifiedCancellations: 0,
        onTimeEvents: 8,
        totalTrackedEvents: 8,
        verifiedRatingsSum: 39,
        verifiedRatingsCount: 8,
        systemDefaultRatingsCount: 0,
      },
      captainStats: {
        acceptedRides: 84,
        completedRides: 83,
        legitimateCancellations: 1,
        unjustifiedCancellations: 0,
        onTimeEvents: 80,
        totalTrackedEvents: 83,
        verifiedRatingsSum: 404,
        verifiedRatingsCount: 82,
        systemDefaultRatingsCount: 1,
      },
      captain: {
        vehicleType: 'bike',
        registrationNumber: 'TS09 BM 6671',
        vehicleModel: 'Royal Enfield Hunter 350 · Rebel Black',
        licenceNumber: 'TS09-2020-339104',
        seatsAvailable: 1,
        preferredLocations: ['Hitech City Cyber Towers', 'Madhapur Metro Station', 'Ameerpet Interchange Hub'],
        workingHours: '07:00 AM – 10:00 PM',
        maxPickupDistanceKm: 7,
        online: true,
        verificationStatus: 'verified',
        earningsToday: 620,
        earningsWeek: 3580,
        earningsMonth: 14200,
        pendingPayout: 620,
      },
    },
    {
      id: 'cap-meera',
      fullName: 'Meera Iyer',
      phone: '+91 98482 66109',
      avatarUrl: '',
      currentLocation: 'Banjara Hills Road No. 12',
      locationPermission: true,
      notificationPermission: true,
      activeMode: 'captain',
      createdAt: '2026-10-11T08:00:00.000Z',
      preferredLanguage: 'ta',
      emergencyContacts: [],
      favouriteCaptainIds: [],
      riderStats: {
        acceptedRides: 10,
        completedRides: 10,
        legitimateCancellations: 0,
        unjustifiedCancellations: 0,
        onTimeEvents: 9,
        totalTrackedEvents: 10,
        verifiedRatingsSum: 48,
        verifiedRatingsCount: 10,
        systemDefaultRatingsCount: 0,
      },
      captainStats: {
        acceptedRides: 42,
        completedRides: 41,
        legitimateCancellations: 1,
        unjustifiedCancellations: 0,
        onTimeEvents: 39,
        totalTrackedEvents: 41,
        verifiedRatingsSum: 196,
        verifiedRatingsCount: 40,
        systemDefaultRatingsCount: 1,
      },
      captain: {
        vehicleType: 'bike',
        registrationNumber: 'TS09 EV 2084',
        vehicleModel: 'Ather 450X Gen 3 · Stealth Black',
        licenceNumber: 'TS09-2021-884012',
        seatsAvailable: 1,
        preferredLocations: ['Banjara Hills Road No. 12', 'Jubilee Hills Check Post', 'Hitech City Cyber Towers'],
        workingHours: '08:30 AM – 07:30 PM',
        maxPickupDistanceKm: 8,
        online: true,
        verificationStatus: 'verified',
        earningsToday: 490,
        earningsWeek: 2710,
        earningsMonth: 10900,
        pendingPayout: 490,
      },
    },
  ];

  const reviews: RideReview[] = [
    {
      id: 'rev-1',
      rideId: 'ML-9012',
      fromUserId: 'r-ext-1',
      fromName: 'Priya S.',
      toUserId: 'cap-arjun',
      targetRole: 'captain',
      stars: 5,
      behaviour: 5,
      punctuality: 5,
      communication: 5,
      safety: 5,
      overall: 5,
      comment: 'Spotless cabin, reached Cyber Towers 3 minutes early.',
      isSystemDefault: false,
      createdAt: '2026-12-17T09:10:00.000Z',
    },
    {
      id: 'rev-2',
      rideId: 'ML-9004',
      fromUserId: 'r-ext-2',
      fromName: 'Nikhil M.',
      toUserId: 'cap-carlos',
      targetRole: 'captain',
      stars: 5,
      behaviour: 5,
      punctuality: 4,
      communication: 5,
      safety: 5,
      overall: 5,
      comment: 'Smooth highway drive and kept me updated on traffic detour.',
      isSystemDefault: false,
      createdAt: '2026-12-16T18:45:00.000Z',
    },
    {
      id: 'rev-3',
      rideId: 'ML-8995',
      fromUserId: 'r-ext-3',
      fromName: 'Kavya R.',
      toUserId: 'cap-siddharth',
      targetRole: 'captain',
      stars: 5,
      behaviour: 5,
      punctuality: 5,
      communication: 5,
      safety: 5,
      overall: 5,
      comment: 'Provided spare helmet, very safe bike ride through Madhapur.',
      isSystemDefault: false,
      createdAt: '2026-12-15T10:15:00.000Z',
    },
  ];

  const completedFare = calculateSmartFare({
    distanceKm: 11.4,
    vehicleType: 'car',
    rideType: 'shared',
    passengers: 2,
    trafficLevel: 'moderate',
    weather: 'clear',
    hourOfDay: 9,
  });

  const pendingRequestFare = calculateSmartFare({
    distanceKm: 8.6,
    vehicleType: 'car',
    rideType: 'car',
    passengers: 1,
    trafficLevel: 'moderate',
    weather: 'clear',
    hourOfDay: 18,
  });

  const rides: RideRecord[] = [
    {
      id: 'ML-9104',
      riderId: 'r-ext-4',
      riderName: 'Sneha Menon',
      riderAvatar: '',
      riderPhone: '+91 98480 77881',
      riderTrustScore: 91,
      riderRating: 4.8,
      captainId: demoRider.id,
      captainName: demoRider.fullName,
      captainAvatar: demoRider.avatarUrl,
      captainPhone: demoRider.phone,
      captainVehicleModel: demoRider.captain?.vehicleModel,
      captainPlate: demoRider.captain?.registrationNumber,
      captainTrustScore: calculateTrustScore(demoRider.captainStats).total,
      captainRating: 4.75,
      pickup: 'Hitech City Cyber Towers',
      drop: 'Banjara Hills Road No. 12',
      vehicleType: 'car',
      rideType: 'car',
      passengers: 1,
      scheduledAt: 'Today · Now',
      distanceKm: 8.6,
      durationMinutes: 24,
      trafficLevel: 'moderate',
      weather: 'clear',
      status: 'OFFERED',
      rideOtp: '9104',
      confirmationWindowSeconds: 360,
      confirmationDeadlineIso: new Date(Date.now() + 360 * 1000).toISOString(),
      rejectedCaptainIds: [],
      reassignmentCount: 0,
      fareBreakdown: pendingRequestFare,
      paymentStatus: 'pending',
      isCustomRouteMatch: true,
      routeLabel: 'Home to Office',
      messages: [
        {
          id: 'msg-init-1',
          senderId: 'r-ext-4',
          senderName: 'Sneha Menon',
          senderRole: 'rider',
          text: 'Waiting near the Cyber Towers main fountain gate.',
          timestamp: 'Just now',
        },
      ],
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'ML-9048',
      riderId: demoRider.id,
      riderName: demoRider.fullName,
      riderAvatar: demoRider.avatarUrl,
      riderPhone: demoRider.phone,
      riderTrustScore: calculateTrustScore(demoRider.riderStats).total,
      riderRating: 4.78,
      captainId: 'cap-arjun',
      captainName: 'Arjun Nair',
      captainAvatar: AVATAR_ARJUN,
      captainPhone: '+91 98491 22001',
      captainVehicleModel: 'Honda City ZX · Obsidian Black',
      captainPlate: 'TS09 EQ 4512',
      captainTrustScore: calculateTrustScore(captains[0].captainStats).total,
      captainRating: 4.9,
      pickup: 'Hitech City Cyber Towers',
      drop: 'Gachibowli Financial District',
      vehicleType: 'car',
      rideType: 'shared',
      passengers: 2,
      scheduledAt: 'Yesterday · 09:00 AM',
      distanceKm: 11.4,
      durationMinutes: 29,
      trafficLevel: 'moderate',
      weather: 'clear',
      status: 'COMPLETED',
      confirmationWindowSeconds: 300,
      confirmationDeadlineIso: now,
      rejectedCaptainIds: [],
      reassignmentCount: 0,
      fareBreakdown: completedFare,
      paymentStatus: 'paid',
      isCustomRouteMatch: true,
      routeLabel: 'Home to Office',
      messages: [],
      riderReviewed: true,
      captainReviewed: true,
      createdAt: '2026-12-18T03:30:00.000Z',
      updatedAt: '2026-12-18T04:00:00.000Z',
    },
  ];

  const savedRoutes: SavedRoute[] = [
    {
      id: 'rt-1',
      userId: demoRider.id,
      label: 'Home to Office',
      pickup: 'Hitech City Cyber Towers',
      drop: 'Gachibowli Financial District',
      preferredTime: '08:45 AM',
      recurrence: 'daily',
      vehicleType: 'car',
      notifyOnMatch: true,
    },
    {
      id: 'rt-2',
      userId: demoRider.id,
      label: 'College Morning Loop',
      pickup: 'Ameerpet Interchange Hub',
      drop: 'Osmania University Main Gate',
      preferredTime: '09:15 AM',
      recurrence: 'daily',
      vehicleType: 'bike',
      notifyOnMatch: true,
    },
    {
      id: 'rt-3',
      userId: demoRider.id,
      label: 'Office to Home',
      pickup: 'Gachibowli Financial District',
      drop: 'Banjara Hills Road No. 12',
      preferredTime: '06:30 PM',
      recurrence: 'daily',
      vehicleType: 'car',
      notifyOnMatch: false,
    },
  ];

  const notifications: MobilinkNotification[] = [
    {
      id: 'n-1',
      userId: demoRider.id,
      title: 'New Captain Match Ready',
      body: '5 verified Captains are online near Hitech City Cyber Towers with 88+ trust scores.',
      category: 'ride',
      read: false,
      createdAt: now,
    },
    {
      id: 'n-2',
      userId: demoRider.id,
      title: 'Incoming Captain Request · ML-9104',
      body: 'Sneha Menon (Trust 91/100) requested a car ride from Cyber Towers to Banjara Hills.',
      category: 'ride',
      read: false,
      createdAt: now,
    },
    {
      id: 'n-3',
      userId: demoRider.id,
      title: 'Receipt Ready · ML-9048',
      body: `Paid ₹${completedFare.totalFare} for shared commute with Arjun Nair.`,
      category: 'payment',
      read: true,
      createdAt: '2026-12-18T04:05:00.000Z',
    },
  ];

  const complaints: SafetyComplaint[] = [
    {
      id: 'cmp-1',
      rideId: 'ML-8892',
      reporterName: 'Rakesh T.',
      targetName: 'Rohan Verma',
      category: 'Unfair rating dispute',
      description: 'Requested review of a 3-star punctuality rating during heavy Jubilee Hills rain.',
      status: 'open',
      createdAt: '2026-12-17T14:20:00.000Z',
    },
  ];

  return {
    users: [demoRider, ...captains],
    rides,
    reviews,
    savedRoutes,
    notifications,
    complaints,
    pricingConfig: { ...DEFAULT_PRICING_CONFIG },
    otps: {},
  };
}

let cachedDb: MobilinkDatabase | null = null;

export function getDb(): MobilinkDatabase {
  if (cachedDb) return cachedDb;
  try {
    if (fs.existsSync(DB_FILE)) {
      const raw = fs.readFileSync(DB_FILE, 'utf-8');
      cachedDb = JSON.parse(raw) as MobilinkDatabase;
      return cachedDb;
    }
  } catch (err) {
    console.error('Failed reading mobilink DB, recreating seed:', err);
  }
  cachedDb = createSeedDatabase();
  saveDb(cachedDb);
  return cachedDb;
}

export function saveDb(db: MobilinkDatabase): void {
  cachedDb = db;
  try {
    if (!fs.existsSync(DB_DIR)) {
      fs.mkdirSync(DB_DIR, { recursive: true });
    }
    const tmp = `${DB_FILE}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(db, null, 2), 'utf-8');
    fs.renameSync(tmp, DB_FILE);
  } catch (err) {
    console.error('Failed saving mobilink DB:', err);
  }
}

export function pushNotification(
  db: MobilinkDatabase,
  userId: string,
  title: string,
  body: string,
  category: MobilinkNotification['category']
): void {
  db.notifications.unshift({
    id: `n-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    userId,
    title,
    body,
    category,
    read: false,
    createdAt: new Date().toISOString(),
  });
  db.notifications = db.notifications.slice(0, 60);
}
