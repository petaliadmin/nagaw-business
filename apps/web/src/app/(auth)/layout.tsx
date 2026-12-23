import { Suspense } from 'react';
import Link from 'next/link';
import { NagawMark } from '@/components/marketing/site-logo';
import { siteClass } from '@/components/trade/trade-class';
import { getLoginAds, loginAdImageUrl } from '@/lib/login-ads';
import { AuthSplash } from './splash';

/**
 * The splash with the platform's announcements of the day (ADR-081), or
 * the Nagaw presentation when there are none.
 */
async function SplashWithAds() {
  const { ads, rotationSeconds } = await getLoginAds();
  return (
    <AuthSplash
      rotationSeconds={rotationSeconds}
      ads={ads.map((ad) => ({
        id: ad.id,
        title: ad.title,
        body: ad.body,
        linkUrl: ad.linkUrl,
        linkLabel: ad.linkLabel,
        imageUrl: ad.imageVersion
          ? loginAdImageUrl(ad.id, ad.imageVersion)
          : null,
      }))}
    />
  );
}

/**
 * Sign-in, sign-up and the other account pages (V3, ADR-064). On a
 * phone: white and airy, the page fills the visible height so that a
 * sign-in fits without scrolling (ADR-076). On a computer: the splash of
 * the app on the left (or the platform's announcements, ADR-081), the form
 * on the right. The form never waits for the announcements.
 */
export default function AuthLayout({ children }: LayoutProps<'/'>) {
  return (
    <div className={`${siteClass} flex min-h-dvh flex-1 md:gap-4 md:p-4`}>
      <Suspense fallback={<AuthSplash />}>
        <SplashWithAds />
      </Suspense>
      <main className="mx-auto flex w-full max-w-md flex-1 flex-col gap-5 px-5 pt-4 pb-4 md:justify-center md:gap-8 md:py-10">
        <div className="md:hidden">
          <Link
            href="/"
            className="flex min-h-12 items-center gap-2.5 text-xl font-black tracking-tight"
          >
            <span className="flex size-10 items-center justify-center rounded-xl bg-night text-gold">
              <NagawMark className="h-5 w-auto" />
            </span>
            Nagaw Business
          </Link>
        </div>
        <div className="flex flex-1 flex-col gap-6 md:flex-none">
          {children}
        </div>
      </main>
    </div>
  );
}
