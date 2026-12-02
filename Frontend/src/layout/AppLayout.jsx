import { useState, useEffect } from 'react';
import { NavLink, Outlet, useLocation } from 'react-router-dom';
import {
    Menu,
    X,
    LayoutDashboard,
    Shield,
    Download,
    LayoutGrid,
    ArrowUp,
    LogOut,
    ChevronRight
} from 'lucide-react';
import { useAuth, ACTIONS } from '../context/AuthContext';
import { ERP_MODULES } from '../config/modules';

const MODULE_ACCENTS = {
    dashboard: {
        chip: 'bg-indigo-50 text-indigo-600 border-indigo-200/80',
        activeTile: 'bg-indigo-600 text-white border-indigo-600 shadow-md shadow-indigo-500/25',
        sidebarIcon: 'text-indigo-400',
        shortLabel: 'Home'
    },
    customer: {
        chip: 'bg-violet-50 text-violet-600 border-violet-200/80',
        activeTile: 'bg-violet-600 text-white border-violet-600 shadow-md shadow-violet-500/25',
        sidebarIcon: 'text-violet-400',
        shortLabel: 'Parties'
    },
    order: {
        chip: 'bg-sky-50 text-sky-600 border-sky-200/80',
        activeTile: 'bg-sky-600 text-white border-sky-600 shadow-md shadow-sky-500/25',
        sidebarIcon: 'text-sky-400',
        shortLabel: 'Orders'
    },
    inventory: {
        chip: 'bg-amber-50 text-amber-600 border-amber-200/80',
        activeTile: 'bg-amber-600 text-white border-amber-600 shadow-md shadow-amber-500/25',
        sidebarIcon: 'text-amber-400',
        shortLabel: 'Stock'
    },
    process: {
        chip: 'bg-emerald-50 text-emerald-600 border-emerald-200/80',
        activeTile: 'bg-emerald-600 text-white border-emerald-600 shadow-md shadow-emerald-500/25',
        sidebarIcon: 'text-emerald-400',
        shortLabel: 'Process'
    },
    assembling: {
        chip: 'bg-blue-50 text-blue-600 border-blue-200/80',
        activeTile: 'bg-blue-600 text-white border-blue-600 shadow-md shadow-blue-500/25',
        sidebarIcon: 'text-blue-400',
        shortLabel: 'Assembly'
    },
    dispatch: {
        chip: 'bg-teal-50 text-teal-600 border-teal-200/80',
        activeTile: 'bg-teal-600 text-white border-teal-600 shadow-md shadow-teal-500/25',
        sidebarIcon: 'text-teal-400',
        shortLabel: 'Dispatch'
    },
    reports: {
        chip: 'bg-rose-50 text-rose-600 border-rose-200/80',
        activeTile: 'bg-rose-600 text-white border-rose-600 shadow-md shadow-rose-500/25',
        sidebarIcon: 'text-rose-400',
        shortLabel: 'Reports'
    },
    leads: {
        chip: 'bg-cyan-50 text-cyan-600 border-cyan-200/80',
        activeTile: 'bg-cyan-600 text-white border-cyan-600 shadow-md shadow-cyan-500/25',
        sidebarIcon: 'text-cyan-400',
        shortLabel: 'Leads'
    },
    BOM: {
        chip: 'bg-orange-50 text-orange-600 border-orange-200/80',
        activeTile: 'bg-orange-600 text-white border-orange-600 shadow-md shadow-orange-500/25',
        sidebarIcon: 'text-orange-400',
        shortLabel: 'BOM'
    },
    settings: {
        chip: 'bg-slate-100 text-slate-700 border-slate-200',
        activeTile: 'bg-slate-800 text-white border-slate-800 shadow-md shadow-slate-500/25',
        sidebarIcon: 'text-slate-400',
        shortLabel: 'Settings'
    }
};

const DOCK_PRIORITY = [
    'dashboard',
    'order',
    'process',
    'dispatch',
    'inventory',
    'assembling',
    'reports',
    'customer',
    'BOM',
    'leads',
    'settings'
];

export function AppLayout() {
    const [isMobileOpen, setIsMobileOpen] = useState(false);
    const [isQuickSheetOpen, setIsQuickSheetOpen] = useState(false);
    const [installPrompt, setInstallPrompt] = useState(null);
    const [isInstalled, setIsInstalled] = useState(() => {
        if (typeof window === 'undefined') return false;
        return (
            window.matchMedia('(display-mode: standalone)').matches ||
            Boolean(window.navigator.standalone)
        );
    });
    const [showInstallGuide, setShowInstallGuide] = useState(false);
    const [showScrollTop, setShowScrollTop] = useState(false);

    const location = useLocation();
    const { hasPermission, user, logout, refreshUser } = useAuth();

    // Listen for PWA install prompt
    useEffect(() => {
        const handleBeforeInstall = (e) => {
            e.preventDefault();
            setInstallPrompt(e);
        };

        const handleAppInstalled = () => {
            setIsInstalled(true);
            setInstallPrompt(null);
        };

        window.addEventListener('beforeinstallprompt', handleBeforeInstall);
        window.addEventListener('appinstalled', handleAppInstalled);

        return () => {
            window.removeEventListener('beforeinstallprompt', handleBeforeInstall);
            window.removeEventListener('appinstalled', handleAppInstalled);
        };
    }, []);

    // Track scroll position for floating Back-to-Top helper button
    useEffect(() => {
        const onScroll = () => {
            setShowScrollTop(window.scrollY > 240);
        };
        window.addEventListener('scroll', onScroll, { passive: true });
        return () => window.removeEventListener('scroll', onScroll);
    }, []);

    // Refresh permissions & smoothly reset scroll to top on route navigation
    useEffect(() => {
        refreshUser();
        window.scrollTo({ top: 0, behavior: 'smooth' });
    }, [location.pathname, refreshUser]);

    const handleInstallClick = async () => {
        if (installPrompt) {
            installPrompt.prompt();
            const { outcome } = await installPrompt.userChoice;
            if (outcome === 'accepted') {
                setInstallPrompt(null);
                setIsInstalled(true);
            }
        } else {
            setShowInstallGuide(true);
        }
    };

    const handleScrollToTop = () => {
        window.scrollTo({ top: 0, behavior: 'smooth' });
    };

    const closeMobileDrawers = () => {
        setIsMobileOpen(false);
        setIsQuickSheetOpen(false);
    };

    const permittedModules = ERP_MODULES.filter((module) => {
        if (module.id === 'dispatch') {
            return (
                hasPermission('dispatch', ACTIONS.VIEW) ||
                hasPermission('assembling', ACTIONS.VIEW) ||
                hasPermission('order', ACTIONS.VIEW)
            );
        }
        return hasPermission(module.id, ACTIONS.VIEW);
    });

    const navItems = [
        { id: 'dashboard', title: 'Dashboard', path: '/', icon: LayoutDashboard },
        ...permittedModules,
        ...(user?.role === 'super_admin'
            ? [{ id: 'settings', title: 'Settings', path: '/settings', icon: Shield }]
            : [])
    ];

    const currentItem = navItems.find((item) => item.path === location.pathname) || navItems[0];
    const currentTitle = currentItem?.title || 'Rudra ERP';
    const currentAccent = MODULE_ACCENTS[currentItem?.id] || MODULE_ACCENTS.dashboard;
    const CurrentIcon = currentItem?.icon || LayoutDashboard;

    // Pick top 4 permitted primary routes for the thumb-friendly Mobile Bottom Dock
    const orderedDockCandidates = DOCK_PRIORITY.map((id) =>
        navItems.find((item) => item.id === id)
    ).filter(Boolean);
    const primaryDockItems = orderedDockCandidates.slice(0, 4);
    const leftDockItems = primaryDockItems.slice(0, 2);
    const rightDockItems = primaryDockItems.slice(2, 4);

    return (
        <div className="min-h-screen bg-[#f6f8fc] w-full max-w-full overflow-x-clip relative">
            {/* Mobile/Tablet Sidebar Overlay */}
            {isMobileOpen && (
                <div
                    className="fixed inset-0 bg-slate-950/60 backdrop-blur-[2px] z-40 lg:hidden transition-opacity no-print"
                    onClick={() => setIsMobileOpen(false)}
                />
            )}

            {/* Mobile Quick Navigation Bottom Sheet Overlay */}
            {isQuickSheetOpen && (
                <div
                    className="fixed inset-0 bg-slate-950/55 backdrop-blur-[2px] z-40 lg:hidden transition-opacity no-print"
                    onClick={() => setIsQuickSheetOpen(false)}
                />
            )}

            {/* Sidebar Navigation (Desktop Permanent + Mobile Slide-Out Drawer) */}
            <aside
                className={`
                    fixed inset-y-0 left-0 z-50 w-64 bg-[#0b1120] text-slate-300 border-r border-slate-800/80
                    transition-transform duration-300 ease-in-out
                    lg:translate-x-0 flex flex-col no-print
                    ${isMobileOpen ? 'translate-x-0' : '-translate-x-full'}
                `}
            >
                <div className="h-16 flex items-center justify-between px-5 bg-[#070b14] border-b border-slate-800/80 text-white">
                    <div className="flex items-center gap-3">
                        <img
                            src="/pwa-192x192.png"
                            alt="Rudra ERP"
                            className="w-8 h-8 rounded-xl shadow-md ring-1 ring-white/15"
                        />
                        <div className="leading-tight">
                            <span className="font-extrabold text-base tracking-tight block">
                                Rudra ERP
                            </span>
                            <span className="text-[10px] font-semibold text-indigo-300/80 tracking-wide uppercase">
                                Manufacturing Suite
                            </span>
                        </div>
                    </div>
                    <button
                        type="button"
                        onClick={() => setIsMobileOpen(false)}
                        className="lg:hidden text-slate-400 hover:text-white p-1.5 rounded-lg hover:bg-slate-800"
                        aria-label="Close Navigation Menu"
                    >
                        <X className="w-5 h-5" />
                    </button>
                </div>

                <nav className="flex-1 px-3.5 py-4 space-y-1 overflow-y-auto">
                    {navItems.map((item) => {
                        const Icon = item.icon;
                        const accent = MODULE_ACCENTS[item.id] || MODULE_ACCENTS.dashboard;
                        return (
                            <NavLink
                                key={item.id}
                                to={item.path}
                                end={item.path === '/'}
                                onClick={closeMobileDrawers}
                                className={({ isActive }) =>
                                    `flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl text-sm font-semibold transition-all ${
                                        isActive
                                            ? 'bg-gradient-to-r from-indigo-600 to-violet-600 text-white shadow-md shadow-indigo-950/50 ring-1 ring-white/15'
                                            : 'text-slate-300 hover:bg-slate-800/80 hover:text-white'
                                    }`
                                }
                            >
                                {({ isActive }) => (
                                    <>
                                        <div className="flex items-center gap-3 min-w-0">
                                            <Icon
                                                className={`w-[18px] h-[18px] shrink-0 ${
                                                    isActive ? 'text-white' : accent.sidebarIcon
                                                }`}
                                            />
                                            <span className="truncate">{item.title}</span>
                                        </div>
                                        {isActive && (
                                            <span className="w-1.5 h-1.5 rounded-full bg-white/90 shrink-0" />
                                        )}
                                    </>
                                )}
                            </NavLink>
                        );
                    })}
                </nav>

                {/* Sidebar PWA Install Widget */}
                {!isInstalled && (
                    <div className="p-3.5 border-t border-slate-800/80">
                        <button
                            type="button"
                            onClick={handleInstallClick}
                            className="w-full flex items-center justify-center gap-2 px-3 py-2.5 bg-gradient-to-r from-indigo-600 to-violet-600 hover:from-indigo-500 hover:to-violet-500 text-white text-xs font-bold rounded-xl shadow-md transition-all cursor-pointer"
                        >
                            <Download className="w-4 h-4" />
                            Install Rudra App
                        </button>
                    </div>
                )}
            </aside>

            {/* Main Content Wrapper */}
            <div className="min-h-screen flex flex-col w-full lg:ml-64 lg:w-[calc(100%-16rem)] max-w-full transition-all">
                {/* Global Top Header */}
                <header className="h-14 sm:h-16 bg-white/90 backdrop-blur-md border-b border-slate-200/80 px-3 sm:px-5 lg:px-8 flex items-center justify-between sticky top-0 z-30 w-full max-w-full no-print">
                    <div className="flex items-center gap-2 sm:gap-3 min-w-0 flex-1 mr-2">
                        <button
                            type="button"
                            onClick={() => setIsMobileOpen(true)}
                            className="p-2 -ml-1 text-slate-600 hover:bg-slate-100 rounded-xl lg:hidden shrink-0 active:scale-95 transition-transform"
                            aria-label="Open Navigation Menu"
                        >
                            <Menu className="w-5 h-5" />
                        </button>

                        <div
                            className={`hidden xs:inline-flex sm:inline-flex items-center justify-center w-8 h-8 rounded-xl border shrink-0 ${currentAccent.chip}`}
                        >
                            <CurrentIcon className="w-4 h-4" />
                        </div>

                        <div className="min-w-0">
                            <h1 className="text-sm sm:text-base md:text-lg font-extrabold text-slate-900 truncate tracking-tight">
                                {currentTitle}
                            </h1>
                        </div>
                    </div>

                    {/* Header Right Actions */}
                    <div className="flex items-center gap-1.5 sm:gap-2.5 shrink-0">
                        {!isInstalled && (
                            <button
                                type="button"
                                onClick={handleInstallClick}
                                className="flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 bg-indigo-50 border border-indigo-200/80 hover:bg-indigo-100 text-indigo-700 text-xs font-bold rounded-xl transition-colors cursor-pointer"
                                title="Install App to your device"
                            >
                                <Download className="w-3.5 h-3.5" />
                                <span className="hidden sm:inline">Install App</span>
                            </button>
                        )}

                        <div className="flex items-center gap-2 bg-slate-50 border border-slate-200/80 rounded-full pl-1 pr-2.5 py-1">
                            <div className="w-7 h-7 rounded-full bg-gradient-to-br from-indigo-600 to-violet-600 text-white flex items-center justify-center font-bold text-xs shadow-xs shrink-0">
                                {user?.name
                                    ?.split(' ')
                                    .map((n) => n[0])
                                    .join('')
                                    .toUpperCase()
                                    .slice(0, 2) || 'U'}
                            </div>
                            <span className="text-xs font-bold text-slate-700 hidden md:block max-w-[120px] truncate">
                                {user?.name || 'User'}
                            </span>
                        </div>

                        <button
                            type="button"
                            onClick={() => {
                                logout();
                                window.location.href = '/login';
                            }}
                            className="inline-flex items-center gap-1 text-xs px-2.5 sm:px-3 py-1.5 bg-slate-100 hover:bg-rose-50 hover:text-rose-700 text-slate-700 rounded-xl font-bold transition-colors shrink-0 cursor-pointer"
                        >
                            <LogOut className="w-3.5 h-3.5 hidden sm:inline" />
                            Logout
                        </button>
                    </div>
                </header>

                {/* Dynamic Page Content (Extra bottom padding on mobile so content never hides behind Bottom Dock) */}
                <main className="px-3.5 py-4 sm:px-5 sm:py-5 md:px-7 md:py-6 pb-24 lg:pb-8 flex-1 w-full max-w-full min-w-0 flex flex-col">
                    <Outlet />
                </main>
            </div>

            {/* Floating Scroll-To-Top Helper Button */}
            {showScrollTop && (
                <button
                    type="button"
                    onClick={handleScrollToTop}
                    aria-label="Scroll to top"
                    className="fixed bottom-[5.25rem] right-3.5 lg:bottom-6 lg:right-6 z-30 no-print flex items-center gap-1.5 px-3 py-2.5 rounded-full bg-slate-900/90 hover:bg-indigo-600 text-white shadow-lg shadow-slate-900/20 backdrop-blur-md text-xs font-bold transition-all active:scale-95 cursor-pointer"
                >
                    <ArrowUp className="w-4 h-4" />
                    <span className="hidden sm:inline">Top</span>
                </button>
            )}

            {/* Mobile Sticky Bottom Navigation Dock (Thumb-Friendly UX) */}
            <nav
                aria-label="Mobile Quick Navigation"
                className="lg:hidden fixed bottom-0 inset-x-0 z-40 bg-white/95 backdrop-blur-xl border-t border-slate-200/90 shadow-[0_-10px_28px_-6px_rgba(15,23,42,0.12)] px-1.5 pt-1.5 pb-[calc(0.4rem+env(safe-area-inset-bottom))] no-print mobile-bottom-dock"
            >
                <div className="grid grid-cols-5 items-center gap-1 max-w-lg mx-auto">
                    {leftDockItems.map((item) => {
                        const Icon = item.icon;
                        const accent = MODULE_ACCENTS[item.id] || MODULE_ACCENTS.dashboard;
                        return (
                            <NavLink
                                key={item.id}
                                to={item.path}
                                end={item.path === '/'}
                                onClick={closeMobileDrawers}
                                className={({ isActive }) =>
                                    `flex flex-col items-center justify-center py-1.5 px-1 rounded-2xl transition-all active:scale-95 ${
                                        isActive
                                            ? 'text-indigo-700 font-bold'
                                            : 'text-slate-500 hover:text-slate-800 font-semibold'
                                    }`
                                }
                            >
                                {({ isActive }) => (
                                    <>
                                        <div
                                            className={`p-1.5 rounded-xl transition-all ${
                                                isActive
                                                    ? `${accent.chip} border shadow-xs`
                                                    : 'bg-transparent'
                                            }`}
                                        >
                                            <Icon className="w-[18px] h-[18px]" />
                                        </div>
                                        <span className="text-[10px] leading-tight mt-0.5 truncate max-w-full">
                                            {accent.shortLabel || item.title}
                                        </span>
                                    </>
                                )}
                            </NavLink>
                        );
                    })}

                    {/* Center Elevated Quick Launcher Button */}
                    <button
                        type="button"
                        onClick={() => setIsQuickSheetOpen((prev) => !prev)}
                        className="flex flex-col items-center justify-center -mt-3.5 focus:outline-none cursor-pointer group"
                        aria-label="Open All Modules & Quick Actions"
                    >
                        <div
                            className={`w-12 h-12 rounded-2xl flex items-center justify-center shadow-lg transition-all active:scale-95 ${
                                isQuickSheetOpen
                                    ? 'bg-slate-900 text-white rotate-90 shadow-slate-900/30'
                                    : 'bg-gradient-to-tr from-indigo-600 via-indigo-500 to-violet-600 text-white shadow-indigo-500/35 ring-4 ring-white'
                            }`}
                        >
                            {isQuickSheetOpen ? (
                                <X className="w-5 h-5" />
                            ) : (
                                <LayoutGrid className="w-5 h-5" />
                            )}
                        </div>
                        <span
                            className={`text-[10px] font-extrabold mt-1 ${
                                isQuickSheetOpen ? 'text-slate-900' : 'text-indigo-700'
                            }`}
                        >
                            Modules
                        </span>
                    </button>

                    {rightDockItems.map((item) => {
                        const Icon = item.icon;
                        const accent = MODULE_ACCENTS[item.id] || MODULE_ACCENTS.dashboard;
                        return (
                            <NavLink
                                key={item.id}
                                to={item.path}
                                end={item.path === '/'}
                                onClick={closeMobileDrawers}
                                className={({ isActive }) =>
                                    `flex flex-col items-center justify-center py-1.5 px-1 rounded-2xl transition-all active:scale-95 ${
                                        isActive
                                            ? 'text-indigo-700 font-bold'
                                            : 'text-slate-500 hover:text-slate-800 font-semibold'
                                    }`
                                }
                            >
                                {({ isActive }) => (
                                    <>
                                        <div
                                            className={`p-1.5 rounded-xl transition-all ${
                                                isActive
                                                    ? `${accent.chip} border shadow-xs`
                                                    : 'bg-transparent'
                                            }`}
                                        >
                                            <Icon className="w-[18px] h-[18px]" />
                                        </div>
                                        <span className="text-[10px] leading-tight mt-0.5 truncate max-w-full">
                                            {accent.shortLabel || item.title}
                                        </span>
                                    </>
                                )}
                            </NavLink>
                        );
                    })}
                </div>
            </nav>

            {/* Mobile Quick Modules & Actions Bottom Sheet */}
            {isQuickSheetOpen && (
                <div className="lg:hidden fixed inset-x-0 bottom-0 z-50 bg-white rounded-t-3xl shadow-2xl border-t border-slate-200 max-h-[80vh] overflow-y-auto pb-[calc(1.25rem+env(safe-area-inset-bottom))] no-print">
                    <div className="sticky top-0 bg-white/95 backdrop-blur-md z-10 px-5 pt-3 pb-3 border-b border-slate-100">
                        <div className="w-10 h-1 bg-slate-200 rounded-full mx-auto mb-3" />
                        <div className="flex items-center justify-between">
                            <div>
                                <h2 className="text-sm font-extrabold text-slate-900">
                                    All Rudra ERP Modules
                                </h2>
                                <p className="text-[11px] font-medium text-slate-500">
                                    Switch section or run quick mobile actions
                                </p>
                            </div>
                            <button
                                type="button"
                                onClick={() => setIsQuickSheetOpen(false)}
                                className="p-2 rounded-xl bg-slate-100 text-slate-600 hover:bg-slate-200 cursor-pointer"
                                aria-label="Close Quick Modules"
                            >
                                <X className="w-4 h-4" />
                            </button>
                        </div>
                    </div>

                    <div className="p-4 space-y-4">
                        {/* Quick Action Buttons Strip */}
                        <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
                            <button
                                type="button"
                                onClick={() => {
                                    handleScrollToTop();
                                    setIsQuickSheetOpen(false);
                                }}
                                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-100 text-slate-700 text-xs font-bold shrink-0 active:scale-95"
                            >
                                <ArrowUp className="w-3.5 h-3.5 text-indigo-600" />
                                Scroll Top
                            </button>

                            {!isInstalled && (
                                <button
                                    type="button"
                                    onClick={() => {
                                        setIsQuickSheetOpen(false);
                                        handleInstallClick();
                                    }}
                                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-indigo-50 border border-indigo-200 text-indigo-700 text-xs font-bold shrink-0 active:scale-95"
                                >
                                    <Download className="w-3.5 h-3.5" />
                                    Install App
                                </button>
                            )}

                            <button
                                type="button"
                                onClick={() => {
                                    logout();
                                    window.location.href = '/login';
                                }}
                                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-bold shrink-0 active:scale-95"
                            >
                                <LogOut className="w-3.5 h-3.5" />
                                Logout
                            </button>
                        </div>

                        {/* Color-Coded All Modules Grid */}
                        <div className="grid grid-cols-3 gap-2.5">
                            {navItems.map((item) => {
                                const Icon = item.icon;
                                const accent = MODULE_ACCENTS[item.id] || MODULE_ACCENTS.dashboard;
                                const isActive = location.pathname === item.path;
                                return (
                                    <NavLink
                                        key={item.id}
                                        to={item.path}
                                        end={item.path === '/'}
                                        onClick={closeMobileDrawers}
                                        className={`flex flex-col items-center justify-center text-center gap-2 p-3 rounded-2xl border transition-all active:scale-95 ${
                                            isActive
                                                ? accent.activeTile
                                                : 'bg-slate-50/80 border-slate-200/80 text-slate-700 hover:bg-white'
                                        }`}
                                    >
                                        <div
                                            className={`w-9 h-9 rounded-xl flex items-center justify-center border ${
                                                isActive
                                                    ? 'bg-white/20 border-white/25 text-white'
                                                    : accent.chip
                                            }`}
                                        >
                                            <Icon className="w-4 h-4" />
                                        </div>
                                        <span className="text-[11px] font-bold leading-tight line-clamp-1">
                                            {accent.shortLabel || item.title}
                                        </span>
                                    </NavLink>
                                );
                            })}
                        </div>

                        <button
                            type="button"
                            onClick={() => {
                                setIsQuickSheetOpen(false);
                                setIsMobileOpen(true);
                            }}
                            className="w-full flex items-center justify-between px-4 py-3 rounded-2xl bg-slate-900 text-white text-xs font-bold cursor-pointer"
                        >
                            <span>Open Full List Menu</span>
                            <ChevronRight className="w-4 h-4 text-slate-400" />
                        </button>
                    </div>
                </div>
            )}

            {/* PWA Install Guidance Modal */}
            {showInstallGuide && (
                <div className="fixed inset-0 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4 z-50 no-print">
                    <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-slate-200">
                        <div className="flex items-center justify-between pb-3 border-b border-slate-100">
                            <div className="flex items-center gap-2.5">
                                <div className="p-2 bg-indigo-50 text-indigo-600 rounded-xl border border-indigo-100">
                                    <Download className="w-5 h-5" />
                                </div>
                                <h3 className="font-extrabold text-slate-900 text-base">
                                    Install Rudra ERP App
                                </h3>
                            </div>
                            <button
                                type="button"
                                onClick={() => setShowInstallGuide(false)}
                                className="text-slate-400 hover:text-slate-600 p-1 rounded-lg"
                            >
                                <X className="w-5 h-5" />
                            </button>
                        </div>

                        <div className="py-4 space-y-3 text-xs sm:text-sm text-slate-600">
                            <p className="font-semibold text-slate-700">
                                Rudra ERP ko apne device par native app ki tarah install karne ke steps:
                            </p>

                            <div className="bg-slate-50 p-3 rounded-xl border border-slate-100 space-y-1">
                                <span className="font-bold text-slate-800 block text-xs">
                                    Android / Chrome Browser:
                                </span>
                                <p className="text-xs text-slate-600">
                                    Browser ke top-right 3 dots par tap karein aur{' '}
                                    <strong className="text-indigo-600">&quot;Install app&quot;</strong> ya{' '}
                                    <strong className="text-indigo-600">&quot;Add to Home screen&quot;</strong> select karein.
                                </p>
                            </div>

                            <div className="bg-slate-50 p-3 rounded-xl border border-slate-100 space-y-1">
                                <span className="font-bold text-slate-800 block text-xs">
                                    iPhone / iPad (Safari):
                                </span>
                                <p className="text-xs text-slate-600">
                                    Niche <strong>Share</strong> button tap karein aur scroll karke{' '}
                                    <strong className="text-indigo-600">&quot;Add to Home Screen&quot;</strong> par tap karein.
                                </p>
                            </div>

                            <div className="bg-slate-50 p-3 rounded-xl border border-slate-100 space-y-1">
                                <span className="font-bold text-slate-800 block text-xs">
                                    PC / Laptop (Chrome / Edge):
                                </span>
                                <p className="text-xs text-slate-600">
                                    Browser address bar ke right side me{' '}
                                    <strong className="text-indigo-600">Install icon</strong> par click karein.
                                </p>
                            </div>
                        </div>

                        <button
                            type="button"
                            onClick={() => setShowInstallGuide(false)}
                            className="w-full py-2.5 bg-gradient-to-r from-indigo-600 to-violet-600 hover:from-indigo-700 hover:to-violet-700 text-white font-bold rounded-xl text-xs transition-all cursor-pointer"
                        >
                            Got It
                        </button>
                    </div>
                </div>
            )}
        </div>
    );
}
