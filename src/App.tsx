import { HashRouter, NavLink, Route, Routes } from 'react-router-dom';
import { UpdateBanner } from './ui/UpdateBanner';
import ClientList from './pages/ClientList';
import ClientForm from './pages/ClientForm';
import ClientDetail from './pages/ClientDetail';
import Settings from './pages/Settings';
import Methodik from './pages/Methodik';
import { cx } from './ui/kit';
import SyncStatus from './ui/SyncStatus';
import { useTheme } from './ui/theme';

function ThemeButton() {
  const { dark, setMode } = useTheme();
  return (
    <button type="button" onClick={() => setMode(dark ? 'light' : 'dark')} aria-label={dark ? 'Hell schalten' : 'Dunkel schalten'}
      className="flex h-9 w-9 items-center justify-center rounded-xl text-lg text-slate-600 hover:bg-slate-100">{dark ? '☀️' : '🌙'}</button>
  );
}

const nav = [
  { to: '/', label: 'Klienten', icon: '👥', end: true },
  { to: '/methodik', label: 'Methodik', icon: '📚' },
  { to: '/einstellungen', label: 'Einstellungen', icon: '⚙️' },
];

export default function App() {
  return (
    <HashRouter>
      <div className="min-h-screen md:flex">
        <aside className="hidden w-56 shrink-0 border-r border-slate-200 bg-card md:block">
          <div className="sticky top-0 p-4">
            <div className="mb-6 flex items-center gap-2 text-lg font-bold text-brand-700"><img src="./favicon.svg" className="h-8 w-8" alt="" /> Coaching</div>
            <nav className="space-y-1">
              {nav.map(n => (
                <NavLink key={n.to} to={n.to} end={n.end}
                  className={({ isActive }) => cx('flex items-center gap-2 rounded-xl px-3 py-2 text-sm font-medium', isActive ? 'bg-brand-50 text-brand-700' : 'text-slate-600 hover:bg-slate-50')}>
                  <span>{n.icon}</span>{n.label}
                </NavLink>
              ))}
            </nav>
            <div className="mt-6"><SyncStatus /></div>
            <div className="mt-3"><ThemeButton /></div>
          </div>
        </aside>
        <div className="flex min-w-0 flex-1 flex-col">
          <header className="safe-top sticky top-0 z-20 flex items-center justify-between border-b border-slate-200 bg-card/90 px-4 py-2 backdrop-blur md:hidden">
            <div className="flex items-center gap-2 font-bold text-brand-700"><img src="./favicon.svg" className="h-7 w-7" alt="" /> Coaching</div>
            <div className="flex items-center gap-1"><SyncStatus compact /><ThemeButton /></div>
          </header>
          <main className="mx-auto w-full min-w-0 max-w-6xl flex-1 overflow-x-hidden p-4 pb-28 md:p-8">
            <Routes>
              <Route path="/" element={<ClientList />} />
              <Route path="/klient/neu" element={<ClientForm />} />
              <Route path="/klient/:id/bearbeiten" element={<ClientForm />} />
              <Route path="/klient/:id/*" element={<ClientDetail />} />
              <Route path="/methodik" element={<Methodik />} />
              <Route path="/einstellungen" element={<Settings />} />
            </Routes>
          </main>
          <nav className="safe-bottom fixed inset-x-0 bottom-0 z-20 grid grid-cols-3 border-t border-slate-200 bg-card/95 backdrop-blur md:hidden">
            {nav.map(n => (
              <NavLink key={n.to} to={n.to} end={n.end}
                className={({ isActive }) => cx('flex flex-col items-center py-2 text-xs font-medium', isActive ? 'text-brand-700' : 'text-slate-500')}>
                <span className="text-xl">{n.icon}</span>{n.label}
              </NavLink>
            ))}
          </nav>
        </div>
      </div>
      <UpdateBanner />
    </HashRouter>
  );
}
