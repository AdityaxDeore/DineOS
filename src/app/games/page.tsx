import { redirect } from 'next/navigation';

export default function LegacyGamesRedirect() {
  redirect('/customer/games');
}
