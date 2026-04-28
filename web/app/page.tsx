import { getSession, isAuthed } from '@/lib/session';
import Uploader from './uploader';

export default async function Home() {
  const session = await getSession();
  const authed = isAuthed(session);

  return (
    <main className="grid min-h-screen place-items-center px-6">
      {authed ? <Uploader /> : <ConnectButton />}
    </main>
  );
}

function ConnectButton() {
  return (
    <a
      href="/api/auth/start"
      className="rounded-full bg-neutral-900 px-8 py-3 text-base font-medium text-white shadow-sm hover:bg-neutral-800 active:bg-neutral-700"
    >
      Connect to Canva
    </a>
  );
}
