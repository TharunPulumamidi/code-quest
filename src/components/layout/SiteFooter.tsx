import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { ArrowRight, Check, Copy, Terminal, X } from 'lucide-react';
import { AppView, GameId } from '../../types/game';

type FooterModalTopic = 'about' | 'contact' | 'privacy' | 'terms';

interface SiteFooterProps {
  onNavigate: (view: AppView) => void;
  onSelectGame?: (gameId: GameId) => void;
}

const MODAL_CONTENT: Record<
  FooterModalTopic,
  { title: string; subtitle: string; paragraphs: string[] }
> = {
  about: {
    title: 'About CODEQUEST',
    subtitle: 'Interactive C Programming Puzzle Arena',
    paragraphs: [
      'CODEQUEST turns core C programming concepts—pointers, loops, recursion, memory safety, and algorithmic thinking—into five playable puzzle games spanning 100 progressive levels.',
      'Each mode targets a distinct developer skill: Bug Hunter (line-by-line debugging), Output Master (execution tracing), Code Jumble (control-flow ordering), Missing Code (syntax keystones), and Algorithm Escape (grid programming).',
      'Earn XP, unlock up to 3 stars per level, complete three randomized Daily Missions every day, and climb rank tiers from Novice Compiler to Grandmaster Coder.',
    ],
  },
  contact: {
    title: 'Contact & Support',
    subtitle: 'Questions, Bug Reports & Feedback',
    paragraphs: [
      'Have feedback on a C puzzle level, found a visual bug, or need help with your CODEQUEST account?',
      'Reach our curriculum and engineering team directly at support@codequest.app. If you experience authentication or cloud sync issues, include the email address associated with your profile.',
    ],
  },
  privacy: {
    title: 'Privacy Policy',
    subtitle: 'How CODEQUEST Handles Your Data',
    paragraphs: [
      'Authentication is handled securely through Firebase Authentication (Email/Password and Google Sign-In). CODEQUEST never accesses or stores plain-text passwords.',
      'When signed in, your display name, XP, completed levels, stars, achievements, and daily mission progress are stored strictly inside your private Firestore profile document protected by owner-only security rules.',
      'If you play as a guest without signing in, session progress is stored only in your browser localStorage and never leaves your device.',
    ],
  },
  terms: {
    title: 'Terms of Service',
    subtitle: 'Platform Guidelines & Fair Play',
    paragraphs: [
      'CODEQUEST is provided for educational programming practice and skill building. All 100 C challenges and progression mechanics are designed for individual learning.',
      'Please keep account display names respectful and refrain from attempting automated score manipulation or tampering with client progression state.',
      'You may reset your progression at any time from your Profile Dashboard.',
    ],
  },
};

const FOOTER_GAMES: Array<{ id: GameId; label: string }> = [
  { id: 'bug-hunter', label: 'Bug Hunter' },
  { id: 'output-master', label: 'Output Master' },
  { id: 'code-jumble', label: 'Code Jumble' },
  { id: 'missing-code', label: 'Missing Code' },
  { id: 'algorithm-escape', label: 'Algorithm Escape' },
];

export function SiteFooter({ onNavigate, onSelectGame }: SiteFooterProps) {
  const [activeTopic, setActiveTopic] = useState<FooterModalTopic | null>(null);
  const [copiedEmail, setCopiedEmail] = useState(false);

  useEffect(() => {
    if (!activeTopic) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setActiveTopic(null);
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [activeTopic]);

  const handleCopyEmail = async () => {
    try {
      await navigator.clipboard.writeText('support@codequest.app');
      setCopiedEmail(true);
      window.setTimeout(() => setCopiedEmail(false), 2000);
    } catch {
      // Clipboard unavailable in restricted context
    }
  };

  const activeData = activeTopic ? MODAL_CONTENT[activeTopic] : null;

  return (
    <>
      <footer className="mt-14 border-t border-white/[0.08] bg-[#040711]">
        <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-8 pb-8 border-b border-white/[0.06]">
            {/* Brand & Platform Summary */}
            <div className="lg:col-span-5 space-y-3">
              <button
                type="button"
                onClick={() => onNavigate('home')}
                className="inline-flex items-center gap-2.5 font-display text-base font-bold tracking-tight text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400 rounded-md"
              >
                <span className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-blue-400/25 bg-blue-500/15 text-blue-300">
                  <Terminal className="w-3.5 h-3.5" aria-hidden="true" />
                </span>
                <span>CODEQUEST</span>
              </button>
              <p className="text-xs sm:text-sm text-slate-400 leading-relaxed max-w-sm">
                Interactive C programming puzzle arena featuring five distinct game modes, 100 progressive challenges, and verified cloud progression.
              </p>
              <button
                type="button"
                onClick={() => onNavigate('library')}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-300 hover:text-white transition-colors"
              >
                Explore Game Library
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>

            {/* Navigation Column */}
            <div className="lg:col-span-2 space-y-3">
              <h3 className="font-display text-xs font-semibold text-slate-200 tracking-wide">
                Platform
              </h3>
              <ul className="space-y-2 text-xs text-slate-400">
                {(
                  [
                    { view: 'home', label: 'Home' },
                    { view: 'library', label: 'Games' },
                    { view: 'daily', label: 'Daily Challenge' },
                    { view: 'achievements', label: 'Achievements' },
                    { view: 'leaderboard', label: 'Leaderboard' },
                    { view: 'dashboard', label: 'Profile' },
                  ] as const
                ).map((item) => (
                  <li key={item.view}>
                    <button
                      type="button"
                      onClick={() => onNavigate(item.view)}
                      className="hover:text-white transition-colors"
                    >
                      {item.label}
                    </button>
                  </li>
                ))}
              </ul>
            </div>

            {/* Game Modes Column */}
            <div className="lg:col-span-3 space-y-3">
              <h3 className="font-display text-xs font-semibold text-slate-200 tracking-wide">
                Game Modes
              </h3>
              <ul className="space-y-2 text-xs text-slate-400">
                {FOOTER_GAMES.map((game) => (
                  <li key={game.id}>
                    <button
                      type="button"
                      onClick={() =>
                        onSelectGame ? onSelectGame(game.id) : onNavigate('library')
                      }
                      className="hover:text-white transition-colors"
                    >
                      {game.label}
                    </button>
                  </li>
                ))}
              </ul>
            </div>

            {/* Info & Legal Column */}
            <div className="lg:col-span-2 space-y-3">
              <h3 className="font-display text-xs font-semibold text-slate-200 tracking-wide">
                Resources
              </h3>
              <ul className="space-y-2 text-xs text-slate-400">
                <li>
                  <button
                    type="button"
                    onClick={() => setActiveTopic('about')}
                    className="hover:text-white transition-colors"
                  >
                    About
                  </button>
                </li>
                <li>
                  <button
                    type="button"
                    onClick={() => setActiveTopic('contact')}
                    className="hover:text-white transition-colors"
                  >
                    Contact
                  </button>
                </li>
                <li>
                  <button
                    type="button"
                    onClick={() => setActiveTopic('privacy')}
                    className="hover:text-white transition-colors"
                  >
                    Privacy Policy
                  </button>
                </li>
                <li>
                  <button
                    type="button"
                    onClick={() => setActiveTopic('terms')}
                    className="hover:text-white transition-colors"
                  >
                    Terms of Service
                  </button>
                </li>
              </ul>
            </div>
          </div>

          <div className="pt-6 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-slate-500">
            <span>© {new Date().getFullYear()} CODEQUEST · Interactive C Programming Arena</span>
            <span>5 Modes · 100 Levels · Guest & Cloud Sync</span>
          </div>
        </div>
      </footer>

      <AnimatePresence>
        {activeTopic && activeData && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16 }}
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4"
            role="dialog"
            aria-modal="true"
            aria-labelledby="footer-modal-title"
            onClick={() => setActiveTopic(null)}
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.97, y: 8 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.97, y: 8 }}
              transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
              className="w-full max-w-lg rounded-2xl border border-white/[0.1] bg-[#0B1224] p-6 sm:p-7 shadow-2xl shadow-indigo-950/60"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-start justify-between gap-4 mb-4">
                <div>
                  <div className="text-xs font-medium text-indigo-300 mb-1">
                    {activeData.subtitle}
                  </div>
                  <h2
                    id="footer-modal-title"
                    className="font-display text-xl font-bold text-white"
                  >
                    {activeData.title}
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => setActiveTopic(null)}
                  aria-label="Close modal"
                  className="rounded-lg p-1.5 text-slate-400 hover:text-white hover:bg-slate-800 transition-colors"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="space-y-3 text-sm leading-relaxed text-slate-300">
                {activeData.paragraphs.map((text, index) => (
                  <p key={index}>{text}</p>
                ))}
              </div>

              {activeTopic === 'contact' && (
                <div className="mt-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/[0.08] bg-[#070B16] px-4 py-3">
                  <span className="font-mono text-xs sm:text-sm text-indigo-300">
                    support@codequest.app
                  </span>
                  <button
                    type="button"
                    onClick={handleCopyEmail}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-[#101933] px-3 py-1.5 text-xs font-medium text-slate-200 hover:text-white transition-colors"
                  >
                    {copiedEmail ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-emerald-400" />
                        Copied
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" />
                        Copy Email
                      </>
                    )}
                  </button>
                </div>
              )}

              <div className="mt-6 flex justify-end">
                <button
                  type="button"
                  onClick={() => setActiveTopic(null)}
                  className="rounded-xl bg-gradient-to-r from-blue-600 via-indigo-600 to-purple-600 hover:from-blue-500 hover:to-purple-500 px-4 py-2 text-xs font-semibold text-white transition-all"
                >
                  Close
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}
