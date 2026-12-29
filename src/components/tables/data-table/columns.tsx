import type { ColumnDef } from '@tanstack/react-table';
import { Button } from '@/components/ui/button';
import type { SavedProfile } from '@/contacts-table';

function countryName(profile: SavedProfile) {
  const code = profile.country || window.libphonenumber?.parsePhoneNumberFromString(profile.mobile)?.country;
  if (!code) return '—';
  try { return new Intl.DisplayNames(['en'], { type: 'region' }).of(code) || code; }
  catch { return code; }
}

const tooLong = (profile: SavedProfile) => window.MeetQRCapacity.lengthProblem(profile);

// Adapted from coros-hq/shadcn-table-library's data-table columns.
export function contactColumns(onLoad: (profile: SavedProfile) => void, onDelete: (uid: string) => void, duplicates: Set<string>): ColumnDef<SavedProfile>[] {
  return [
    { id: 'name', accessorFn: ({name, title, company, email}) => [name, title, company, email].filter(Boolean).join(' '), header: 'Name', cell: ({row}) => <div className="sm:min-w-40"><div className="contact-name font-medium">{row.original.name}</div>{row.original.title || row.original.company ? <div className="contact-role text-xs text-muted-foreground" title={[row.original.title, row.original.company].filter(Boolean).join(', ')}>{[row.original.title, row.original.company].filter(Boolean).join(', ')}</div> : null}{row.original.email ? <div className="text-xs text-muted-foreground">{row.original.email}</div> : null}<div className="font-mono text-xs sm:hidden">{row.original.mobile}</div><div className="mt-1 font-mono text-xs text-muted-foreground">{row.original.uid}</div>{row.original.needsSignedCard ? <div className="text-xs font-semibold">Needs a new signed card</div> : null}{tooLong(row.original) ? <div className="text-xs font-semibold">{tooLong(row.original)}</div> : null}{duplicates.has(row.original.uid) ? <div className="text-xs font-semibold">Possible duplicate</div> : null}</div> },
    { id: 'country', accessorFn: countryName, header: 'Country' },
    { accessorKey: 'mobile', header: 'Mobile', cell: ({getValue}) => <span className="font-mono text-xs">{String(getValue())}</span> },
    { accessorKey: 'linkedin', header: 'LinkedIn', enableSorting: false, cell: ({row}) => {
      const link = window.MeetQRContact?.normalizeLinkedIn(row.original.linkedin) || '';
      return link ? <a href={link} target="_blank" rel="noopener noreferrer" className="text-sm underline underline-offset-4">View profile<span className="sr-only"> for {row.original.name}</span></a> : <span className="text-muted-foreground">—</span>;
    } },
    { id: 'actions', header: 'Actions', enableSorting: false, enableGlobalFilter: false, cell: ({row}) => <div className="flex flex-col gap-1 sm:flex-row"><Button type="button" variant="outline" size="sm" aria-label={`Load ${row.original.name}`} onClick={() => onLoad(row.original)}>Load</Button><Button type="button" variant="ghost" size="sm" aria-label={`Delete ${row.original.name}`} onClick={() => onDelete(row.original.uid)}>Delete</Button></div> },
  ];
}
