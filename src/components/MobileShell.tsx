import { useEffect } from "react";
import { BottomNav } from "./BottomNav";
import { AppLockScreen } from "./AppLockScreen";
import { initAppLock, useAppLock } from "@/lib/app-lock";

export function MobileShell({ children }: { children: React.ReactNode }) {
  const lock = useAppLock();
  useEffect(() => {
    initAppLock();
  }, []);

  if (lock.status === "checking") {
    return (
      <div className="min-h-screen bg-secondary/40">
        <div className="max-w-md mx-auto min-h-screen bg-gradient-navy shadow-elevated" aria-hidden />
      </div>
    );
  }

  if (lock.status === "locked") return <AppLockScreen />;

  return (
    <div className="min-h-screen bg-secondary/40">
      <div className="max-w-md mx-auto bg-background min-h-screen relative pb-24 shadow-elevated">
        {children}
      </div>
      <BottomNav />
    </div>
  );
}
