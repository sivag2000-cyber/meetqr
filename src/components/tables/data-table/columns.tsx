import type { ColumnDef } from '@tanstack/react-table';
import { Button } from '@/components/ui/button';
import type { SavedProfile } from '@/contacts-table';

function countryName(profile: SavedProfile) {
  const code = profile.country || window.libphonenumber?.parsePhoneNumberFromString(profile.mobile)?.country;
  if (!code) return '—';
  try { return new Intl.DisplayNames(['en'], { type: 'region' }).of(code) || code; }
  catch { return code; }
}

// Adapted from coros-hq/shadcn-table-library's data-table columns.
export function contactColumns(onLoad: (profile: SavedProfile) => void, onDelete: (uid: string) => void): ColumnDef<SavedProfile>[] {
  return [
    { accessorKey: 'name', header: 'Name', cell: ({row}) => <div className="min-w-40"><div className="font-medium">{row.original.name}</div><div className="text-xs text-muted-foreground">WhatsApp: {row.original.whatsapp}</div><div className="mt-1 font-mono text-xs text-muted-foreground">{row.original.uid}</div></div> },
    { id: 'country', accessorFn: countryName, header: 'Country' },
    { accessorKey: 'mobile', header: 'Mobile', cell: ({getValue}) => <span className="font-mono text-xs">{String(getValue())}</span> },
    { accessorKey: 'linkedin', header: 'LinkedIn', enableSorting: false, cell: ({row}) => {
      const link = window.MeetQRContact?.normalizeLinkedIn(row.original.linkedin) || '';
      return link ? <a href={link} target="_blank" rel="noopener noreferrer" className="text-sm underline underline-offset-4">View profile<span className="sr-only"> for {row.original.name}</span></a> : <span className="text-muted-foreground">—</span>;
    } },
    { id: 'actions', header: 'Actions', enableSorting: false, enableGlobalFilter: false, cell: ({row}) => <div className="flex gap-1"><Button type="button" variant="outline" size="sm" aria-label={`Load ${row.original.name}`} onClick={() => onLoad(row.original)}>Load</Button><Button type="button" variant="ghost" size="sm" aria-label={`Delete ${row.original.name}`} onClick={() => onDelete(row.original.uid)}>Delete</Button></div> },
  ];
}
