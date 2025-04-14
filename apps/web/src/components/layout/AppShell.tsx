import * as DropdownMenu from '@radix-ui/react-dropdown-menu';
import * as RadixDialog from '@radix-ui/react-dialog';
import clsx from 'clsx';
import {
  Archive,
  Building2,
  ChevronsUpDown,
  FileCheck2,
  FileText,
  Inbox,
  LayoutDashboard,
  LogOut,
  Menu,
  Moon,
  Package,
  Settings,
  Sun,
  Users,
  X,
} from 'lucide-react';
import { type ReactNode, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { NavLink, Outlet, useLocation } from 'react-router-dom';
import { useAuth } from '../../lib/auth';

const NAV = [
  { to: '/', key: 'nav.dashboard', icon: LayoutDashboard, end: true },
  { to: '/invoices', key: 'nav.invoices', icon: FileText },
  { to: '/received', key: 'nav.received', icon: Inbox },
  { to: '/validate', key: 'nav.validate', icon: FileCheck2 },
  { to: '/customers', key: 'nav.customers', icon: Users },
  { to: '/products', key: 'nav.products', icon: Package },
  { to: '/archive', key: 'nav.archive', icon: Archive },
  { to: '/settings', key: 'nav.settings', icon: Settings },
] as const;

export function useTheme(): ['light' | 'dark', () => void] {
  const [theme, setTheme] = useState<'light' | 'dark'>(
    document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light',
  );
  const toggle = () => {
    const next = theme === 'dark' ? 'light' : 'dark';
    document.documentElement.dataset.theme = next;
    try {
      localStorage.setItem('ers-theme', next);
    } catch {
      // Storage may be unavailable (private mode); the theme still applies for this visit.
    }
    setTheme(next);
  };
  return [theme, toggle];
}

export function Brand({ className }: { className?: string }) {
  return (
    <span className={clsx('flex items-center gap-2 font-semibold', className)}>
      <svg viewBox="0 0 32 32" className="h-7 w-7 shrink-0" aria-hidden>
        <rect width="32" height="32" rx="7" fill="rgb(var(--accent))" />
        <path
          d="M10 8h9l5 5v11a1 1 0 0 1-1 1H10a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1z"
          fill="rgb(var(--surface))"
        />
        <path
          d="M12.5 18.5l2.5 2.5 5-5"
          stroke="rgb(var(--accent))"
          strokeWidth="2"
          fill="none"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
      eRechnung Studio
    </span>
  );
}

export function LanguageToggle({ className }: { className?: string }) {
  const { i18n, t } = useTranslation();
  const current = i18n.language?.startsWith('en') ? 'en' : 'de';
  return (
    <div
      role="group"
      aria-label={t('common.language')}
      className={clsx('inline-flex rounded border border-rule p-0.5 text-sm', className)}
    >
      {(['de', 'en'] as const).map((language) => (
        <button
          key={language}
          onClick={() => void i18n.changeLanguage(language)}
          aria-pressed={current === language}
          className={clsx(
            'rounded px-2 py-0.5',
            current === language ? 'bg-sunken font-medium text-ink' : 'text-muted hover:text-ink',
          )}
        >
          {language.toUpperCase()}
        </button>
      ))}
    </div>
  );
}

function Navigation({ onNavigate }: { onNavigate?: () => void }) {
  const { t } = useTranslation();
  return (
    <nav aria-label={t('nav.main')} className="space-y-0.5">
      {NAV.map(({ to, key, icon: Icon, ...rest }) => (
        <NavLink
          key={to}
          to={to}
          end={'end' in rest}
          onClick={onNavigate}
          className={({ isActive }) =>
            clsx(
              'flex items-center gap-3 rounded px-3 py-2 text-[0.9375rem]',
              isActive ? 'bg-accent-soft font-medium text-accent' : 'text-ink/85 hover:bg-sunken',
            )
          }
        >
          <Icon className="h-[18px] w-[18px] shrink-0" aria-hidden />
          {t(key)}
        </NavLink>
      ))}
    </nav>
  );
}

function OrganizationMenu() {
  const { session, switchOrganization, logout } = useAuth();
  const { t } = useTranslation();
  const [theme, toggleTheme] = useTheme();
  const current = session?.memberships.find(
    (membership) => membership.organizationId === session.organizationId,
  );
  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger className="flex w-full items-center gap-2.5 rounded px-2 py-2 text-left hover:bg-sunken">
        <Building2 className="h-5 w-5 shrink-0 text-muted" aria-hidden />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-medium">
            {current?.organizationName ?? '–'}
          </span>
          <span className="block truncate text-xs text-muted">
            {session?.user.name}, {t(`roles.${session?.role ?? 'VIEWER'}`)}
          </span>
        </span>
        <ChevronsUpDown className="h-4 w-4 shrink-0 text-muted" aria-hidden />
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content
          side="top"
          align="start"
          sideOffset={6}
          className="z-50 min-w-[15rem] rounded-md border border-rule bg-surface p-1 shadow-lg"
        >
          {session && session.memberships.length > 1 && (
            <>
              <DropdownMenu.Label className="px-2 py-1.5 text-xs text-muted">
                {t('nav.switchOrganization')}
              </DropdownMenu.Label>
              {session.memberships.map((membership) => (
                <DropdownMenu.Item
                  key={membership.organizationId}
                  onSelect={() => void switchOrganization(membership.organizationId)}
                  className="cursor-pointer rounded px-2 py-1.5 text-sm outline-none data-[highlighted]:bg-sunken"
                >
                  {membership.organizationName}
                </DropdownMenu.Item>
              ))}
              <DropdownMenu.Separator className="my-1 h-px bg-rule" />
            </>
          )}
          <DropdownMenu.Item
            onSelect={(event) => {
              event.preventDefault();
              toggleTheme();
            }}
            className="flex cursor-pointer items-center gap-2 rounded px-2 py-1.5 text-sm outline-none data-[highlighted]:bg-sunken"
          >
            {theme === 'dark' ? (
              <Sun className="h-4 w-4" aria-hidden />
            ) : (
              <Moon className="h-4 w-4" aria-hidden />
            )}
            {theme === 'dark' ? t('nav.lightMode') : t('nav.darkMode')}
          </DropdownMenu.Item>
          <DropdownMenu.Item
            onSelect={() => void logout()}
            className="flex cursor-pointer items-center gap-2 rounded px-2 py-1.5 text-sm outline-none data-[highlighted]:bg-sunken"
          >
            <LogOut className="h-4 w-4" aria-hidden />
            {t('nav.logout')}
          </DropdownMenu.Item>
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}

function SidebarContent({ onNavigate }: { onNavigate?: () => void }) {
  return (
    <div className="flex h-full flex-col gap-6 px-3 py-4">
      <div className="px-2">
        <Brand />
      </div>
      <div className="flex-1 overflow-y-auto">
        <Navigation onNavigate={onNavigate} />
      </div>
      <div className="space-y-3 border-t border-rule pt-3">
        <LanguageToggle className="mx-2" />
        <OrganizationMenu />
      </div>
    </div>
  );
}

/** Layout of the signed-in app: fixed sidebar on large screens, drawer on small ones. */
export function AppShell({ banner }: { banner?: ReactNode }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const location = useLocation();
  useEffect(() => setOpen(false), [location.pathname]);

  return (
    <div className="min-h-screen bg-paper">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-50 focus:rounded focus:bg-surface focus:px-3 focus:py-2"
      >
        {t('nav.skipToContent')}
      </a>
      <aside className="fixed inset-y-0 left-0 hidden w-64 border-r border-rule bg-surface lg:block">
        <SidebarContent />
      </aside>
      <header className="sticky top-0 z-30 flex h-14 items-center justify-between border-b border-rule bg-surface/95 px-4 backdrop-blur lg:hidden">
        <Brand />
        <RadixDialog.Root open={open} onOpenChange={setOpen}>
          <RadixDialog.Trigger
            className="rounded p-2 hover:bg-sunken"
            aria-label={t('nav.openMenu')}
          >
            <Menu className="h-5 w-5" aria-hidden />
          </RadixDialog.Trigger>
          <RadixDialog.Portal>
            <RadixDialog.Overlay className="fixed inset-0 z-40 bg-ink/30" />
            <RadixDialog.Content className="fixed inset-y-0 left-0 z-50 w-72 max-w-[85vw] border-r border-rule bg-surface">
              <RadixDialog.Title className="sr-only">{t('nav.main')}</RadixDialog.Title>
              <RadixDialog.Description className="sr-only">{t('nav.main')}</RadixDialog.Description>
              <RadixDialog.Close
                className="absolute right-3 top-4 rounded p-1 text-muted hover:text-ink"
                aria-label={t('common.close')}
              >
                <X className="h-5 w-5" aria-hidden />
              </RadixDialog.Close>
              <SidebarContent onNavigate={() => setOpen(false)} />
            </RadixDialog.Content>
          </RadixDialog.Portal>
        </RadixDialog.Root>
      </header>
      <main id="main" className="lg:pl-64">
        {banner}
        <div className="mx-auto max-w-content px-4 py-6 sm:px-6 lg:px-10 lg:py-8">
          <Outlet />
        </div>
      </main>
    </div>
  );
}
