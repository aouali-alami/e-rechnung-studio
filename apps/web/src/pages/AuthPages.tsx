import { zodResolver } from '@hookform/resolvers/zod';
import { type ReactNode, useState } from 'react';
import { useForm } from 'react-hook-form';
import { Trans, useTranslation } from 'react-i18next';
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router-dom';
import { z } from 'zod';
import { Brand, LanguageToggle } from '../components/layout/AppShell';
import { Button, ErrorNotice, Field, Input } from '../components/ui/primitives';
import { useAuth } from '../lib/auth';
import { ApiError } from '../lib/session';

function AuthLayout({
  title,
  intro,
  children,
  footer,
}: {
  title: string;
  intro?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
}) {
  return (
    <div className="flex min-h-screen flex-col bg-paper">
      <header className="flex items-center justify-between px-6 py-5">
        <Brand />
        <LanguageToggle />
      </header>
      <main className="flex flex-1 items-start justify-center px-4 pb-16 pt-6 sm:pt-16">
        <div className="w-full max-w-[26rem]">
          <h1 className="text-3xl">{title}</h1>
          {intro && <p className="mt-2 text-muted">{intro}</p>}
          <div className="mt-8 rounded-md border border-rule bg-surface p-6">{children}</div>
          {footer && <p className="mt-5 text-center text-sm text-muted">{footer}</p>}
        </div>
      </main>
    </div>
  );
}

const loginSchema = z.object({ email: z.string().email(), password: z.string().min(1) });

export function LoginPage() {
  const { t } = useTranslation();
  const { login, session } = useAuth();
  const navigate = useNavigate();
  const [error, setError] = useState<string | null>(null);
  const form = useForm<z.infer<typeof loginSchema>>({ resolver: zodResolver(loginSchema) });

  if (session) return <Navigate to="/" replace />;

  const submit = form.handleSubmit(async (values) => {
    setError(null);
    try {
      await login(values.email, values.password);
      navigate('/');
    } catch (cause) {
      setError(
        cause instanceof ApiError && cause.status === 401
          ? t('auth.wrongCredentials')
          : t('errors.generic'),
      );
    }
  });

  return (
    <AuthLayout
      title={t('auth.loginTitle')}
      intro={t('auth.loginIntro')}
      footer={
        <>
          {t('auth.noAccount')}{' '}
          <Link className="font-medium text-accent underline-offset-2 hover:underline" to="/signup">
            {t('auth.createAccount')}
          </Link>
        </>
      }
    >
      <form onSubmit={submit} className="space-y-4" noValidate>
        {error && <ErrorNotice title={error} />}
        <Field label={t('auth.email')} error={form.formState.errors.email && t('validation.email')}>
          {(props) => (
            <Input
              type="email"
              autoComplete="email"
              autoFocus
              {...props}
              {...form.register('email')}
            />
          )}
        </Field>
        <Field
          label={t('auth.password')}
          error={form.formState.errors.password && t('validation.required')}
        >
          {(props) => (
            <Input
              type="password"
              autoComplete="current-password"
              {...props}
              {...form.register('password')}
            />
          )}
        </Field>
        <Button
          type="submit"
          variant="primary"
          className="w-full"
          loading={form.formState.isSubmitting}
        >
          {t('auth.login')}
        </Button>
        <p className="text-sm text-muted">
          <Trans
            i18nKey="auth.demoHint"
            components={{ code: <code className="rounded bg-sunken px-1" /> }}
          />
        </p>
      </form>
    </AuthLayout>
  );
}

const signUpSchema = z.object({
  name: z.string().trim().min(1),
  organizationName: z.string().trim().min(1),
  email: z.string().email(),
  password: z.string().min(8),
});

export function SignUpPage() {
  const { t, i18n } = useTranslation();
  const { signUp, session } = useAuth();
  const navigate = useNavigate();
  const [error, setError] = useState<string | null>(null);
  // Set while signing up, so the redirect for signed-in visitors does not skip onboarding.
  const [signingUp, setSigningUp] = useState(false);
  const form = useForm<z.infer<typeof signUpSchema>>({ resolver: zodResolver(signUpSchema) });
  if (session && !signingUp) return <Navigate to="/" replace />;
  const errors = form.formState.errors;

  const submit = form.handleSubmit(async (values) => {
    setError(null);
    setSigningUp(true);
    try {
      await signUp({ ...values, locale: i18n.language?.startsWith('en') ? 'en' : 'de' });
      navigate('/onboarding');
    } catch (cause) {
      setSigningUp(false);
      setError(
        cause instanceof ApiError && cause.code === 'EMAIL_TAKEN'
          ? t('auth.emailTaken')
          : t('errors.generic'),
      );
    }
  });

  return (
    <AuthLayout
      title={t('auth.signUpTitle')}
      intro={t('auth.signUpIntro')}
      footer={
        <>
          {t('auth.haveAccount')}{' '}
          <Link className="font-medium text-accent underline-offset-2 hover:underline" to="/login">
            {t('auth.login')}
          </Link>
        </>
      }
    >
      <form onSubmit={submit} className="space-y-4" noValidate>
        {error && <ErrorNotice title={error} />}
        <Field
          label={t('auth.organizationName')}
          error={errors.organizationName && t('validation.required')}
          required
        >
          {(props) => (
            <Input
              autoComplete="organization"
              autoFocus
              {...props}
              {...form.register('organizationName')}
            />
          )}
        </Field>
        <Field label={t('auth.yourName')} error={errors.name && t('validation.required')} required>
          {(props) => <Input autoComplete="name" {...props} {...form.register('name')} />}
        </Field>
        <Field label={t('auth.email')} error={errors.email && t('validation.email')} required>
          {(props) => (
            <Input type="email" autoComplete="email" {...props} {...form.register('email')} />
          )}
        </Field>
        <Field
          label={t('auth.password')}
          hint={t('auth.passwordHint')}
          error={errors.password && t('validation.passwordLength')}
          required
        >
          {(props) => (
            <Input
              type="password"
              autoComplete="new-password"
              {...props}
              {...form.register('password')}
            />
          )}
        </Field>
        <Button
          type="submit"
          variant="primary"
          className="w-full"
          loading={form.formState.isSubmitting}
        >
          {t('auth.createAccount')}
        </Button>
      </form>
    </AuthLayout>
  );
}

const invitationSchema = z.object({ name: z.string().trim().min(1), password: z.string().min(8) });

export function AcceptInvitationPage() {
  const { t } = useTranslation();
  const { acceptInvitation } = useAuth();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const token = params.get('token') ?? '';
  const [error, setError] = useState<string | null>(null);
  const form = useForm<z.infer<typeof invitationSchema>>({
    resolver: zodResolver(invitationSchema),
  });

  const submit = form.handleSubmit(async (values) => {
    setError(null);
    try {
      await acceptInvitation({ token, ...values });
      navigate('/');
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : t('errors.generic'));
    }
  });

  return (
    <AuthLayout title={t('auth.invitationTitle')} intro={t('auth.invitationIntro')}>
      {!token ? (
        <ErrorNotice title={t('auth.invitationInvalid')} />
      ) : (
        <form onSubmit={submit} className="space-y-4" noValidate>
          {error && <ErrorNotice title={error} />}
          <Field
            label={t('auth.yourName')}
            error={form.formState.errors.name && t('validation.required')}
            required
          >
            {(props) => (
              <Input autoComplete="name" autoFocus {...props} {...form.register('name')} />
            )}
          </Field>
          <Field
            label={t('auth.password')}
            hint={t('auth.invitationPasswordHint')}
            error={form.formState.errors.password && t('validation.passwordLength')}
            required
          >
            {(props) => (
              <Input
                type="password"
                autoComplete="new-password"
                {...props}
                {...form.register('password')}
              />
            )}
          </Field>
          <Button
            type="submit"
            variant="primary"
            className="w-full"
            loading={form.formState.isSubmitting}
          >
            {t('auth.acceptInvitation')}
          </Button>
        </form>
      )}
    </AuthLayout>
  );
}
