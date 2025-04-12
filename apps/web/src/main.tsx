import './styles.css';
import './lib/i18n';
import { ApolloProvider } from '@apollo/client';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { Toaster } from 'sonner';
import { App } from './App';
import { apolloClient } from './lib/apollo';
import { AuthProvider } from './lib/auth';

const root = document.getElementById('root');
if (!root) throw new Error('Missing #root element');

createRoot(root).render(
  <StrictMode>
    <ApolloProvider client={apolloClient}>
      <AuthProvider>
        <App />
        <Toaster
          position="bottom-right"
          toastOptions={{ className: 'font-sans' }}
          richColors
          closeButton
        />
      </AuthProvider>
    </ApolloProvider>
  </StrictMode>,
);
