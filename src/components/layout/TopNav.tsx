import { useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Menu, Terminal, User as UserIcon, X } from 'lucide-react';
import { AppView } from '../../types/game';

interface TopNavProps {
  activeView: AppView;
  isAuthenticated: boolean;
  playerName?: string;
  onNavigate: (view: AppView) => void;
  onOpenAuth: () => void;
}

const NAV_ITEMS: Array<{ view: AppView; label: string }> = [
  { view: 'home', label: 'Home' },
  { view: 'library', label: 'Games' },
  { view: 'daily', label: 'Daily Challenge' },
  { view: 'achievements', label: 'Achievements' },
  { view: 'leaderboard', label: 'Leaderboard' },
  { view: 'dashboard', label: 'Profile' },
];

export function TopNav({
  activeView,
  isAuthenticated,
  playerName,
  onNavigate,
  onOpenAuth,
}: TopNavProps) {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const isNavActive = (view: AppView) => {
    if (view === 'library' && (activeView === 'levels' || activeView === 'play')) {
      return true;
    }
    return activeView === view;
  };

  const handleNavClick = (view: AppView) => {
    setMobileMenuOpen(false);
    onNavigate(view);
  };

  return (
    <header className="sticky top-0 z-40 border-b border-white/[0.08] bg-[#050914]/85 backdrop-blur-xl">
      <div className="mx-auto flex max-w-7xl items-center justify-between gap-8 px-4 py-3 sm:px-6 lg:px-8">
        {/* Zone 1: Single-line Brand Wordmark */}
        <button
          type="button"
          onClick={() => handleNavClick('home')}
          className="group inline-flex items-center gap-2.5 font-display text-lg font-bold tracking-tight text-white whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400 rounded-lg py-1"
        >
          <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-blue-400/30 bg-gradient-to-br from-blue-500/20 via-indigo-500/20 to-purple-500/20 text-blue-300 transition-transform duration-150 group-hover:scale-105">
            <Terminal className="w-4 h-4 shrink-0" aria-hidden="true" />
          </span>
          <span className="bg-gradient-to-r from-white via-slate-100 to-slate-300 bg-clip-text text-transparent">
            CODEQUEST
          </span>
        </button>

        {/* Zone 2: Clean Single-Line Navigation Links */}
        <nav
          aria-label="Primary navigation"
          className="hidden md:flex items-center gap-7 text-sm font-medium"
        >
          {NAV_ITEMS.map((item) => {
            const active = isNavActive(item.view);
            return (
              <button
                key={item.view}
                type="button"
                onClick={() => handleNavClick(item.view)}
                className={`relative py-2 whitespace-nowrap shrink-0 transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400 rounded ${
                  active ? 'text-white' : 'text-slate-400 hover:text-slate-100'
                }`}
              >
                {item.label}
                {active && (
                  <motion.span
                    layoutId="topnav-active-underline"
                    transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
                    aria-hidden="true"
                    className="absolute inset-x-0 -bottom-0.5 h-0.5 rounded-full bg-gradient-to-r from-blue-400 via-indigo-400 to-purple-400"
                  />
                )}
              </button>
            );
          })}
        </nav>

        {/* Zone 3: Sign In / Profile Primary Action + Mobile Menu Trigger */}
        <div className="flex items-center gap-3 shrink-0">
          {isAuthenticated ? (
            <button
              type="button"
              onClick={() => handleNavClick('dashboard')}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs sm:text-sm font-semibold text-white rounded-xl bg-gradient-to-r from-blue-600 via-indigo-600 to-purple-600 hover:from-blue-500 hover:to-purple-500 transition-all duration-150 hover:-translate-y-px shadow-md shadow-indigo-950/60 whitespace-nowrap shrink-0 max-w-[168px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400"
            >
              <UserIcon className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">{playerName || 'Profile'}</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => {
                setMobileMenuOpen(false);
                onOpenAuth();
              }}
              className="px-4 py-2 text-xs sm:text-sm font-semibold text-white rounded-xl bg-gradient-to-r from-blue-600 via-indigo-600 to-purple-600 hover:from-blue-500 hover:to-purple-500 transition-all duration-150 hover:-translate-y-px shadow-md shadow-indigo-950/60 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400"
            >
              Sign In
            </button>
          )}

          <button
            type="button"
            aria-label={mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
            aria-expanded={mobileMenuOpen}
            onClick={() => setMobileMenuOpen((v) => !v)}
            className="md:hidden inline-flex items-center justify-center w-10 h-10 rounded-xl border border-white/[0.1] bg-[#0B1224] text-slate-300 hover:text-white hover:border-indigo-400/40 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400"
          >
            {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>
      </div>

      {/* Mobile Drawer */}
      <AnimatePresence>
        {mobileMenuOpen && (
          <motion.nav
            aria-label="Mobile navigation"
            initial={{ opacity: 0, y: -6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
            className="md:hidden border-t border-white/[0.08] bg-[#070D1D]/95 backdrop-blur-xl px-4 py-3 space-y-1"
          >
            {NAV_ITEMS.map((item) => {
              const active = isNavActive(item.view);
              return (
                <button
                  key={item.view}
                  type="button"
                  onClick={() => handleNavClick(item.view)}
                  className={`flex items-center justify-between w-full text-left px-3.5 py-2.5 min-h-[44px] rounded-xl text-sm font-medium transition-colors ${
                    active
                      ? 'bg-gradient-to-r from-indigo-500/20 to-blue-500/15 text-white border border-indigo-500/30'
                      : 'text-slate-300 hover:bg-white/[0.04] hover:text-white'
                  }`}
                >
                  <span>{item.label}</span>
                  {active && (
                    <span className="text-xs font-medium text-indigo-300">Active</span>
                  )}
                </button>
              );
            })}
          </motion.nav>
        )}
      </AnimatePresence>
    </header>
  );
}
