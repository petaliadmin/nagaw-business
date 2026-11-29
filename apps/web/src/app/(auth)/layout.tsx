import { Store } from 'lucide-react';
import { Logo } from '@/components/ui/logo';

/**
 * Sign-in, sign-up and the other account pages (V3, ADR-064). On a
 * phone: white and airy, the page fills the visible height so that a
 * sign-in fits without scrolling (ADR-076). On a computer: the splash of
 * the app on the left, the form on the right.
 */
export default function AuthLayout({ children }: LayoutProps<'/'>) {
  return (
    <div className="flex min-h-dvh flex-1 md:gap-4 md:p-4">
      <section
        aria-label="Nagaw Business"
        className="relative hidden w-[44%] max-w-[35rem] shrink-0 flex-col items-center justify-center overflow-hidden rounded-[2rem] bg-brand-strong p-12 text-white md:flex"
      >
        <span
          aria-hidden
          className="absolute size-[32rem] rounded-full border-[1.5px] border-white/15"
        />
        <span
          aria-hidden
          className="absolute size-[23rem] rounded-full border-[1.5px] border-white/20"
        />
        <div className="relative flex flex-col items-center gap-7 text-center">
          <span
            aria-hidden
            className="flex size-36 items-center justify-center rounded-[2.75rem] bg-white text-brand-strong"
          >
            <Store className="size-20" strokeWidth={2} />
          </span>
          <div className="flex flex-col gap-2.5">
            <p className="text-4xl leading-none font-black tracking-tight lg:text-5xl">
              Nagaw Business
            </p>
            <p className="text-xl font-bold text-white/90">
              Votre boutique dans votre téléphone.
            </p>
          </div>
        </div>
        <p className="absolute inset-x-0 bottom-9 text-center font-bold text-white/90">
          Simple comme envoyer un message.
        </p>
      </section>
      <main className="mx-auto flex w-full max-w-md flex-1 flex-col gap-5 px-5 pt-4 pb-4 md:justify-center md:gap-8 md:py-10">
        <div className="md:hidden">
          <Logo href="/" />
        </div>
        <div className="flex flex-1 flex-col gap-6 md:flex-none">
          {children}
        </div>
      </main>
    </div>
  );
}
