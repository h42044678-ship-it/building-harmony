import { useEffect, useRef, useState } from "react";
import { Lock } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import { clearAppPin, verifyAppPin } from "@/lib/app-lock";
import { supabase } from "@/integrations/supabase/client";

/** Full-screen code gate shown while the app is locked. */
export function AppLockScreen() {
  const [pin, setPin] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [forgot, setForgot] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [recoverError, setRecoverError] = useState<string | null>(null);
  const [recovering, setRecovering] = useState(false);

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      if (data.session?.user.email) setEmail(data.session.user.email);
    });
  }, []);

  async function recover() {
    if (recovering || !email || !password) return;
    setRecovering(true);
    setRecoverError(null);
    const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
    setRecovering(false);
    if (error) {
      setRecoverError("البريد أو كلمة مرور الحساب غير صحيحة");
      return;
    }
    setPassword("");
    clearAppPin();
    setForgot(false);
  }

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || pin.length < 4) return;
    setBusy(true);
    const ok = await verifyAppPin(pin);
    setBusy(false);
    if (ok) {
      setPin("");
      setError(null);
    } else {
      setError("الرمز غير صحيح، حاول مرة أخرى");
      setPin("");
      inputRef.current?.focus();
    }
  }

  return (
    <div className="min-h-screen bg-secondary/40">
      <div className="max-w-md mx-auto min-h-screen relative bg-gradient-navy text-navy-foreground shadow-elevated flex flex-col items-center justify-center px-6">
        <div className="w-16 h-16 rounded-3xl bg-white/10 grid place-items-center mb-4">
          <Lock className="w-8 h-8" />
        </div>
        <h1 className="text-2xl font-extrabold">عقاري</h1>
        <p className="text-xs opacity-75 mt-1">أدخل رمز القفل لفتح التطبيق</p>

        <form onSubmit={onSubmit} className="w-full mt-8 space-y-4">
          <input
            ref={inputRef}
            dir="ltr"
            type="password"
            inputMode="numeric"
            autoComplete="off"
            maxLength={8}
            value={pin}
            onChange={(e) => {
              setPin(e.target.value.replace(/\D/g, ""));
              setError(null);
            }}
            placeholder="••••"
            aria-label="رمز قفل التطبيق"
            className="w-full bg-white/10 border border-white/20 rounded-2xl px-4 py-4 text-center tracking-[0.5em] text-2xl outline-none focus:border-white/50"
          />
          {error && (
            <div className="rounded-xl bg-white/90 text-crimson text-xs font-bold px-3 py-2 text-center">
              {error}
            </div>
          )}
          <button
            type="submit"
            disabled={busy || pin.length < 4}
            className="w-full bg-gradient-crimson text-crimson-foreground rounded-2xl py-3.5 font-bold shadow-crimson disabled:opacity-60"
          >
            فتح
          </button>
        </form>

        <button
          onClick={() => setForgot(true)}
          className="mt-6 text-xs underline opacity-80 hover:opacity-100"
        >
          نسيت الرمز؟
        </button>
        <p className="mt-3 text-[10px] opacity-60">الرمز محفوظ على هذا الجهاز فقط</p>
      </div>

      <Dialog open={forgot} onOpenChange={setForgot}>
        <DialogContent className="max-w-xs rounded-3xl">
          <DialogHeader>
            <DialogTitle className="text-right">استعادة الوصول</DialogTitle>
            <DialogDescription className="text-right">
              أدخل بريد حسابك وكلمة مروره للتحقق من هويتك، ثم يُحذف رمز القفل. بياناتك المحفوظة لا تُحذف.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            <input
              dir="ltr"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="البريد الإلكتروني"
              aria-label="البريد الإلكتروني"
              className="w-full border rounded-xl px-3 py-2 text-sm"
            />
            <input
              dir="ltr"
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="كلمة مرور الحساب"
              aria-label="كلمة مرور الحساب"
              className="w-full border rounded-xl px-3 py-2 text-sm"
            />
            {recoverError && <p className="text-crimson text-xs font-bold text-right">{recoverError}</p>}
          </div>
          <DialogFooter className="flex-row gap-2 sm:justify-center">
            <button
              onClick={() => setForgot(false)}
              className="flex-1 py-2.5 rounded-2xl bg-secondary text-navy font-bold text-sm"
            >
              إلغاء
            </button>
            <button
              onClick={recover}
              disabled={recovering || !email || !password}
              className="flex-1 py-2.5 rounded-2xl bg-gradient-crimson text-crimson-foreground font-bold text-sm shadow-crimson disabled:opacity-60"
            >
              تحقق وحذف الرمز
            </button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
