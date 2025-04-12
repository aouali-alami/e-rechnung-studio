import { Component, type ErrorInfo, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import {
  createBrowserRouter,
  Navigate,
  Outlet,
  RouterProvider,
  useLocation,
} from 'react-router-dom';
import { AppShell } from './components/layout/AppShell';
import { Button, EmptyState, LinkButton, Skeleton } from './components/ui/primitives';
import { useAuth } from './lib/auth';
import i18n from './lib/i18n';
import { ArchivePage } from './pages/ArchivePage';
import { AcceptInvitationPage, LoginPage, SignUpPage } from './pages/AuthPages';
import { DashboardPage } from './pages/DashboardPage';
import { InvoiceDetailPage } from './pages/InvoiceDetailPage';
import { InvoiceEditorPage } from './pages/InvoiceEditorPage';
import { InvoicesPage } from './pages/InvoicesPage';
import { CustomersPage, ProductsPage } from './pages/MasterDataPages';
import { OnboardingPage } from './pages/OnboardingPage';
import { ReceivedDetailPage, ReceivedListPage } from './pages/ReceivedPages';
import { SettingsPage } from './pages/SettingsPage';
import { ValidatePage } from './pages/ValidatePage';

/** Catches render errors so one broken view does not take down the app. */
export class ErrorBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null };

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error(error, info.componentStack);
  }

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <EmptyState
        title={i18n.t('errors.boundaryTitle')}
        text={i18n.t('errors.boundaryText')}
        action={
          <Button onClick={() => this.setState({ error: null })}>{i18n.t('common.retry')}</Button>
        }
      />
    );
  }
}

function RequireSession() {
  const { session, loading } = useAuth();
  const location = useLocation();
  if (loading) {
    return (
      <div className="mx-auto max-w-content space-y-4 px-6 py-10" aria-busy>
        <Skeleton className="h-9 w-64" />
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }
  if (!session) return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  return (
    <ErrorBoundary>
      <Outlet />
    </ErrorBoundary>
  );
}

function NotFound() {
  const { t } = useTranslation();
  return (
    <EmptyState
      title={t('errors.notFound')}
      text={t('errors.notFoundText')}
      action={<LinkButton to="/">{t('nav.dashboard')}</LinkButton>}
    />
  );
}

const router = createBrowserRouter([
  { path: '/login', element: <LoginPage /> },
  { path: '/signup', element: <SignUpPage /> },
  { path: '/invitation', element: <AcceptInvitationPage /> },
  {
    element: <RequireSession />,
    children: [
      {
        element: <AppShell />,
        children: [
          { index: true, element: <DashboardPage /> },
          { path: 'onboarding', element: <OnboardingPage /> },
          { path: 'invoices', element: <InvoicesPage /> },
          { path: 'invoices/new', element: <InvoiceEditorPage /> },
          { path: 'invoices/:id', element: <InvoiceDetailPage /> },
          { path: 'invoices/:id/edit', element: <InvoiceEditorPage /> },
          { path: 'received', element: <ReceivedListPage /> },
          { path: 'received/:id', element: <ReceivedDetailPage /> },
          { path: 'validate', element: <ValidatePage /> },
          { path: 'customers', element: <CustomersPage /> },
          { path: 'products', element: <ProductsPage /> },
          { path: 'archive', element: <ArchivePage /> },
          { path: 'settings', element: <SettingsPage /> },
          { path: '*', element: <NotFound /> },
        ],
      },
    ],
  },
]);

export function App() {
  return <RouterProvider router={router} />;
}
