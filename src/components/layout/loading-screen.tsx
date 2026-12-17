import { SundaySetlistLogo } from "@/components/SundaySetlistLogo";

function LoadingScreen() {
  return (
    <div
      role="status"
      aria-label="Loading"
      className="flex h-screen items-center justify-center bg-surface-base"
    >
      <SundaySetlistLogo size={40} className="animate-pulse" />
    </div>
  );
}

export { LoadingScreen };
