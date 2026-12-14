import React, { useCallback, useEffect, useState } from 'react';
import {
  Award,
  Bell,
  Briefcase,
  Building2,
  Calendar,
  CheckSquare,
  FileArchive,
  FileText,
  FolderKanban,
  Globe2,
  GraduationCap,
  Handshake,
  History,
  Home,
  LayoutDashboard,
  LogOut,
  Megaphone,
  Menu,
  MessageSquare,
  Network,
  Search,
  Settings,
  Timer,
  UserCircle2,
  Users,
  X,
} from 'lucide-react';
import { apiFetch, LOGO_PATH, ROLE_LABELS } from '../lib/api.ts';
import {
  connectNotificationStream,
  enableFirebasePushNotifications,
  showNativeBrowserNotification,
  subscribeForegroundFirebaseMessages,
} from '../lib/firebasePush.ts';
import type { CommunityMessage, NotificationItem, UserProfile } from '../shared/types.ts';
import { DashboardView } from './modules/DashboardView.tsx';
import { MembersModule } from './modules/MembersModule.tsx';
import { CountriesModule, DepartmentsModule } from './modules/CountriesAndDeptsModule.tsx';
import { RecruitmentModule } from './modules/RecruitmentModule.tsx';
import { MissionsModule } from './modules/MissionsModule.tsx';
import { ReportsModule } from './modules/ReportsModule.tsx';
import { CountdownsView } from './modules/CountdownsModule.tsx';
import { CommunityModule } from './modules/CommunityModule.tsx';
import {
  NotificationsCenterView,
  TeamDirectoryView,
} from './modules/TeamAndNotificationsModules.tsx';
import {
  AnnouncementsView,
  DocumentsView,
  MeetingsView,
  PartnershipsView,
  ProjectsView,
  TrainingsView,
} from './modules/OperationalModules.tsx';
import {
  AuditLogsView,
  NominationsView,
  OrgChartView,
  SettingsView,
} from './modules/GovernanceModules.tsx';

interface Props {
  user: UserProfile;
  onUserChange: (user: UserProfile) => void;
  onLogout: () => void;
}

interface NavItem {
  id: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  badge?: number;
}

export const WorkspaceShell: React.FC<Props> = ({ user, onUserChange, onLogout }) => {
  const [activeModule, setActiveModule] = useState<string>('dashboard');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  // Notifications, Communities & Real-time Push
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [unreadCommunityCount, setUnreadCommunityCount] = useState<number>(0);
  const [liveCommunityMessage, setLiveCommunityMessage] = useState<CommunityMessage | null>(null);
  const [notifOpen, setNotifOpen] = useState(false);
  const [liveToast, setLiveToast] = useState<{ title: string; body: string; linkModule?: string } | null>(null);
  const [pushPerm, setPushPerm] = useState<NotificationPermission>(() =>
    typeof window !== 'undefined' && 'Notification' in window ? Notification.permission : 'denied'
  );
  const [pushNotice, setPushNotice] = useState<string | null>(null);

  // Top bar scoped search
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<
    { type: string; id: number; title: string; subtitle: string; module: string }[]
  >([]);
  const [searchOpen, setSearchOpen] = useState(false);

  const loadNotifications = useCallback(async () => {
    try {
      const res = await apiFetch<{ notifications: NotificationItem[] }>('/api/notifications');
      setNotifications(res.notifications);
    } catch {
      // ignore transient
    }
  }, []);

  const loadCommunityUnread = useCallback(async () => {
    try {
      const res = await apiFetch<{ totalUnread: number }>('/api/communities');
      setUnreadCommunityCount(res.totalUnread || 0);
    } catch {
      // ignore transient
    }
  }, []);

  useEffect(() => {
    void loadNotifications();
    void loadCommunityUnread();
  }, [activeModule, loadNotifications, loadCommunityUnread]);

  useEffect(() => {
    const triggerAlert = (title: string, body: string, linkModule?: string, tag?: string) => {
      setLiveToast({ title, body, linkModule });
      void loadNotifications();
      void showNativeBrowserNotification(title, body, tag);
      setTimeout(() => {
        setLiveToast((curr) => (curr && curr.title === title && curr.body === body ? null : curr));
      }, 6000);
    };

    const disconnectSse = connectNotificationStream(
      (evt) => {
        triggerAlert(evt.title, evt.message, evt.linkModule, `mygestion-${evt.id}`);
      },
      (rawMsg) => {
        const msg = rawMsg as CommunityMessage | null;
        if (!msg || !msg.id) return;
        setLiveCommunityMessage(msg);
        if (msg.sender_user_id !== user.id) {
          void loadCommunityUnread();
        }
      }
    );

    let unsubFcm: (() => void) | null = null;
    void subscribeForegroundFirebaseMessages((payload) => {
      triggerAlert(payload.title, payload.body, payload.linkModule);
    }).then((unsub) => {
      unsubFcm = unsub;
    });

    return () => {
      disconnectSse();
      if (unsubFcm) unsubFcm();
    };
  }, [user.id, loadNotifications, loadCommunityUnread]);

  const handleQuickEnablePush = async () => {
    setPushNotice(null);
    try {
      await enableFirebasePushNotifications();
      setPushPerm(typeof window !== 'undefined' && 'Notification' in window ? Notification.permission : 'granted');
      setPushNotice('Notifications push activées.');
    } catch (err) {
      setPushPerm(typeof window !== 'undefined' && 'Notification' in window ? Notification.permission : 'default');
      setPushNotice(err instanceof Error ? err.message : 'Activation impossible.');
    }
  };

  useEffect(() => {
    const q = searchQuery.trim();
    if (q.length < 2) {
      setSearchResults([]);
      return;
    }
    const timer = setTimeout(() => {
      apiFetch<{ results: { type: string; id: number; title: string; subtitle: string; module: string }[] }>(
        `/api/search?q=${encodeURIComponent(q)}`
      )
        .then((res) => {
          setSearchResults(res.results);
          setSearchOpen(true);
        })
        .catch(() => setSearchResults([]));
    }, 220);
    return () => clearTimeout(timer);
  }, [searchQuery]);

  const unreadCount = notifications.filter((n) => n.is_read === 0).length;

  const markNotifRead = async (n: NotificationItem) => {
    if (n.is_read === 0) {
      await apiFetch(`/api/notifications/${n.id}/read`, { method: 'PATCH' });
      await loadNotifications();
    }
    if (n.link_module) {
      navigateSafe(n.link_module);
      setNotifOpen(false);
    }
  };

  const markAllRead = async () => {
    await apiFetch('/api/notifications/read-all', { method: 'POST' });
    await loadNotifications();
  };

  // Build role-adapted sidebar menu
  const isPartenariats = (user.department_name || '').toLowerCase().includes('partenariat');
  const navItems: NavItem[] = [
    { id: 'dashboard', label: 'Tableau de bord', icon: LayoutDashboard },
    { id: 'community', label: 'Communauté', icon: MessageSquare, badge: unreadCommunityCount },
    {
      id: 'members',
      label:
        user.role === 'membre'
          ? 'Équipe'
          : user.role === 'responsable_departement'
            ? 'Mon équipe'
            : 'Membres',
      icon: Users,
    },
  ];

  if (user.role === 'drh' || user.role === 'president_national') {
    navItems.push({
      id: 'countries',
      label: user.role === 'drh' ? 'Pays' : 'Mon pays',
      icon: Globe2,
    });
  }

  if (user.role !== 'membre') {
    navItems.push({
      id: 'departments',
      label: user.role === 'responsable_departement' ? 'Mon département' : 'Départements',
      icon: Building2,
    });
  }

  if (user.role === 'drh') {
    navItems.push({ id: 'recruitment', label: 'Recrutement', icon: Briefcase });
  }

  navItems.push(
    { id: 'missions', label: user.role === 'membre' ? 'Mes missions' : 'Missions & Objectifs', icon: CheckSquare },
    { id: 'reports', label: user.role === 'membre' ? 'Mes rapports' : 'Rapports', icon: FileText },
    { id: 'projects', label: 'Projets & Activités', icon: FolderKanban },
    { id: 'trainings', label: 'iDEVENIR ACADEMY', icon: GraduationCap }
  );

  if (user.role === 'drh' || user.role === 'president_national' || isPartenariats) {
    navItems.push({ id: 'partnerships', label: 'Partenariats', icon: Handshake });
  }

  navItems.push(
    { id: 'meetings', label: 'Réunions', icon: Calendar },
    { id: 'countdowns', label: 'Comptes à rebours', icon: Timer },
    { id: 'documents', label: 'Documents', icon: FileArchive },
    { id: 'announcements', label: 'Annonces', icon: Megaphone },
    { id: 'notifications', label: 'Notifications', icon: Bell, badge: unreadCount },
    { id: 'orgchart', label: 'Organigramme', icon: Network }
  );

  if (user.role === 'drh' || user.role === 'president_national' || user.role === 'membre') {
    navItems.push({ id: 'nominations', label: 'Nominations', icon: Award });
  }

  if (user.role === 'drh' || user.role === 'president_national') {
    navItems.push({ id: 'audit', label: 'Historique', icon: History });
  }

  navItems.push({ id: 'settings', label: 'Profil & Paramètres', icon: Settings });

  const allowedModuleIds = new Set(navItems.map((item) => item.id));
  const safeActiveModule = allowedModuleIds.has(activeModule) ? activeModule : 'dashboard';

  const navigateSafe = (targetModule: string) => {
    if (allowedModuleIds.has(targetModule)) {
      setActiveModule(targetModule);
    } else {
      setActiveModule('dashboard');
    }
  };

  useEffect(() => {
    if (!allowedModuleIds.has(activeModule)) {
      setActiveModule('dashboard');
    }
  }, [user.role, user.department_id, user.country_id]);

  // 5 core bottom navigation tabs (present across ALL user spaces)
  const bottomTabs: {
    id: string;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    badge: number;
  }[] = [
    { id: 'dashboard', label: 'Accueil', icon: Home, badge: 0 },
    { id: 'community', label: 'Communauté', icon: MessageSquare, badge: unreadCommunityCount },
    { id: 'members', label: 'Équipe', icon: Users, badge: 0 },
    { id: 'notifications', label: 'Notifications', icon: Bell, badge: unreadCount },
    { id: 'settings', label: 'Profil', icon: UserCircle2, badge: 0 },
  ];

  const renderModule = () => {
    switch (safeActiveModule) {
      case 'dashboard':
        return <DashboardView user={user} onNavigate={navigateSafe} />;
      case 'community':
        return (
          <CommunityModule
            currentUser={user}
            liveIncomingMessage={liveCommunityMessage}
            onCommunityRead={() => void loadCommunityUnread()}
          />
        );
      case 'members':
        return user.role === 'membre' ? (
          <TeamDirectoryView currentUser={user} onOpenCommunity={() => navigateSafe('community')} />
        ) : (
          <MembersModule currentUser={user} />
        );
      case 'countries':
        return <CountriesModule currentUser={user} />;
      case 'departments':
        return <DepartmentsModule currentUser={user} />;
      case 'recruitment':
        return <RecruitmentModule />;
      case 'missions':
        return <MissionsModule currentUser={user} />;
      case 'reports':
        return <ReportsModule currentUser={user} />;
      case 'projects':
        return <ProjectsView currentUser={user} />;
      case 'trainings':
        return <TrainingsView currentUser={user} />;
      case 'partnerships':
        return <PartnershipsView currentUser={user} />;
      case 'meetings':
        return <MeetingsView currentUser={user} />;
      case 'countdowns':
        return <CountdownsView currentUser={user} onNavigate={navigateSafe} />;
      case 'documents':
        return <DocumentsView currentUser={user} />;
      case 'announcements':
        return <AnnouncementsView currentUser={user} />;
      case 'notifications':
        return (
          <NotificationsCenterView
            notifications={notifications}
            unreadCount={unreadCount}
            pushPerm={pushPerm}
            pushNotice={pushNotice}
            onMarkRead={(n) => void markNotifRead(n)}
            onMarkAllRead={() => void markAllRead()}
            onEnablePush={() => void handleQuickEnablePush()}
            onNavigate={navigateSafe}
          />
        );
      case 'orgchart':
        return <OrgChartView />;
      case 'nominations':
        return <NominationsView currentUser={user} />;
      case 'audit':
        return <AuditLogsView />;
      case 'settings':
        return <SettingsView currentUser={user} onProfileUpdated={onUserChange} />;
      default:
        return <DashboardView user={user} onNavigate={navigateSafe} />;
    }
  };

  const SidebarContent = (
    <div className="flex flex-col h-full bg-[#123B66] text-white">
      <div className="px-5 py-4 border-b border-white/10 bg-white">
        <img
          src={LOGO_PATH}
          alt="MY GESTION by iDEVENIR"
          referrerPolicy="no-referrer"
          className="h-10 w-auto object-contain"
        />
      </div>

      <div className="px-4 py-3 border-b border-white/10">
        <p className="text-xs font-semibold text-[#F28C28] truncate">{ROLE_LABELS[user.role]}</p>
        <p className="text-xs text-slate-300 truncate mt-0.5">
          {user.country_name ? `${user.country_flag || ''} ${user.country_name}` : 'Administration centrale'}
          {user.department_name ? ` · ${user.department_name}` : ''}
        </p>
      </div>

      <nav className="flex-1 overflow-y-auto px-3 py-3 space-y-0.5">
        {navItems.map((item) => {
          const Icon = item.icon;
          const active = safeActiveModule === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setActiveModule(item.id);
                setMobileMenuOpen(false);
              }}
              className={`w-full flex items-center justify-between gap-2 px-3 py-2 text-xs font-medium rounded-lg transition-colors cursor-pointer text-left ${
                active
                  ? 'bg-[#F28C28] text-white font-semibold'
                  : 'text-slate-200 hover:bg-white/10 hover:text-white'
              }`}
            >
              <span className="flex items-center gap-3 min-w-0">
                <Icon className="w-4 h-4 shrink-0" />
                <span className="truncate">{item.label}</span>
              </span>
              {item.badge && item.badge > 0 ? (
                <span
                  className={`min-w-[18px] h-[18px] px-1 text-[10px] font-bold rounded-full flex items-center justify-center tabular-nums shrink-0 ${
                    active ? 'bg-white text-[#F28C28]' : 'bg-[#F28C28] text-white'
                  }`}
                >
                  {item.badge > 99 ? '99+' : item.badge}
                </span>
              ) : null}
            </button>
          );
        })}
      </nav>

      <div className="p-3 border-t border-white/10">
        <button
          type="button"
          onClick={onLogout}
          className="w-full flex items-center gap-3 px-3 py-2 text-xs font-medium text-slate-200 hover:bg-white/10 hover:text-white rounded-lg cursor-pointer"
        >
          <LogOut className="w-4 h-4 shrink-0" />
          <span>Déconnexion</span>
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-[#F4F6F8] flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block w-64 shrink-0 sticky top-0 h-screen no-print">
        {SidebarContent}
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="fixed inset-0 bg-slate-900/50" onClick={() => setMobileMenuOpen(false)} />
          <div className="relative w-64 max-w-[80vw] h-full z-10">{SidebarContent}</div>
        </div>
      )}

      {/* Main Content */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Bar */}
        <header className="sticky top-0 z-20 h-16 bg-white border-b border-slate-200 px-4 sm:px-6 flex items-center justify-between gap-4 no-print">
          <div className="flex items-center gap-3 flex-1 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Ouvrir le menu"
              className="lg:hidden p-2 text-slate-600 hover:text-[#123B66] rounded-lg cursor-pointer"
            >
              {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>

            <div className="relative flex-1 max-w-md">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                onFocus={() => searchResults.length > 0 && setSearchOpen(true)}
                placeholder="Rechercher une mission, un membre, un projet..."
                className="w-full pl-9 pr-3 py-1.5 text-sm bg-[#F4F6F8] border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-[#123B66]"
              />
              {searchOpen && searchResults.length > 0 && (
                <div className="absolute left-0 right-0 mt-1 bg-white border border-slate-200 rounded-lg shadow-lg z-30 divide-y divide-slate-100">
                  {searchResults.map((r) => (
                    <button
                      key={`${r.type}-${r.id}`}
                      type="button"
                      onClick={() => {
                        navigateSafe(r.module);
                        setSearchOpen(false);
                        setSearchQuery('');
                      }}
                      className="w-full px-3.5 py-2 text-left hover:bg-slate-50 flex items-center justify-between text-xs cursor-pointer"
                    >
                      <span className="font-semibold text-[#123B66] truncate">{r.title}</span>
                      <span className="text-slate-500 shrink-0 ml-2">
                        {r.type} · {r.subtitle}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <div className="relative">
              <button
                type="button"
                onClick={() => setNotifOpen((o) => !o)}
                aria-label="Notifications"
                className="relative p-2 text-slate-600 hover:text-[#123B66] rounded-lg cursor-pointer"
              >
                <Bell className="w-5 h-5" />
                {unreadCount > 0 && (
                  <span className="absolute top-1 right-1 min-w-[16px] h-4 px-1 bg-[#F28C28] text-white text-[10px] font-bold rounded-full flex items-center justify-center tabular-nums">
                    {unreadCount}
                  </span>
                )}
              </button>

              {notifOpen && (
                <div className="absolute right-0 mt-2 w-80 bg-white border border-slate-200 rounded-xl shadow-xl z-40 overflow-hidden">
                  <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between">
                    <span className="text-xs font-bold text-[#123B66]">Notifications</span>
                    <div className="flex items-center gap-3">
                      {unreadCount > 0 && (
                        <button
                          type="button"
                          onClick={markAllRead}
                          className="text-xs text-[#F28C28] hover:underline cursor-pointer"
                        >
                          Tout marquer lu
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          setNotifOpen(false);
                          navigateSafe('notifications');
                        }}
                        className="text-xs font-semibold text-[#123B66] hover:underline cursor-pointer"
                      >
                        Ouvrir
                      </button>
                    </div>
                  </div>
                  {pushPerm !== 'granted' && (
                    <div className="px-4 py-2.5 bg-[#123B66]/5 border-b border-slate-200 flex items-center justify-between gap-2">
                      <span className="text-[11px] text-[#123B66] font-medium">
                        {pushNotice || 'Activez les alertes push Firebase sur cet appareil.'}
                      </span>
                      <button
                        type="button"
                        onClick={() => void handleQuickEnablePush()}
                        className="px-2.5 py-1 bg-[#123B66] text-white text-[11px] font-semibold rounded shrink-0 cursor-pointer"
                      >
                        Activer
                      </button>
                    </div>
                  )}
                  <div className="max-h-80 overflow-y-auto divide-y divide-slate-100">
                    {notifications.length === 0 ? (
                      <p className="p-4 text-xs text-slate-500 text-center">Aucune notification.</p>
                    ) : (
                      notifications.map((n) => (
                        <button
                          key={n.id}
                          type="button"
                          onClick={() => markNotifRead(n)}
                          className={`w-full text-left px-4 py-3 hover:bg-slate-50 cursor-pointer ${
                            n.is_read === 0 ? 'bg-amber-50/40' : ''
                          }`}
                        >
                          <p className="text-xs font-semibold text-[#123B66]">{n.title}</p>
                          <p className="text-xs text-slate-600 mt-0.5">{n.message}</p>
                        </button>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={() => setActiveModule('settings')}
              className="flex items-center gap-2.5 pl-2 pr-1 py-1 rounded-lg hover:bg-slate-100 cursor-pointer"
            >
              <div className="w-8 h-8 rounded-full bg-[#123B66] text-white text-xs font-bold flex items-center justify-center">
                {user.first_name[0]}
                {user.last_name[0]}
              </div>
              <div className="hidden sm:block text-left">
                <p className="text-xs font-semibold text-slate-900 leading-tight">
                  {user.first_name} {user.last_name}
                </p>
                <p className="text-[11px] font-mono text-slate-500 leading-tight">{user.member_code}</p>
              </div>
            </button>
          </div>
        </header>

        {liveToast && (
          <div className="fixed bottom-20 lg:bottom-16 right-4 sm:right-6 z-40 max-w-sm bg-[#123B66] text-white border border-white/15 rounded-xl shadow-xl p-4 flex items-start gap-3 no-print">
            <Bell className="w-5 h-5 text-[#F28C28] shrink-0 mt-0.5" />
            <div className="min-w-0 flex-1">
              <p className="text-xs font-bold">{liveToast.title}</p>
              <p className="text-xs text-slate-200 mt-0.5">{liveToast.body}</p>
              {liveToast.linkModule && (
                <button
                  type="button"
                  onClick={() => {
                    navigateSafe(liveToast.linkModule!);
                    setLiveToast(null);
                  }}
                  className="mt-2 text-xs font-semibold text-[#F28C28] hover:underline cursor-pointer"
                >
                  Ouvrir
                </button>
              )}
            </div>
            <button
              type="button"
              onClick={() => setLiveToast(null)}
              className="text-slate-300 hover:text-white cursor-pointer"
              aria-label="Fermer la notification"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        <main className="flex-1 p-4 sm:p-6 lg:p-8 pb-24 lg:pb-20 max-w-7xl w-full mx-auto">
          {renderModule()}
        </main>

        {/* Fixed Bottom Navigation Bar (5 Tabs across ALL User Roles) */}
        <nav
          aria-label="Navigation rapide inférieure"
          className="fixed bottom-0 left-0 lg:left-64 right-0 z-30 bg-white/95 backdrop-blur-sm border-t border-slate-200 shadow-[0_-4px_18px_rgba(15,23,42,0.06)] no-print"
        >
          {/* Mobile / Tablet Compact 5-Column Bar */}
          <div className="h-16 grid grid-cols-5 lg:hidden">
            {bottomTabs.map((item) => {
              const Icon = item.icon;
              const isActive = safeActiveModule === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => navigateSafe(item.id)}
                  aria-current={isActive ? 'page' : undefined}
                  className={`relative flex flex-col items-center justify-center gap-0.5 px-1 transition-colors cursor-pointer ${
                    isActive
                      ? 'text-[#F28C28] font-semibold'
                      : 'text-slate-500 hover:text-[#123B66]'
                  }`}
                >
                  {isActive && (
                    <span className="absolute top-0 inset-x-4 h-0.5 rounded-b-full bg-[#F28C28]" />
                  )}
                  <span className="relative inline-flex items-center justify-center">
                    <Icon className="w-5 h-5" />
                    {item.badge > 0 && (
                      <span className="absolute -top-1.5 -right-2.5 min-w-[16px] h-4 px-1 bg-[#F28C28] text-white text-[10px] font-bold rounded-full flex items-center justify-center tabular-nums">
                        {item.badge > 99 ? '99+' : item.badge}
                      </span>
                    )}
                  </span>
                  <span className="text-[11px] leading-tight truncate max-w-full whitespace-nowrap">
                    {item.label}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Desktop Workspace-Adapted Bottom Navigation */}
          <div className="hidden lg:flex h-14 max-w-4xl mx-auto px-6 items-center justify-between gap-2">
            {bottomTabs.map((item) => {
              const Icon = item.icon;
              const isActive = safeActiveModule === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => navigateSafe(item.id)}
                  aria-current={isActive ? 'page' : undefined}
                  className={`relative flex items-center justify-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                    isActive
                      ? 'bg-[#F28C28]/12 text-[#F28C28]'
                      : 'text-slate-600 hover:bg-slate-100 hover:text-[#123B66]'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span>{item.label}</span>
                  {item.badge > 0 && (
                    <span className="min-w-[18px] h-[18px] px-1 bg-[#F28C28] text-white text-[10px] font-bold rounded-full flex items-center justify-center tabular-nums">
                      {item.badge > 99 ? '99+' : item.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </nav>
      </div>
    </div>
  );
};
