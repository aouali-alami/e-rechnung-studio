import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { OrganizationForm } from '../components/OrganizationForm';
import { PageHeader } from '../components/ui/primitives';

/** First step after sign-up: the data every XRechnung needs from the seller. */
export function OnboardingPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  return (
    <div className="mx-auto max-w-4xl">
      <PageHeader title={t('onboarding.title')} description={t('onboarding.intro')} />
      <OrganizationForm
        sections="onboarding"
        submitLabel={t('onboarding.finish')}
        onSaved={() => navigate('/')}
      />
    </div>
  );
}
