export type SavedProfile = {
  uid: string;
  name: string;
  country?: string;
  mobile: string;
  whatsapp?: string;
  whatsappLink?: boolean;
  email?: string;
  company?: string;
  title?: string;
  website?: string;
  linkedin?: string;
  signedLink?: string;
  needsSignedCard?: boolean;
};
export type ContactsProps = {
  profiles: SavedProfile[];
  onLoad: (profile: SavedProfile) => void;
  onDelete: (uid: string) => void;
};
export function SavedContacts({ profiles, onLoad, onDelete }: ContactsProps) {
  const duplicates = useMemo(() => window.MeetQRContact.findDuplicates(profiles), [profiles]);
  const columns = useMemo(() => contactColumns(onLoad, onDelete, duplicates), [onLoad, onDelete, duplicates]);
  return <DataTable columns={columns} data={profiles} getRowId={profile => profile.uid} />;
}

const roots = new WeakMap<HTMLElement, Root>();
export function installContactsTable() {
  window.MeetQRProfiles = {
    render(container, profiles, actions) {
      let root = roots.get(container);
      if (!root) { root = createRoot(container); roots.set(container, root); }
      flushSync(() => root.render(<SavedContacts profiles={profiles} onLoad={actions.onLoad} onDelete={actions.onDelete} />));
    },
  };
}
import { useMemo } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { flushSync } from 'react-dom';
import { DataTable } from '@/components/tables/data-table/data-table';
import { contactColumns } from '@/components/tables/data-table/columns';
