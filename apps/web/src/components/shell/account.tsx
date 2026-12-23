import type { MeDto, OrganizationWithRoleDto } from '@nagaw/shared';
import Link from 'next/link';
import { ContactAvatar } from '@/components/contacts/contact-actions';
import { InstallButton } from '@/components/pwa/install-app';
import { SignOutButton } from '@/components/pwa/sign-out-button';
import { formatContact } from '@/lib/format';
import { ROLE_LABELS } from '@/lib/labels';
import { FeedbackLink } from './feedback-link';

type Tone = 'surface' | 'sidebar';

/** Who is signed in, the installation, their opinion and the way out. */
export function Account({
  me,
  organization,
  tone,
}: {
  me: MeDto;
  organization: OrganizationWithRoleDto;
  tone: Tone;
}) {
  const who =
    me.displayName ||
    (me.email
      ? formatContact(me.email)
      : me.phone
        ? `+${me.phone}`
        : 'Mon compte');
  return (
    <div
      className={`flex flex-col gap-3 border-t pt-4 ${
        tone === 'sidebar' ? 'border-white/30' : 'border-line'
      }`}
    >
      <div className="flex min-w-0 items-center gap-3">
        <ContactAvatar person={{ id: me.id, name: who }} />
        <div className="flex min-w-0 flex-col">
          <span className="truncate text-lg font-extrabold" title={who}>
            {who}
          </span>
          <span className="text-ink-muted">
            {ROLE_LABELS[organization.role]}
          </span>
        </div>
      </div>
      <InstallButton tone={tone} />
      {me.platformAdmin && (
        <Link
          href="/admin"
          className={`inline-flex min-h-12 items-center font-semibold underline underline-offset-4 ${
            tone === 'sidebar'
              ? 'text-white focus-visible:outline-white'
              : 'text-brand-ink'
          }`}
        >
          Administration de la plateforme
        </Link>
      )}
      <div className="flex flex-wrap gap-2">
        <FeedbackLink tone={tone} pill={tone === 'surface'} />
        <SignOutButton tone={tone} />
      </div>
    </div>
  );
}
