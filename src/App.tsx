/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { motion, AnimatePresence, MotionConfig } from 'framer-motion';
import { APIProvider } from '@vis.gl/react-google-maps';
import {
  Compass,
  CarFront,
  Languages,
  History,
  ShieldCheck,
  Bell,
  LogOut,
  X,
  CheckCheck,
  ArrowLeftRight,
} from 'lucide-react';
import type {
  EmergencyContact,
  GeoPoint,
  MobilinkMode,
  MobilinkNotification,
  PricingConfig,
  PublicCaptainProfile,
  RideRecord,
  SavedRoute,
  TrustScoreResult,
  UserAccount,
} from './types/mobilink';
import { apiRequest, getAuthToken, setAuthToken } from './utils/api';
import { isActiveTrackingStatus } from './utils/liveLocation';
import {
  buildPortalUrl,
  getPortalMeta,
  resolvePortalFromSearch,
  type AppPortal,
} from './utils/portal';
import { useBrowserGeolocation } from './hooks/useBrowserGeolocation';
import { PortalChooser } from './components/PortalChooser';
import { AuthScreen } from './components/AuthScreen';
import { RiderDashboard } from './components/RiderDashboard';
import { CaptainDashboard } from './components/CaptainDashboard';
import { LiveTranslatePanel } from './components/LiveTranslatePanel';
import { AdminMobilinkView } from './components/AdminMobilinkView';
import { ProfileHistoryView } from './components/ProfileHistoryView';
import { Avatar } from './components/Avatar';
import { AmbientBackdrop, EASE_LUXURY, SPRING_SNAPPY } from './components/MotionPrimitives';

type WorkspaceTab = 'home' | 'translate' | 'history' | 'admin';

type HydratedUser = UserAccount & {
  riderTrust?: TrustScoreResult;
  captainTrust?: TrustScoreResult;
};

const MAPS_API_KEY = (import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string | undefined)?.trim() || '';
const MAPS_CONFIGURED = Boolean(MAPS_API_KEY);

export default function App() {
  const [user, setUser] = useState<HydratedUser | null>(null);
  const [rides, setRides] = useState<RideRecord[]>([]);
  const [captains, setCaptains] = useState<PublicCaptainProfile[]>([]);
  const [savedRoutes, setSavedRoutes] = useState<SavedRoute[]>([]);
  const [pricingConfig, setPricingConfig] = useState<PricingConfig | undefined>(undefined);
  const [notifications, setNotifications] = useState<MobilinkNotification[]>([]);
  const [portal, setPortal] = useState<AppPortal | null>(() =>
    typeof window !== 'undefined' ? resolvePortalFromSearch(window.location.search) : null
  );
  const [activeTab, setActiveTab] = useState<WorkspaceTab>('home');
  const [bootstrapping, setBootstrapping] = useState(true);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [mapsQuotaExceeded, setMapsQuotaExceeded] = useState(false);
  const [wsStatus, setWsStatus] = useState<'connected' | 'connecting' | 'disconnected'>('disconnected');

  const wsRef = useRef<WebSocket | null>(null);
  const geo = useBrowserGeolocation();

  useEffect(() => {
    const onQuotaExceeded = () => setMapsQuotaExceeded(true);
    window.addEventListener('gmp-quota-exceeded', onQuotaExceeded);
    return () => window.removeEventListener('gmp-quota-exceeded', onQuotaExceeded);
  }, []);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    window.setTimeout(() => {
      setToast((prev) => (prev === msg ? null : prev));
    }, 4200);
  }, []);

  const loadBootstrap = async () => {
    const data = await apiRequest<{
      user: HydratedUser;
      rides: RideRecord[];
      captains?: PublicCaptainProfile[];
      pricingConfig?: PricingConfig;
      savedRoutes: SavedRoute[];
      notifications: MobilinkNotification[];
    }>('/api/bootstrap');
    setUser(data.user);
    setRides(data.rides);
    if (data.captains) setCaptains(data.captains);
    if (data.pricingConfig) setPricingConfig(data.pricingConfig);
    setSavedRoutes(data.savedRoutes);
    setNotifications(data.notifications);
    return data.user;
  };

  const updatePortalUrl = (nextPortal: AppPortal | null) => {
    if (typeof window === 'undefined') return;
    const nextUrl = buildPortalUrl(window.location.pathname, window.location.search, nextPortal);
    window.history.replaceState(null, '', nextUrl);
  };

  const syncServerMode = async (mode: AppPortal) => {
    try {
      const res = await apiRequest<{ user: HydratedUser }>('/api/auth/switch-role', {
        method: 'POST',
        body: JSON.stringify({ mode }),
      });
      setUser(res.user);
    } catch {
      // Keep client portal active even if background sync fails
    }
  };

  useEffect(() => {
    const init = async () => {
      try {
        const params = new URLSearchParams(window.location.search);
        const urlPortal = resolvePortalFromSearch(window.location.search);
        const existingToken = getAuthToken();

        if (params.get('autostart') === '1') {
          const demo = await apiRequest<{ token: string }>('/api/auth/demo', { method: 'POST' });
          setAuthToken(demo.token);
          await loadBootstrap();
          const chosen = urlPortal ?? 'rider';
          setPortal(chosen);
          updatePortalUrl(chosen);
          setActiveTab('home');
          await syncServerMode(chosen);
        } else if (existingToken) {
          await loadBootstrap();
          if (urlPortal) {
            setPortal(urlPortal);
            setActiveTab('home');
            await syncServerMode(urlPortal);
          } else {
            // Stay on PortalChooser so Rider and Captain remain clearly separated
            setPortal(null);
          }
        }
      } catch {
        setAuthToken(null);
      } finally {
        setBootstrapping(false);
      }
    };
    init();
  }, []);

  const handleSelectPortal = async (nextPortal: AppPortal) => {
    setPortal(nextPortal);
    setActiveTab('home');
    updatePortalUrl(nextPortal);
    if (user) {
      await syncServerMode(nextPortal);
      showToast(`Opened ${getPortalMeta(nextPortal).appName}.`);
    }
  };

  const handleLeavePortal = () => {
    setPortal(null);
    setActiveTab('home');
    setNotificationsOpen(false);
    updatePortalUrl(null);
  };

  const handleAuthenticated = async (authedUser: UserAccount, mode: MobilinkMode) => {
    const resolved: AppPortal = mode === 'captain' ? 'captain' : 'rider';
    setUser(authedUser);
    setPortal(resolved);
    setActiveTab('home');
    updatePortalUrl(resolved);
    try {
      await loadBootstrap();
    } catch {
      // keep authenticated state
    }
    showToast(`Welcome to ${getPortalMeta(resolved).appName}, ${authedUser.fullName}.`);
  };

  // Authenticated real-time WebSocket for live ride location updates
  useEffect(() => {
    if (!user) {
      if (wsRef.current) {
        wsRef.current.close();
        wsRef.current = null;
      }
      setWsStatus('disconnected');
      return;
    }

    const token = getAuthToken();
    if (!token) {
      setWsStatus('disconnected');
      return;
    }

    let closedByUs = false;
    let reconnectTimer: number | null = null;

    const connect = () => {
      if (closedByUs) return;
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      setWsStatus('connecting');
      const socket = new WebSocket(`${protocol}//${window.location.host}/ws/live-location?token=${encodeURIComponent(token)}`);
      wsRef.current = socket;

      socket.onopen = () => {
        if (!closedByUs) setWsStatus('connected');
      };

      socket.onmessage = (event) => {
        try {
          const msg = JSON.parse(event.data);
          if (msg.type === 'ride_location' && msg.rideId && msg.point) {
            setRides((prev) =>
              prev.map((r) => {
                if (r.id !== msg.rideId) return r;
                return {
                  ...r,
                  ...(msg.role === 'captain' ? { captainLiveLocation: msg.point } : { riderLiveLocation: msg.point }),
                  locationSharingActive: Boolean(msg.locationSharingActive),
                  liveDistanceKm: typeof msg.liveDistanceKm === 'number' ? msg.liveDistanceKm : r.liveDistanceKm,
                  etaMinutesLive: typeof msg.etaMinutesLive === 'number' ? msg.etaMinutesLive : r.etaMinutesLive,
                  updatedAt: msg.updatedAt || r.updatedAt,
                };
              })
            );
          } else if (msg.type === 'location_stopped' && msg.rideId) {
            setRides((prev) =>
              prev.map((r) =>
                r.id === msg.rideId
                  ? { ...r, locationSharingActive: false, status: msg.status || r.status }
                  : r
              )
            );
          }
        } catch {
          // ignore malformed WS frame
        }
      };

      socket.onclose = () => {
        if (wsRef.current === socket) wsRef.current = null;
        if (!closedByUs) {
          setWsStatus('disconnected');
          reconnectTimer = window.setTimeout(connect, 4000);
        }
      };

      socket.onerror = () => {
        if (!closedByUs) setWsStatus('disconnected');
      };
    };

    connect();

    return () => {
      closedByUs = true;
      if (reconnectTimer !== null) window.clearTimeout(reconnectTimer);
      if (wsRef.current) {
        wsRef.current.close();
        wsRef.current = null;
      }
      setWsStatus('disconnected');
    };
  }, [user?.id]);

  const handleSignOut = () => {
    geo.stopWatching();
    if (wsRef.current) {
      wsRef.current.close();
      wsRef.current = null;
    }
    setWsStatus('disconnected');
    setAuthToken(null);
    setUser(null);
    setRides([]);
    setCaptains([]);
    setSavedRoutes([]);
    setNotifications([]);
    setNotificationsOpen(false);
    setPortal(null);
    updatePortalUrl(null);
  };

  const handleSaveMyLocation = useCallback(async (point: GeoPoint, label?: string) => {
    try {
      const res = await apiRequest<{ user: HydratedUser }>('/api/location/me', {
        method: 'POST',
        body: JSON.stringify({ ...point, ...(label ? { currentLocation: label } : {}) }),
      });
      setUser(res.user);
    } catch {
      // Keep local GPS position even if background save fails
    }
  }, []);

  const handlePushRideLocation = useCallback(async (rideId: string, role: 'rider' | 'captain', point: GeoPoint) => {
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ type: 'location_update', rideId, role, location: point }));
    }
    try {
      const res = await apiRequest<{ ride: RideRecord }>(`/api/rides/${rideId}/location`, {
        method: 'POST',
        body: JSON.stringify({ ...point, role }),
      });
      replaceRide(res.ride);
    } catch {
      // WS/UI already reflects local position
    }
  }, []);

  const handleStopRideLocation = useCallback(async (rideId: string) => {
    geo.stopWatching();
    try {
      const res = await apiRequest<{ ride: RideRecord }>(`/api/rides/${rideId}/location/stop`, {
        method: 'POST',
      });
      replaceRide(res.ride);
      showToast('Live location sharing stopped.');
    } catch {
      showToast('Stopped local GPS sharing.');
    }
  }, [geo, showToast]);

  const replaceRide = (updated: RideRecord) => {
    setRides((prev) => {
      const idx = prev.findIndex((r) => r.id === updated.id);
      if (idx === -1) return [updated, ...prev];
      const next = [...prev];
      next[idx] = updated;
      return next;
    });
  };

  const activeRideHandlers = {
    onAdvanceStatus: async (rideId: string, nextStatus: RideRecord['status'], rideOtp?: string) => {
      const res = await apiRequest<{ ride: RideRecord; user?: HydratedUser }>(`/api/rides/${rideId}/status`, {
        method: 'POST',
        body: JSON.stringify({
          status: nextStatus,
          ...(typeof rideOtp === 'string' && rideOtp.trim() ? { rideOtp: rideOtp.trim() } : {}),
        }),
      });
      replaceRide(res.ride);
      if (res.user) setUser(res.user);
      if (!isActiveTrackingStatus(nextStatus)) {
        geo.stopWatching();
      }
      showToast(
        nextStatus === 'IN_PROGRESS' && rideOtp
          ? `PIN verified · Ride ${rideId} started!`
          : `Ride ${rideId} updated to ${nextStatus.replace(/_/g, ' ')}.`
      );
      await loadBootstrap();
    },
    onCancelRide: async (rideId: string, reason: string, note: string, cancelledBy: 'rider' | 'captain') => {
      const res = await apiRequest<{
        ride: RideRecord;
        reassigned?: boolean;
        replacement?: { fullName: string; etaMinutes: number };
      }>(`/api/rides/${rideId}/cancel`, {
        method: 'POST',
        body: JSON.stringify({ reason, note, cancelledBy }),
      });
      replaceRide(res.ride);
      await loadBootstrap();
      if (res.reassigned && res.replacement) {
        showToast(
          `Captain cancelled (${reason}). Automatically reassigned to ${res.replacement.fullName} (${res.replacement.etaMinutes} min ETA).`
        );
      } else {
        showToast(`Ride ${rideId} cancelled (${reason}).`);
      }
    },
    onSendMessage: async (rideId: string, text: string) => {
      const res = await apiRequest<{ ride: RideRecord }>(`/api/rides/${rideId}/message`, {
        method: 'POST',
        body: JSON.stringify({ text }),
      });
      replaceRide(res.ride);
    },
    onProposeRouteChange: async (
      rideId: string,
      payload: { proposedRouteName: string; reason: string; newEtaMinutes: number; fareDelta: number }
    ) => {
      const res = await apiRequest<{ ride: RideRecord }>(`/api/rides/${rideId}/route-change`, {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      replaceRide(res.ride);
      await loadBootstrap();
      showToast(`Route change proposed: ${payload.proposedRouteName}.`);
    },
    onRespondRouteChange: async (rideId: string, decision: 'accepted' | 'rejected') => {
      const res = await apiRequest<{ ride: RideRecord }>(`/api/rides/${rideId}/route-change/respond`, {
        method: 'POST',
        body: JSON.stringify({ decision }),
      });
      replaceRide(res.ride);
      showToast(decision === 'accepted' ? 'Route change accepted.' : 'Kept original route.');
    },
    onSubmitRating: async (
      rideId: string,
      payload: {
        targetRole: 'captain' | 'rider';
        stars: number;
        behaviour: number;
        punctuality: number;
        communication: number;
        safety: number;
        overall: number;
        comment: string;
        isSystemDefault?: boolean;
      }
    ) => {
      const res = await apiRequest<{ ride: RideRecord; user?: HydratedUser }>(`/api/rides/${rideId}/rate`, {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      replaceRide(res.ride);
      if (res.user) setUser(res.user);
      showToast(payload.isSystemDefault ? 'Neutral 5★ system default applied.' : 'Verified rating submitted.');
    },
    onTriggerSos: async (rideId: string, location?: GeoPoint | null) => {
      const res = await apiRequest<{ ride?: RideRecord }>(`/api/rides/${rideId}/sos`, {
        method: 'POST',
        body: JSON.stringify({ location: location ?? geo.position ?? undefined }),
      });
      if (res.ride) replaceRide(res.ride);
      await loadBootstrap();
      showToast(
        location || geo.position
          ? 'SOS alert dispatched with your live GPS coordinates.'
          : 'SOS alert dispatched to your emergency contacts.'
      );
    },
    onReportSuspicious: async (rideId: string, description: string) => {
      await apiRequest('/api/complaints', {
        method: 'POST',
        body: JSON.stringify({
          rideId,
          targetName: rides.find((r) => r.id === rideId)?.captainName || 'Ride Safety',
          category: 'Suspicious Activity',
          description,
        }),
      });
      showToast('Safety complaint logged for Admin review.');
    },
    onShareLocationUpdate: handlePushRideLocation,
    onStopLocationSharing: handleStopRideLocation,
    onSaveMyLocation: handleSaveMyLocation,
  };

  const handleSaveRoute = async (route: Omit<SavedRoute, 'id' | 'userId'>) => {
    const res = await apiRequest<{ route: SavedRoute }>('/api/routes', {
      method: 'POST',
      body: JSON.stringify(route),
    });
    setSavedRoutes((prev) => [res.route, ...prev]);
    showToast(`Saved custom route: ${res.route.label}`);
  };

  const handleDeleteRoute = async (routeId: string) => {
    await apiRequest(`/api/routes/${routeId}`, { method: 'DELETE' });
    setSavedRoutes((prev) => prev.filter((r) => r.id !== routeId));
    showToast('Saved route removed.');
  };

  const handleUpdateProfile = async (payload: {
    fullName: string;
    currentLocation: string;
    emergencyContacts: EmergencyContact[];
  }) => {
    const res = await apiRequest<{ user: HydratedUser }>('/api/auth/profile', {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
    setUser(res.user);
    showToast('Profile and emergency contacts saved.');
  };

  const handleMarkNotificationsRead = async () => {
    try {
      await apiRequest('/api/notifications/read', { method: 'POST' });
      setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
      showToast('All notifications marked read.');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to mark notifications read.');
    }
  };

  const handleChangePreferredLang = async (langCode: string) => {
    try {
      const res = await apiRequest<{ user: HydratedUser }>('/api/auth/profile', {
        method: 'PUT',
        body: JSON.stringify({ preferredLanguage: langCode }),
      });
      setUser(res.user);
    } catch {
      // ignore transient preference error
    }
  };

  if (bootstrapping) {
    return (
      <div className="min-h-screen bg-[#09090B] text-[#F5F2EB] relative flex items-center justify-center overflow-hidden">
        <AmbientBackdrop />
        <motion.div
          initial={{ opacity: 0, scale: 0.94 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ duration: 0.45, ease: EASE_LUXURY }}
          className="relative z-10 text-center space-y-4"
        >
          <div className="relative mx-auto w-14 h-14 flex items-center justify-center">
            <span className="absolute inset-0 rounded-2xl border border-[#D4AF37]/40 animate-radar-ripple" />
            <span className="w-12 h-12 rounded-2xl bg-gradient-to-br from-[#F0CE68] to-[#D4AF37] text-[#09090B] font-display font-extrabold text-xl flex items-center justify-center shadow-xl">
              M
            </span>
          </div>
          <div className="font-display text-2xl font-extrabold gold-gradient-text tracking-tight">MOBILINK</div>
          <div className="mx-auto w-36 h-1 rounded-full bg-[#1C1C24] overflow-hidden">
            <div className="h-full w-1/2 rounded-full bg-gradient-to-r from-[#D4AF37] to-[#F0CE68] animate-shimmer-bar" />
          </div>
          <p className="text-xs text-[#A1A1AA]">Initializing live mobility workspace…</p>
        </motion.div>
      </div>
    );
  }

  if (!portal) {
    return (
      <MotionConfig reducedMotion="user">
        <PortalChooser
          user={user}
          onSelectPortal={(p) => void handleSelectPortal(p)}
          onSignOut={user ? handleSignOut : undefined}
        />
      </MotionConfig>
    );
  }

  if (!user) {
    return (
      <MotionConfig reducedMotion="user">
        <AuthScreen
          selectedPortal={portal}
          onAuthenticated={handleAuthenticated}
          onBackToPortals={handleLeavePortal}
        />
      </MotionConfig>
    );
  }

  const isCaptainPortal = portal === 'captain';
  const portalMeta = getPortalMeta(portal);
  const unreadCount = notifications.filter((n) => !n.read).length;

  const navItems: { id: WorkspaceTab; label: string; shortLabel: string; icon: React.ComponentType<{ className?: string }> }[] = [
    {
      id: 'home',
      label: portalMeta.primaryNavLabel,
      shortLabel: portalMeta.primaryShortLabel,
      icon: isCaptainPortal ? CarFront : Compass,
    },
    { id: 'translate', label: 'Live Translate', shortLabel: 'Translate', icon: Languages },
    {
      id: 'history',
      label: portalMeta.historyNavLabel,
      shortLabel: portalMeta.historyShortLabel,
      icon: History,
    },
    ...(user.isAdmin ? [{ id: 'admin' as const, label: 'Admin Console', shortLabel: 'Admin', icon: ShieldCheck }] : []),
  ];

  const pageTitleMap: Record<WorkspaceTab, { title: string; subtitle: string }> = {
    home: isCaptainPortal
      ? {
          title: 'Captain Dashboard',
          subtitle: 'Manage availability, incoming ride requests, and live ₹ earnings.',
        }
      : {
          title: 'Rider Dashboard',
          subtitle: 'Book bike, car, or shared commutes with live GPS pickup and movable drop pin.',
        },
    translate: {
      title: 'Live Speech-to-Speech',
      subtitle: 'Real-time voice translation between Riders and Captains.',
    },
    history: {
      title: portalMeta.historyPageTitle,
      subtitle: portalMeta.historyPageSubtitle,
    },
    admin: {
      title: 'Admin Console',
      subtitle: 'Verify vehicles, tune surge pricing, and resolve safety disputes.',
    },
  };

  const quotaBanner = mapsQuotaExceeded ? (
    <div className="bg-amber-50 border-b border-amber-200 text-amber-900 px-4 py-2.5 text-xs md:text-sm text-center sticky top-0 z-50 shadow-sm">
      <span>
        Google Maps Platform quota reached. If you are the app owner, visit{' '}
        <a
          href="https://developers.google.com/maps/ai/ai-studio?utm_campaign=gmp_mcp_codeassist_v1_aistudio#quota_exceeded_errors"
          target="_blank"
          rel="noopener noreferrer"
          className="underline font-semibold text-amber-950 hover:text-amber-800"
        >
          maps developer site
        </a>{' '}
        for instructions to update your account.
      </span>
    </div>
  ) : null;

  const appShell = (
    <MotionConfig reducedMotion="user">
      {quotaBanner}
      <div className="relative min-h-screen bg-[#09090B] text-[#F5F2EB] flex overflow-x-clip">
        <AmbientBackdrop />
        {/* Desktop Sidebar (Scoped strictly to either Rider App or Captain App) */}
        <aside className="relative z-20 hidden lg:flex lg:flex-col w-64 shrink-0 border-r border-[#27272E] bg-[#0D0D11]/95 backdrop-blur-md sticky top-0 h-screen">
          <div className="px-6 h-16 flex items-center justify-between gap-2 border-b border-[#27272E]">
            <span className="font-display text-xl font-extrabold tracking-tight gold-gradient-text">
              MOBILINK
            </span>
            <span
              className={`font-mono text-[10px] font-bold tracking-widest uppercase px-2 py-0.5 rounded-md border ${
                isCaptainPortal
                  ? 'bg-[#052E16]/85 border-[#22C55E]/60 text-[#4ADE80]'
                  : 'bg-[#1D1708]/85 border-[#D4AF37]/60 text-[#F0CE68]'
              }`}
            >
              {portalMeta.badge}
            </span>
          </div>

          <nav aria-label={`${portalMeta.appName} navigation`} className="flex-1 px-3 py-5 space-y-1">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  className={`relative w-full h-11 px-3.5 rounded-xl text-sm font-medium flex items-center gap-3 transition-colors ${
                    active
                      ? (isCaptainPortal ? 'text-[#052E16]' : 'text-[#0B0B0D]')
                      : 'text-[#A1A1AA] hover:text-[#F5F2EB] hover:bg-[#16161C]'
                  }`}
                >
                  {active && (
                    <motion.span
                      layoutId="sidebarPortalActive"
                      className={`absolute inset-0 rounded-xl ${
                        isCaptainPortal
                          ? 'bg-gradient-to-r from-[#4ADE80] to-[#22C55E]'
                          : 'bg-gradient-to-r from-[#F0CE68] to-[#D4AF37]'
                      }`}
                      transition={{ type: 'spring', stiffness: 400, damping: 32 }}
                    />
                  )}
                  <motion.span
                    className="relative z-10 shrink-0 inline-flex"
                    animate={active ? { scale: [1, 1.18, 1] } : { scale: 1 }}
                    transition={{ duration: 0.3 }}
                  >
                    <Icon className="w-4 h-4" aria-hidden="true" />
                  </motion.span>
                  <span className="relative z-10 truncate">{item.label}</span>
                </button>
              );
            })}
          </nav>

          {/* Bottom Account & Portal Switcher Bar */}
          <div className="p-4 border-t border-[#27272E] space-y-2.5">
            <div className="flex items-center gap-3 pb-1">
              <Avatar src={user.avatarUrl} name={user.fullName} size="sm" />
              <div className="min-w-0">
                <div className="text-xs font-semibold text-[#F5F2EB] truncate">{user.fullName}</div>
                <div className={`text-[11px] font-mono tabular-nums ${isCaptainPortal ? 'text-[#4ADE80]' : 'text-[#F0CE68]'}`}>
                  {isCaptainPortal
                    ? `Captain Trust ${user.captainTrust?.total ?? 88}/100`
                    : `Rider Trust ${user.riderTrust?.total ?? 88}/100`}
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={handleLeavePortal}
              className="w-full h-9 rounded-xl btn-obsidian-gloss text-xs inline-flex items-center justify-center gap-1.5 text-[#D4D4D8] hover:text-[#F5F2EB]"
            >
              <ArrowLeftRight className={`w-3.5 h-3.5 ${isCaptainPortal ? 'text-[#F0CE68]' : 'text-[#4ADE80]'}`} aria-hidden="true" />
              Switch App ({isCaptainPortal ? 'Rider' : 'Captain'})
            </button>
            <button
              type="button"
              onClick={handleSignOut}
              className="w-full h-9 rounded-xl btn-obsidian-gloss text-xs inline-flex items-center justify-center gap-1.5 text-[#A1A1AA] hover:text-[#F5F2EB]"
            >
              <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
              Sign Out
            </button>
          </div>
        </aside>

        {/* Main Content Column */}
        <div className="flex-1 min-w-0 flex flex-col">
          {/* Top Bar */}
          <header className="sticky top-0 z-30 h-16 px-4 sm:px-6 border-b border-[#27272E] bg-[#0B0B0E]/90 backdrop-blur-md flex items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="flex items-center gap-2 lg:hidden">
                <span className="font-display text-base font-extrabold gold-gradient-text">MOBILINK</span>
                <span
                  className={`font-mono text-[10px] font-bold tracking-wider uppercase px-1.5 py-0.5 rounded border ${
                    isCaptainPortal
                      ? 'bg-[#052E16]/85 border-[#22C55E]/60 text-[#4ADE80]'
                      : 'bg-[#1D1708]/85 border-[#D4AF37]/60 text-[#F0CE68]'
                  }`}
                >
                  {portalMeta.badge}
                </span>
              </div>
              <div className="hidden lg:block min-w-0">
                <h1 className="text-base font-semibold text-[#F5F2EB] truncate">{pageTitleMap[activeTab].title}</h1>
                <p className="text-xs text-[#A1A1AA] truncate">{pageTitleMap[activeTab].subtitle}</p>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={handleLeavePortal}
                aria-label="Switch Rider or Captain app"
                title="Switch App"
                className="lg:hidden h-9 px-2.5 rounded-xl btn-obsidian-gloss inline-flex items-center gap-1 text-[11px] font-medium text-[#D4D4D8]"
              >
                <ArrowLeftRight className={`w-3.5 h-3.5 ${isCaptainPortal ? 'text-[#F0CE68]' : 'text-[#4ADE80]'}`} aria-hidden="true" />
                <span>{isCaptainPortal ? 'Rider' : 'Captain'}</span>
              </button>

              <motion.button
                type="button"
                whileHover={{ scale: 1.06 }}
                whileTap={{ scale: 0.92 }}
                onClick={() => setNotificationsOpen(true)}
                aria-label="Open notifications"
                className="relative h-9 w-9 rounded-xl btn-obsidian-gloss inline-flex items-center justify-center"
              >
                <Bell className={`w-4 h-4 ${isCaptainPortal ? 'text-[#4ADE80]' : 'text-[#F0CE68]'}`} aria-hidden="true" />
                {unreadCount > 0 && (
                  <motion.span
                    key={unreadCount}
                    initial={{ scale: 0.5 }}
                    animate={{ scale: 1 }}
                    transition={SPRING_SNAPPY}
                    className={`absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full text-[10px] font-bold font-mono inline-flex items-center justify-center tabular-nums ${
                      isCaptainPortal ? 'bg-[#22C55E] text-[#052E16]' : 'bg-[#D4AF37] text-[#09090B]'
                    }`}
                  >
                    {unreadCount}
                  </motion.span>
                )}
              </motion.button>

              <button
                type="button"
                onClick={handleSignOut}
                aria-label="Sign out"
                className="lg:hidden h-9 w-9 rounded-xl btn-obsidian-gloss inline-flex items-center justify-center text-[#A1A1AA]"
              >
                <LogOut className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
          </header>

          {/* Animated Workspace Body */}
          <main className="flex-1 px-4 sm:px-6 lg:px-8 py-6 pb-24 lg:pb-10 max-w-6xl w-full mx-auto">
            <AnimatePresence mode="wait">
              {activeTab === 'home' && portal === 'rider' && (
                <motion.div
                  key="rider-home"
                  initial={{ opacity: 0, y: 12 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -10 }}
                  transition={{ duration: 0.25 }}
                >
                  <RiderDashboard
                    user={user}
                    rides={rides}
                    captains={captains}
                    savedRoutes={savedRoutes}
                    pricingConfig={pricingConfig}
                    mapsApiKeyConfigured={MAPS_CONFIGURED}
                    wsStatus={wsStatus}
                    geo={geo}
                    onSaveMyLocation={handleSaveMyLocation}
                    onRefreshBootstrap={async () => {
                      await loadBootstrap();
                    }}
                    onRideCreated={async (ride) => {
                      replaceRide(ride);
                      await loadBootstrap();
                    }}
                    onShowToast={showToast}
                    onSaveRoute={handleSaveRoute}
                    activeRideHandlers={activeRideHandlers}
                  />
                </motion.div>
              )}

              {activeTab === 'home' && portal === 'captain' && (
                <motion.div
                  key="captain-home"
                  initial={{ opacity: 0, y: 12 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -10 }}
                  transition={{ duration: 0.25 }}
                >
                  <CaptainDashboard
                    user={user}
                    rides={rides}
                    mapsApiKeyConfigured={MAPS_CONFIGURED}
                    wsStatus={wsStatus}
                    geo={geo}
                    onSaveMyLocation={handleSaveMyLocation}
                    onUserUpdated={(u) => setUser((prev) => ({ ...(prev ?? u), ...u }))}
                    onRideUpdated={async (ride) => {
                      replaceRide(ride);
                      await loadBootstrap();
                    }}
                    onShowToast={showToast}
                    activeRideHandlers={activeRideHandlers}
                  />
                </motion.div>
              )}

              {activeTab === 'translate' && (
                <motion.div
                  key="translate"
                  initial={{ opacity: 0, y: 12 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -10 }}
                  transition={{ duration: 0.25 }}
                >
                  <LiveTranslatePanel
                    defaultTargetLang={user.preferredLanguage || 'hi'}
                    onChangePreferredLang={handleChangePreferredLang}
                  />
                </motion.div>
              )}

              {activeTab === 'history' && (
                <motion.div
                  key={`history-${portal}`}
                  initial={{ opacity: 0, y: 12 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -10 }}
                  transition={{ duration: 0.25 }}
                >
                  <ProfileHistoryView
                    portal={portal}
                    user={user}
                    rides={rides}
                    savedRoutes={savedRoutes}
                    onUpdateProfile={handleUpdateProfile}
                    onSaveRoute={handleSaveRoute}
                    onDeleteRoute={handleDeleteRoute}
                    onShowToast={showToast}
                  />
                </motion.div>
              )}

              {activeTab === 'admin' && user.isAdmin && (
                <motion.div
                  key="admin"
                  initial={{ opacity: 0, y: 12 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -10 }}
                  transition={{ duration: 0.25 }}
                >
                  <AdminMobilinkView onShowToast={showToast} />
                </motion.div>
              )}
            </AnimatePresence>
          </main>
        </div>

        {/* Smooth Mobile Bottom Navigation Bar (Scoped to active portal) */}
        <nav
          aria-label="Mobile bottom navigation"
          className="lg:hidden fixed bottom-0 inset-x-0 z-40 h-16 bg-[#0D0D11]/95 backdrop-blur-md border-t border-[#27272E] flex items-center justify-around px-1"
        >
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`relative flex-1 h-12 rounded-xl flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium transition-colors ${
                  active
                    ? (isCaptainPortal ? 'text-[#4ADE80]' : 'text-[#F0CE68]')
                    : 'text-[#A1A1AA]'
                }`}
              >
                {active && (
                  <motion.span
                    layoutId="mobileNavPortalBar"
                    className={`absolute top-0 w-8 h-0.5 rounded-full ${isCaptainPortal ? 'bg-[#22C55E]' : 'bg-[#D4AF37]'}`}
                    transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                  />
                )}
                <Icon className="w-4 h-4" aria-hidden="true" />
                <span className="truncate">{item.shortLabel}</span>
              </button>
            );
          })}
        </nav>

        {/* Slide-Over Notifications Drawer */}
        <AnimatePresence>
          {notificationsOpen && (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="fixed inset-0 z-50 bg-black/65 backdrop-blur-sm flex justify-end"
              onClick={() => setNotificationsOpen(false)}
            >
              <motion.aside
                initial={{ x: '100%' }}
                animate={{ x: 0 }}
                exit={{ x: '100%' }}
                transition={{ type: 'spring', stiffness: 360, damping: 34 }}
                onClick={(e) => e.stopPropagation()}
                className="w-full max-w-sm bg-[#111115] border-l border-[#27272E] h-full flex flex-col"
              >
                <div className="px-5 h-16 border-b border-[#27272E] flex items-center justify-between">
                  <h2 className="text-base font-semibold text-[#F5F2EB]">Notifications</h2>
                  <div className="flex items-center gap-2">
                    {unreadCount > 0 && (
                      <button
                        type="button"
                        onClick={handleMarkNotificationsRead}
                        className="h-8 px-2.5 rounded-lg btn-obsidian-gloss text-[11px] inline-flex items-center gap-1 text-[#F0CE68]"
                      >
                        <CheckCheck className="w-3.5 h-3.5" aria-hidden="true" />
                        Mark read
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setNotificationsOpen(false)}
                      aria-label="Close notifications"
                      className="h-8 w-8 rounded-lg btn-obsidian-gloss inline-flex items-center justify-center"
                    >
                      <X className="w-4 h-4" aria-hidden="true" />
                    </button>
                  </div>
                </div>

                <div className="flex-1 overflow-y-auto divide-y divide-[#27272E]">
                  {notifications.length === 0 ? (
                    <div className="p-8 text-center text-sm text-[#A1A1AA]">You’re all caught up.</div>
                  ) : (
                    notifications.map((n, idx) => (
                      <motion.div
                        key={n.id}
                        initial={{ opacity: 0, x: 16 }}
                        animate={{ opacity: 1, x: 0 }}
                        transition={{ delay: Math.min(idx * 0.04, 0.3), ease: EASE_LUXURY }}
                        className={`p-4 space-y-1 ${!n.read ? 'bg-[#19160E]/60' : ''}`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-semibold text-[#F0CE68]">{n.title}</span>
                          {!n.read && <span className="w-2 h-2 rounded-full bg-[#D4AF37] animate-pulse" aria-label="Unread" />}
                        </div>
                        <p className="text-xs text-[#D4D4D8] leading-relaxed">{n.body}</p>
                        <div className="text-[10px] font-mono text-[#71717A]">
                          {new Date(n.createdAt).toLocaleString()}
                        </div>
                      </motion.div>
                    ))
                  )}
                </div>
              </motion.aside>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Transient Obsidian & Gold Toast */}
        <AnimatePresence>
          {toast && (
            <motion.div
              initial={{ opacity: 0, y: 24, scale: 0.94 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 16, scale: 0.96 }}
              transition={SPRING_SNAPPY}
              role="status"
              className="pointer-events-none fixed bottom-20 lg:bottom-6 right-4 sm:right-6 z-50 max-w-sm rounded-xl bg-[#18160F]/95 backdrop-blur-md border border-[#D4AF37]/60 px-4 py-3 text-xs font-medium text-[#F5F2EB] shadow-2xl"
            >
              {toast}
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </MotionConfig>
  );

  if (MAPS_CONFIGURED) {
    return (
      <APIProvider
        apiKey={MAPS_API_KEY}
        language="en"
        libraries={['marker', 'routes', 'places']}
      >
        {appShell}
      </APIProvider>
    );
  }

  return appShell;
}
