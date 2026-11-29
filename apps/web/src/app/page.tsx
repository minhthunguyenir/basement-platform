import { CurrentUserPanel } from "@/components/features/auth/CurrentUserPanel";
import { MainNav } from "@/components/layout/MainNav";

export default function Home() {
  return (
    <main className="mx-auto flex w-full max-w-7xl flex-1 flex-col gap-6 px-4 py-10 sm:px-6">
      <MainNav current="/" />
      <CurrentUserPanel />
    </main>
  );
}
