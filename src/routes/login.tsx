import { createFileRoute, redirect } from '@tanstack/react-router';
import { ensureSessionBooted, useAppContext } from '../lib/app-context';
import { LoginPage } from '../pages/LoginPage';

export const Route = createFileRoute('/login')({
  beforeLoad: async () => {
    const session = await ensureSessionBooted();
    if (session.account) {
      throw redirect({ to: '/', replace: true });
    }
  },
  component: LoginRouteComponent,
});

function LoginRouteComponent() {
  const { theme, databaseConfigured, toggleTheme, onAuthenticated } = useAppContext();

  return (
    <LoginPage
      theme={theme}
      databaseConfigured={databaseConfigured}
      onToggleTheme={toggleTheme}
      onAuthenticated={(account, draftState) => {
        void onAuthenticated(account, draftState);
      }}
    />
  );
}
