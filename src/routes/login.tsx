import { createFileRoute, redirect } from '@tanstack/react-router';
import { ensureSessionBooted, useAppContext } from '../lib/app-context';
import { LoginPage } from '../pages/LoginPage';

interface LoginSearch {
  mobile?: string;
  state?: string;
  code_challenge?: string;
}

export const Route = createFileRoute('/login')({
  validateSearch: (search: Record<string, unknown>): LoginSearch => ({
    mobile: typeof search.mobile === 'string' ? search.mobile : undefined,
    state: typeof search.state === 'string' ? search.state : undefined,
    code_challenge: typeof search.code_challenge === 'string' ? search.code_challenge : undefined,
  }),
  beforeLoad: async ({ search }) => {
    if (search.mobile === '1') {
      return;
    }
    const session = await ensureSessionBooted();
    if (session.account) {
      throw redirect({ to: '/', replace: true });
    }
  },
  component: LoginRouteComponent,
});

function LoginRouteComponent() {
  const { theme, databaseConfigured, toggleTheme, onAuthenticated } = useAppContext();
  const search = Route.useSearch();
  const mobileAuth =
    search.mobile === '1'
      ? {
          state: search.state ?? '',
          codeChallenge: search.code_challenge ?? '',
        }
      : null;

  return (
    <LoginPage
      theme={theme}
      databaseConfigured={databaseConfigured}
      mobileAuth={mobileAuth}
      onToggleTheme={toggleTheme}
      onAuthenticated={(account, draftState) => {
        void onAuthenticated(account, draftState);
      }}
    />
  );
}
