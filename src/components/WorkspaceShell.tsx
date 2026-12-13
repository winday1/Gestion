import React, { useEffect, useState } from 'react';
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
  LayoutDashboard,
  LogOut,
  Megaphone,
  Menu,
  Network,
  Search,
  Settings,
  Timer,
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
import type { NotificationItem, UserProfile } from '../shared/types.ts';
import { DashboardView } from './modules/DashboardView.tsx';
import { MembersModule } from './modules/MembersModule.tsx';
import { CountriesModule, DepartmentsModule } from './modules/CountriesAndDeptsModule.tsx';
import { RecruitmentModule } from './modules/RecruitmentModule.tsx';
import { MissionsModule } from './modules/MissionsModule.tsx';
import { ReportsModule } from './modules/ReportsModule.tsx';
import { CountdownsView } from './modules/CountdownsModule.tsx';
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
}

export const WorkspaceShell: React.FC<Props> = ({ user, onUserChange, onLogout }) => {
  const [activeModule, setActiveModule] = useState<string>('dashboard');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  // Notifications & Real-time Push
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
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

  const loadNotifications = async () => {
    try {
      const res = await apiFetch<{ notifications: NotificationItem[] }>('/api/notifications');
      setNotifications(res.notifications);
    } catch {
      // ignore transient
    }
  };

  useEffect(() => {
    void loadNotifications();
  }, [activeModule]);

  useEffect(() => {
    const triggerAlert = (title: string, body: string, linkModule?: string, tag?: string) => {
      setLiveToast({ title, body, linkModule });
      void loadNotifications();
      void showNativeBrowserNotification(title, body, tag);
      setTimeout(() => {
        setLiveToast((curr) => (curr && curr.title === title && curr.body === body ? null : curr));
      }, 6000);
    };

    const disconnectSse = connectNotificationStream((evt) => {
      triggerAlert(evt.title, evt.message, evt.linkModule, `mygestion-${evt.id}`);
    });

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
  }, [user.id]);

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
      setActiveModule(n.link_module);
      setNotifOpen(false);
    }
  };

  const markAllRead = async () => {
    await apiFetch('/api/notifications/read-all', { method: 'POST' });
    await loadNotifications();
  };

  // Build role-adapted menu
  const isPartenariats = (user.department_name || '').toLowerCase().includes('partenariat');
  const navItems: NavItem[] = [
    { id: 'dashboard', label: 'Tableau de bord', icon: LayoutDashboard },
  ];

  if (user.role !== 'membre') {
    navItems.push({
      id: 'members',
      label: user.role === 'responsable_departement' ? 'Mon équipe' : 'Membres',
      icon: Users,
    });
  }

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
    { id: 'orgchart', label: 'Organigramme', icon: Network }
  );

  if (user.role === 'drh' || user.role === 'president_national' || user.role === 'membre') {
    navItems.push({ id: 'nominations', label: 'Nominations', icon: Award });
  }

  if (user.role === 'drh' || user.role === 'president_national') {
    navItems.push({ id: 'audit', label: 'Historique', icon: History });
  }

  navItems.push({ id: 'settings', label: 'Paramètres', icon: Settings });

  const renderModule = () => {
    switch (activeModule) {
      case 'dashboard':
        return <DashboardView user={user} onNavigate={setActiveModule} />;
      case 'members':
        return <MembersModule currentUser={user} />;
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
        return <CountdownsView currentUser={user} onNavigate={setActiveModule} />;
      case 'documents':
        return <DocumentsView currentUser={user} />;
      case 'announcements':
        return <AnnouncementsView currentUser={user} />;
      case 'orgchart':
        return <OrgChartView />;
      case 'nominations':
        return <NominationsView currentUser={user} />;
      case 'audit':
        return <AuditLogsView />;
      case 'settings':
        return <SettingsView currentUser={user} onProfileUpdated={onUserChange} />;
      default:
        return <DashboardView user={user} onNavigate={setActiveModule} />;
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
          const active = activeModule === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setActiveModule(item.id);
                setMobileMenuOpen(false);
              }}
              className={`w-full flex items-center gap-3 px-3 py-2 text-xs font-medium rounded-lg transition-colors cursor-pointer text-left ${
                active
                  ? 'bg-[#F28C28] text-white font-semibold'
                  : 'text-slate-200 hover:bg-white/10 hover:text-white'
              }`}
            >
              <Icon className="w-4 h-4 shrink-0" />
              <span className="truncate">{item.label}</span>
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
                        setActiveModule(r.module);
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
                    {unreadCount > 0 && (
                      <button
                        type="button"
                        onClick={markAllRead}
                        className="text-xs text-[#F28C28] hover:underline cursor-pointer"
                      >
                        Tout marquer lu
                      </button>
                    )}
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
          <div className="fixed bottom-5 right-5 z-50 max-w-sm bg-[#123B66] text-white border border-white/15 rounded-xl shadow-xl p-4 flex items-start gap-3 no-print">
            <Bell className="w-5 h-5 text-[#F28C28] shrink-0 mt-0.5" />
            <div className="min-w-0 flex-1">
              <p className="text-xs font-bold">{liveToast.title}</p>
              <p className="text-xs text-slate-200 mt-0.5">{liveToast.body}</p>
              {liveToast.linkModule && (
                <button
                  type="button"
                  onClick={() => {
                    setActiveModule(liveToast.linkModule!);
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

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-7xl w-full mx-auto">{renderModule()}</main>
      </div>
    </div>
  );
};
