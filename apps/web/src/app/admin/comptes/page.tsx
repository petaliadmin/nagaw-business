import type { AdminUserDto } from '@nagaw/shared';
import { Search } from 'lucide-react';
import Link from 'next/link';
import { Suspense } from 'react';
import { CONTROL } from '@/components/form-field';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { buttonClasses, tabClasses } from '@/components/ui/button-styles';
import { EmptyState } from '@/components/ui/empty-state';
import { PageFallback } from '@/components/ui/page-fallback';
import { PageHeader } from '@/components/ui/page-header';
import { Pagination } from '@/components/ui/pagination';
import { Table } from '@/components/ui/table';
import { requirePlatformAdmin } from '@/lib/admin/load';
import { apiAsUser } from '@/lib/api/server';
import { formatContact, formatDateTime } from '@/lib/format';
import { ROLE_LABELS } from '@/lib/labels';
import { pageNumber, pageParams, pageRows } from '@/lib/pagination';
import { ArchiveForm } from '../forms';

type Props = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

/**
 * Last column of the table: why and when an archived account was closed,
 * with the button to reopen it; for an open account, the archive form
 * folded behind one touch so the table stays readable.
 */
function AccountAction({ user: u }: { user: AdminUserDto }) {
  if (u.platformAdmin) return <span className="text-ink-muted">—</span>;
  const who = formatContact(u.contact);
  if (u.archived)
    return (
      <span className="flex min-w-56 flex-col gap-2">
        <span className="font-semibold text-warning-ink">
          Archivé le {formatDateTime(u.archived.at, 'UTC')} :{' '}
          {u.archived.reason}
        </span>
        <ArchiveForm target="user" targetId={u.id} name={who} archived />
      </span>
    );
  return (
    <details className="min-w-56 rounded-xl open:bg-surface-muted open:p-3">
      <summary className="inline-flex min-h-12 cursor-pointer list-none items-center font-semibold text-danger-ink underline-offset-4 hover:underline [&::-webkit-details-marker]:hidden">
        Archiver…
      </summary>
      <div className="mt-2">
        <ArchiveForm
          target="user"
          targetId={u.id}
          name={who}
          archived={false}
        />
      </div>
    </details>
  );
}

/** The accounts of the platform: find one, archive or reopen it (ADR-074). */
async function Accounts({ searchParams }: Props) {
  const admin = await requirePlatformAdmin();
  if (!admin) return null;
  const raw = await searchParams;
  const q = typeof raw.q === 'string' ? raw.q.trim() : '';
  const archived = raw.vue === 'archives';
  const page = pageNumber(raw.page);
  const filters = new URLSearchParams({
    ...(q ? { q } : {}),
    ...(archived ? { vue: 'archives' } : {}),
  });
  const result = await apiAsUser<AdminUserDto[]>(admin.accessToken, {
    path: `/admin/users?${new URLSearchParams({
      ...(q ? { q } : {}),
      archived: String(archived),
      ...pageParams(page),
    })}`,
  });
  const list = result.ok ? pageRows(result.data) : null;
  return (
    <>
      <PageHeader
        title="Comptes"
        description="Les personnes inscrites et leurs boutiques. Un compte archivé ne se connecte plus ; rien n’est effacé."
      />
      <form
        action="/admin/comptes"
        role="search"
        className="flex flex-col gap-2 sm:flex-row"
      >
        {archived && <input type="hidden" name="vue" value="archives" />}
        <label htmlFor="user-search" className="sr-only">
          Chercher un compte par numéro, e-mail ou nom
        </label>
        <input
          id="user-search"
          name="q"
          type="search"
          defaultValue={q}
          placeholder="Numéro, e-mail ou nom"
          className={`${CONTROL} flex-1`}
        />
        <button type="submit" className={buttonClasses('secondary')}>
          <Search aria-hidden className="size-5" />
          Chercher
        </button>
      </form>
      <nav aria-label="Comptes" className="flex gap-2">
        <Link
          href={`/admin/comptes${q ? `?q=${encodeURIComponent(q)}` : ''}`}
          aria-current={archived ? undefined : 'page'}
          className={tabClasses(!archived)}
        >
          Ouverts
        </Link>
        <Link
          href={`/admin/comptes?vue=archives${q ? `&q=${encodeURIComponent(q)}` : ''}`}
          aria-current={archived ? 'page' : undefined}
          className={tabClasses(archived)}
        >
          Archivés
        </Link>
      </nav>
      {!result.ok ? (
        <Alert tone="error">Comptes indisponibles : {result.message}</Alert>
      ) : !list || list.rows.length === 0 ? (
        <EmptyState
          title={archived ? 'Aucun compte archivé' : 'Aucun compte trouvé'}
        />
      ) : (
        <Table
          caption="Liste des comptes"
          rowKey={(u) => u.id}
          rows={list.rows}
          columns={[
            {
              header: 'Compte',
              cell: (u) => (
                <span className="flex min-w-0 flex-col items-start gap-1">
                  <span className="font-bold break-all">
                    {formatContact(u.contact)}
                  </span>
                  {u.displayName && (
                    <span className="text-ink-muted">{u.displayName}</span>
                  )}
                  {u.platformAdmin && (
                    <Badge tone="brand">Administration</Badge>
                  )}
                </span>
              ),
            },
            {
              header: 'Inscription (UTC)',
              cell: (u) => (
                <span className="whitespace-nowrap">
                  {formatDateTime(u.createdAt, 'UTC')}
                </span>
              ),
            },
            {
              header: 'Boutiques',
              cell: (u) =>
                u.shops.length > 0 ? (
                  <ul className="flex flex-col items-start gap-1">
                    {u.shops.map((shop) => (
                      <li key={shop.id}>
                        <Link
                          href={`/admin/boutiques/${shop.id}`}
                          className="inline-flex min-h-12 items-center font-semibold text-brand-ink underline underline-offset-4"
                        >
                          {shop.name} · {ROLE_LABELS[shop.role]}
                          {!shop.active && ' (désactivé)'}
                        </Link>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <span className="text-ink-muted">Aucune</span>
                ),
            },
            {
              header: 'Action',
              cell: (u) => <AccountAction user={u} />,
            },
          ]}
        />
      )}
      <Pagination
        path="/admin/comptes"
        params={filters}
        page={page}
        hasNext={list?.hasNext ?? false}
      />
    </>
  );
}

export default function AccountsPage(props: Props) {
  return (
    <Suspense fallback={<PageFallback variant="list" />}>
      <Accounts {...props} />
    </Suspense>
  );
}
