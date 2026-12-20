export type MobilinkMode = 'rider' | 'captain' | 'admin';

export type VehicleKind = 'bike' | 'car';
export type RideKind = 'bike' | 'car' | 'shared' | 'custom';

export type RideLifecycleStatus =
  | 'REQUESTED'
  | 'MATCHING'
  | 'OFFERED'
  | 'ACCEPTED'
  | 'CAPTAIN_ARRIVING'
  | 'ARRIVED'
  | 'IN_PROGRESS'
  | 'COMPLETED'
  | 'CANCELLED'
  | 'EXPIRED';

export interface GeoPoint {
  lat: number;
  lng: number;
  accuracy?: number;
  heading?: number | null;
  speed?: number | null;
  updatedAt: string;
}

export interface EmergencyContact {
  id: string;
  name: string;
  relation: string;
  phone: string;
}

export interface CaptainDetails {
  vehicleType: VehicleKind;
  registrationNumber: string;
  vehicleModel: string;
  licenceNumber: string;
  seatsAvailable: number;
  preferredLocations: string[];
  workingHours: string;
  maxPickupDistanceKm: number;
  online: boolean;
  verificationStatus: 'pending' | 'verified' | 'rejected';
  earningsToday: number;
  earningsWeek: number;
  earningsMonth: number;
  pendingPayout: number;
  lastLocation?: GeoPoint;
}

export interface TrustStats {
  acceptedRides: number;
  completedRides: number;
  legitimateCancellations: number;
  unjustifiedCancellations: number;
  onTimeEvents: number;
  totalTrackedEvents: number;
  verifiedRatingsSum: number;
  verifiedRatingsCount: number;
  systemDefaultRatingsCount: number;
}

export interface TrustScoreResult {
  total: number; // out of 100
  completionPoints: number; // out of 30
  punctualityPoints: number; // out of 20
  feedbackPoints: number; // out of 50
  verifiedStarAverage: number; // out of 5
  isProvisional: boolean;
  tier: 'Gold Elite' | 'Trusted' | 'Standard' | 'Review Watch';
}

export interface UserAccount {
  id: string;
  fullName: string;
  phone: string;
  avatarUrl: string;
  currentLocation: string;
  currentLat?: number;
  currentLng?: number;
  locationAccuracy?: number;
  locationUpdatedAt?: string;
  locationPermission: boolean;
  notificationPermission: boolean;
  activeMode: MobilinkMode;
  isAdmin?: boolean;
  suspended?: boolean;
  createdAt: string;
  emergencyContacts: EmergencyContact[];
  favouriteCaptainIds: string[];
  captain?: CaptainDetails;
  riderStats: TrustStats;
  captainStats: TrustStats;
  preferredLanguage: string;
}

export interface PublicCaptainProfile {
  id: string;
  fullName: string;
  phone: string;
  avatarUrl: string;
  vehicleType: VehicleKind;
  vehicleModel: string;
  registrationNumber: string;
  seatsAvailable: number;
  preferredLocations: string[];
  workingHours: string;
  maxPickupDistanceKm: number;
  online: boolean;
  verificationStatus: 'pending' | 'verified' | 'rejected';
  pickupDistanceKm: number;
  etaMinutes: number;
  routeCompatibilityPct: number;
  trustScore: TrustScoreResult;
  recentReviews: RideReview[];
  matchScore?: number;
  isNewCaptain?: boolean;
  estimatedFare?: number;
  lastLocation?: GeoPoint;
}

export interface FareBreakdown {
  distanceKm: number;
  baseFirst10KmRate: number;
  beyond10KmRate: number;
  distanceCharge: number;
  vehicleMultiplier: number;
  sharedDiscountPct: number;
  surgeMultiplier: number;
  surgeReasons: string[];
  subtotal: number;
  totalFare: number;
  perPassengerFare: number;
  captainEarnings: number;
  platformFee: number;
}

export interface RideReview {
  id: string;
  rideId: string;
  fromUserId: string;
  fromName: string;
  toUserId: string;
  targetRole: 'captain' | 'rider';
  stars: number;
  behaviour: number;
  punctuality: number;
  communication: number;
  safety: number;
  overall: number;
  comment: string;
  isSystemDefault: boolean;
  createdAt: string;
}

export interface ChatMessage {
  id: string;
  senderId: string;
  senderName: string;
  senderRole: 'rider' | 'captain' | 'system';
  text: string;
  timestamp: string;
}

export interface RouteChangeProposal {
  proposedRouteName: string;
  reason: string;
  newEtaMinutes: number;
  newDistanceKm: number;
  fareDelta: number;
  status: 'pending' | 'accepted' | 'rejected';
  proposedAt: string;
}

export interface RideRecord {
  id: string;
  riderId: string;
  riderName: string;
  riderAvatar: string;
  riderPhone: string;
  riderTrustScore: number;
  riderRating: number;
  captainId?: string;
  captainName?: string;
  captainAvatar?: string;
  captainPhone?: string;
  captainVehicleModel?: string;
  captainPlate?: string;
  captainTrustScore?: number;
  captainRating?: number;
  pickup: string;
  drop: string;
  pickupCoords?: { lat: number; lng: number };
  dropCoords?: { lat: number; lng: number };
  riderLiveLocation?: GeoPoint;
  captainLiveLocation?: GeoPoint;
  locationSharingActive?: boolean;
  liveDistanceKm?: number;
  etaMinutesLive?: number;
  rideOtp?: string;
  vehicleType: VehicleKind;
  rideType: RideKind;
  passengers: number;
  scheduledAt: string;
  distanceKm: number;
  durationMinutes: number;
  trafficLevel: 'light' | 'moderate' | 'heavy';
  weather: 'clear' | 'rain';
  status: RideLifecycleStatus;
  confirmationWindowSeconds: number;
  confirmationDeadlineIso: string;
  rejectedCaptainIds: string[];
  reassignmentCount: number;
  fareBreakdown: FareBreakdown;
  paymentStatus: 'pending' | 'paid' | 'refunded';
  cancellationReason?: string;
  cancellationNote?: string;
  cancelledBy?: 'rider' | 'captain';
  isEmergencyCancellation?: boolean;
  isCustomRouteMatch?: boolean;
  routeLabel?: string;
  routeChange?: RouteChangeProposal;
  messages: ChatMessage[];
  riderReviewed?: boolean;
  captainReviewed?: boolean;
  sosTriggered?: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface SavedRoute {
  id: string;
  userId: string;
  label: string;
  pickup: string;
  drop: string;
  preferredTime: string;
  recurrence: 'daily' | 'weekly' | 'once';
  vehicleType: VehicleKind;
  notifyOnMatch: boolean;
}

export interface MobilinkNotification {
  id: string;
  userId: string;
  title: string;
  body: string;
  category: 'ride' | 'reassign' | 'route' | 'payment' | 'rating' | 'safety' | 'system';
  read: boolean;
  createdAt: string;
}

export interface SafetyComplaint {
  id: string;
  rideId?: string;
  reporterName: string;
  targetName: string;
  category: string;
  description: string;
  status: 'open' | 'reviewing' | 'resolved';
  createdAt: string;
}

export interface PricingConfig {
  first10KmRate: number; // default ₹10/km
  beyond10KmRate: number; // configurable ₹8–₹15/km
  peakHourSurge: number;
  rainSurge: number;
  nightSurge: number;
  heavyTrafficSurge: number;
  platformFeePct: number;
}

export const CANCELLATION_REASONS = [
  'Price is too high',
  'Captain is late',
  'Rider is late',
  'Pickup location is incorrect',
  'Drop location changed',
  'Found another ride',
  'Personal emergency',
  'Vehicle problem',
  'Traffic problem',
  'Other',
] as const;

export const QUICK_MESSAGES = [
  'Please share your pickup PIN.',
  'I am arriving.',
  'Please wait.',
  'I have reached the pickup location.',
  'I am stuck in traffic.',
  'Please share your exact location.',
] as const;

export const LOCATION_DIRECTORY = [
  { name: 'Hitech City Cyber Towers', area: 'Madhapur', lat: 17.4504, lng: 78.3808 },
  { name: 'Gachibowli Financial District', area: 'Gachibowli', lat: 17.4198, lng: 78.3425 },
  { name: 'Banjara Hills Road No. 12', area: 'Banjara Hills', lat: 17.4156, lng: 78.4347 },
  { name: 'Jubilee Hills Check Post', area: 'Jubilee Hills', lat: 17.4292, lng: 78.4094 },
  { name: 'Secunderabad Railway Station', area: 'Secunderabad', lat: 17.4344, lng: 78.5013 },
  { name: 'Madhapur Metro Station', area: 'Madhapur', lat: 17.4483, lng: 78.3915 },
  { name: 'Kondapur Botanical Garden', area: 'Kondapur', lat: 17.4576, lng: 78.3639 },
  { name: 'Osmania University Main Gate', area: 'Tarnaka', lat: 17.4138, lng: 78.5287 },
  { name: 'Begumpet Airport Terminal', area: 'Begumpet', lat: 17.4474, lng: 78.4651 },
  { name: 'Kukatpally JNTU Metro', area: 'Kukatpally', lat: 17.4988, lng: 78.3894 },
  { name: 'Ameerpet Interchange Hub', area: 'Ameerpet', lat: 17.4375, lng: 78.4482 },
  { name: 'Rajiv Gandhi Intl Airport', area: 'Shamshabad', lat: 17.2403, lng: 78.4294 },
] as const;

export const LIFECYCLE_STEPS: RideLifecycleStatus[] = [
  'REQUESTED',
  'MATCHING',
  'OFFERED',
  'ACCEPTED',
  'CAPTAIN_ARRIVING',
  'ARRIVED',
  'IN_PROGRESS',
  'COMPLETED',
];
