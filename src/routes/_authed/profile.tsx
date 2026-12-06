import { createFileRoute } from '@tanstack/react-router';
import { useAppContext } from '../../lib/app-context';
import { ProfilePage } from '../../pages/ProfilePage';

export const Route = createFileRoute('/_authed/profile')({
  component: ProfileRouteComponent,
});

function ProfileRouteComponent() {
  const { account, theme, setTheme, onSignOut } = useAppContext();

  if (!account) return null;

  return (
    <ProfilePage
      account={account}
      theme={theme}
      onSetTheme={setTheme}
      onSignOut={onSignOut}
    />
  );
}
