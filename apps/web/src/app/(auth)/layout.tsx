import { InstallDialog } from '@/components/pwa/install-app';
import { Logo } from '@/components/ui/logo';
import { AuthSplash } from './splash';

/**
 * Sign-in, sign-up and the other account pages (V3, ADR-064). On a
 * phone: white and airy, the page fills the visible height so that a
 * sign-in fits without scrolling (ADR-076). On a computer: the splash of
 * the app on the left, the form on the right.
 */
export default function AuthLayout({ children }: LayoutProps<'/'>) {
  return (
    <div className="flex min-h-dvh flex-1 md:gap-4 md:p-4">
      <AuthSplash />
      <main className="mx-auto flex w-full max-w-md flex-1 flex-col gap-5 px-5 pt-4 pb-4 md:justify-center md:gap-8 md:py-10">
        <div className="md:hidden">
          <Logo href="/" />
        </div>
        <div className="flex flex-1 flex-col gap-6 md:flex-none">
          {children}
        </div>
      </main>
      {/* A link received by WhatsApp often lands here first. */}
      <InstallDialog />
    </div>
  );
}
