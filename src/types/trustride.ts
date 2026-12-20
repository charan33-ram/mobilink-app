export type UserRole = 'passenger' | 'driver' | 'admin';

export type VerificationStatus = 'verified' | 'pending' | 'unverified';

export interface VehicleDetails {
  makeModel: string;
  plateNumber: string;
  color: string;
  seatsTotal: number;
  licenseVerified: boolean;
  insuranceVerified: boolean;
}

export interface UserProfile {
  id: string;
  name: string;
  email: string;
  phone: string;
  role: UserRole;
  community: string;
  communityType: 'office' | 'college' | 'hospital';
  verificationStatus: VerificationStatus;
  avatarUrl?: string;
  completedRides: number;
  onTimeRides: number;
  rewardPoints: number;
  streakDays: number;
  referralCode: string;
  referralsVerified: number;
  vehicle?: VehicleDetails;
  preferredLanguage: string;
}

export type CancellationCategory =
  | 'early'
  | 'emergency'
  | 'late'
  | 'no_show';

export interface ReliabilityRecord {
  id: string;
  userId: string;
  userName: string;
  rideId: string;
  routeLabel: string;
  date: string;
  type: 'completed_ontime' | 'completed_late' | CancellationCategory;
  minutesBeforePickup?: number;
  reason: string;
  scoreDelta: number;
  excusedByAppeal?: boolean;
}

export type DisputeStatus = 'pending' | 'approved' | 'rejected';

export interface DisputeAppeal {
  id: string;
  recordId: string;
  userId: string;
  userName: string;
  rideId: string;
  routeLabel: string;
  category: CancellationCategory;
  statement: string;
  evidenceNote: string;
  submittedAt: string;
  status: DisputeStatus;
  adminNote?: string;
}

export interface BackupDriverCandidate {
  id: string;
  name: string;
  community: string;
  isGroupFallback: boolean;
  groupName?: string;
  reliabilityScore: number;
  completedRides: number;
  onTimeRate: number;
  routeOverlapPct: number;
  etaMinutes: number;
  distanceKm: number;
  availableSeats: number;
  timeDeltaMinutes: number;
  vehicleLabel: string;
  plateNumber: string;
  avatarUrl?: string;
  fareEstimate: number;
  matchScore?: number;
  rankReason?: string;
}

export type RideStatus =
  | 'awaiting_confirmation'
  | 'confirmed'
  | 'in_progress'
  | 'cancelled_searching'
  | 'backup_assigned'
  | 'completed';

export interface CommuteRide {
  id: string;
  groupId?: string;
  groupName?: string;
  pickup: string;
  destination: string;
  scheduledTime: string;
  minutesUntilPickup: number;
  driverId: string;
  driverName: string;
  driverScore: number;
  driverVehicle: string;
  driverPlate: string;
  driverAvatar?: string;
  backupDriverId?: string;
  backupDriverName?: string;
  passengersCount: number;
  seatsTotal: number;
  fare: number;
  status: RideStatus;
  passengerConfirmed: boolean;
  driverConfirmed: boolean;
  otpCode: string;
  otpVerified: boolean;
  locationSharingConsent: boolean;
  liveProgressPct: number;
  etaMinutes: number;
  delayMinutes: number;
  pickupConfirmed: boolean;
  dropoffConfirmed: boolean;
  cancellationCategory?: CancellationCategory;
  cancellationReason?: string;
  refundPct?: number;
  rejectedBackupIds: string[];
  aiRiskProbability?: number;
  aiRiskSummary?: string;
  aiRiskFactors?: string[];
  aiRiskRecommendation?: string;
  historicalLateCount: number;
  historicalCancelCount: number;
  weatherCondition: 'clear' | 'rain' | 'heavy_traffic';
}

export interface GroupMember {
  id: string;
  name: string;
  role: 'primary_driver' | 'backup_driver' | 'passenger';
  confirmed: boolean;
  reliabilityScore: number;
}

export interface CommuteGroup {
  id: string;
  name: string;
  organization: string;
  type: 'office' | 'college' | 'hospital';
  corridor: string;
  schedule: string;
  cadence: 'daily' | 'weekly';
  primaryDriverName: string;
  primaryDriverScore: number;
  backupDriverName: string;
  backupDriverScore: number;
  primaryAvailable: boolean;
  backupAvailable: boolean;
  externalFallbackTriggered: boolean;
  members: GroupMember[];
  lastAlert?: string;
}

export interface EmergencyContact {
  id: string;
  name: string;
  relation: string;
  phone: string;
  autoNotifyOnSos: boolean;
}

export interface SafetyReport {
  id: string;
  rideId: string;
  category: 'no_show' | 'late_arrival' | 'unsafe_driving' | 'route_deviation' | 'billing' | 'other';
  description: string;
  submittedAt: string;
  status: 'open' | 'reviewing' | 'resolved';
}

export interface PendingVerificationItem {
  id: string;
  userName: string;
  role: UserRole;
  community: string;
  documentType: string;
  submittedAt: string;
  status: VerificationStatus;
}

export interface LeaderboardEntry {
  id: string;
  name: string;
  role: 'Driver' | 'Passenger';
  community: string;
  period: 'weekly' | 'monthly';
  reliabilityScore: number;
  onTimeRate: number;
  points: number;
  badge: string;
}

export interface LanguageOption {
  code: string;
  label: string;
  nativeLabel: string;
}

export type AppView =
  | 'overview'
  | 'backups'
  | 'groups'
  | 'reliability'
  | 'safety'
  | 'rewards'
  | 'admin';

export interface TrustRideState {
  currentUser: UserProfile;
  rides: CommuteRide[];
  backupCandidates: BackupDriverCandidate[];
  groups: CommuteGroup[];
  records: ReliabilityRecord[];
  disputes: DisputeAppeal[];
  emergencyContacts: EmergencyContact[];
  safetyReports: SafetyReport[];
  pendingVerifications: PendingVerificationItem[];
  leaderboard: LeaderboardEntry[];
  preselectedBackupIds: string[];
  stats: {
    backupsMatchedCount: number;
    avgRecoverySeconds: number;
  };
  sosActive: boolean;
  sosRideId?: string;
}
