import { createFileRoute, redirect } from '@tanstack/react-router';
import { ensureSessionBooted, useAppContext } from '../lib/app-context';
import { LoginPage } from '../pages/LoginPage';

interface LoginSearch {
  mobile?: number | string;
  state?: string;
  code_challenge?: string;
}

function asSearchString(value: unknown): string | undefined {
  if (typeof value === 'string') return value || undefined;
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  return undefined;
}

export const Route = createFileRoute('/login')({
  validateSearch: (search: Record<string, unknown>): LoginSearch => ({
    mobile: search.mobile === 1 || search.mobile === '1' ? 1 : undefined,
    state: asSearchString(search.state),
    code_challenge: asSearchString(search.code_challenge),
  }),
  beforeLoad: async ({ search }) => {
    if (search.mobile === 1 || search.mobile === '1') {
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
    search.mobile === 1 || search.mobile === '1'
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
