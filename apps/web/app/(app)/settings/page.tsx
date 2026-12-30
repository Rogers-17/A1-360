import { redirect } from 'next/navigation';
import { getMe } from '@/lib/server-api';

/** /settings opens the first section this user may use. */
export default async function SettingsIndex() {
  const user = await getMe();
  const first = user.navigation.find((m) => m.key === 'settings')?.links[0];
  // The layout shows the 403 page when there is no section at all.
  if (first) redirect(first.href);
  return null;
}
