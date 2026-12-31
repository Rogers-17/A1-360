import { DoorScreen } from '@/components/attendance/DoorScreen';
import { firstParam } from '@/lib/format';

export const metadata = { title: 'Door screen' };

/**
 * The tablet by the door (canvas CheckInScreen). No user signs in here: the
 * screen is paired once with a link from HR → Check-in codes, and its cookie
 * can only fetch the screen's own changing code.
 */
export default async function DoorPage({ searchParams }: PageProps<'/door'>) {
  const pair = firstParam((await searchParams).pair).slice(0, 100);
  return <DoorScreen pairToken={pair || null} />;
}
