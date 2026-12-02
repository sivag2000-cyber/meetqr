import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, render, screen, within, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { SavedContacts, type SavedProfile } from '../src/contacts-table';
import '../contact.js';

afterEach(cleanup);
const profile = (name: string, uid: string, mobile = '+919876543210'): SavedProfile => ({
  name, uid, country: 'IN', mobile, whatsapp: name, linkedin: `https://www.linkedin.com/in/${uid}`,
});
const fixtures = [profile('Zara', 'MEET-ZARA-0001'), profile('Amir', 'MEET-AMIR-0002'),
  profile('Lina', 'MEET-LINA-0003'), profile('Ben', 'MEET-BEN1-0004'),
  profile('Maya', 'MEET-MAYA-0005'), profile('Nora', 'MEET-NORA-0006')];

it('shows a useful empty state without sample contacts', () => {
  render(<SavedContacts profiles={[]} onLoad={vi.fn()} onDelete={vi.fn()} />);
  expect(screen.getByText(/No saved contacts yet/i)).toBeTruthy();
  expect(screen.queryByText('Ava Thompson')).toBeNull();
});

it('filters and sorts real contacts while row actions retain the correct identity', async () => {
  const user = userEvent.setup();
  const load = vi.fn();
  const remove = vi.fn();
  render(<SavedContacts profiles={fixtures} onLoad={load} onDelete={remove} />);
  await user.click(screen.getByRole('button', { name: 'Sort by Name' }));
  expect(screen.getByRole('columnheader', { name: /Name/ }).getAttribute('aria-sort')).toBe('ascending');
  const rows = screen.getAllByRole('row').slice(1);
  expect(rows[0].textContent).toContain('Amir');
  await user.type(screen.getByRole('textbox', { name: 'Search saved contacts' }), 'Lina');
  expect(screen.getAllByRole('row')).toHaveLength(2);
  const row = screen.getAllByRole('row')[1];
  await user.click(within(row).getByRole('button', { name: 'Load Lina' }));
  expect(load).toHaveBeenCalledWith(fixtures[2]);
  await user.click(within(row).getByRole('button', { name: 'Delete Lina' }));
  expect(remove).toHaveBeenCalledWith('MEET-LINA-0003');
});

it('paginates without changing or deleting the stored profiles', async () => {
  const user = userEvent.setup();
  const remove = vi.fn();
  render(<SavedContacts profiles={fixtures} onLoad={vi.fn()} onDelete={remove} />);
  expect(screen.queryByText('Nora')).toBeNull();
  await user.click(screen.getByRole('button', { name: 'Next page' }));
  expect(screen.getByText('Nora')).toBeTruthy();
  expect(remove).not.toHaveBeenCalled();
});

it('shows a no-results state and clears search without deleting profiles', async () => {
  const user = userEvent.setup();
  render(<SavedContacts profiles={fixtures} onLoad={vi.fn()} onDelete={vi.fn()} />);
  await user.type(screen.getByRole('textbox', { name: 'Search saved contacts' }), 'NobodyMatches');
  expect(screen.getByText(/No matching contacts/i)).toBeTruthy();
  await user.click(screen.getByRole('button', { name: 'Clear search' }));
  expect(screen.getByText('Zara')).toBeTruthy();
});

it('returns to a usable page after the last row of a page is deleted', async () => {
  const user = userEvent.setup();
  const { rerender } = render(<SavedContacts profiles={fixtures} onLoad={vi.fn()} onDelete={vi.fn()} />);
  await user.click(screen.getByRole('button', { name: 'Next page' }));
  expect(screen.getByText('Nora')).toBeTruthy();
  rerender(<SavedContacts profiles={fixtures.slice(0, 5)} onLoad={vi.fn()} onDelete={vi.fn()} />);
  await waitFor(() => expect(screen.getByText('Zara')).toBeTruthy());
});

it('does not turn unsafe legacy LinkedIn data into an active link', () => {
  const unsafe = { ...fixtures[0], linkedin: 'https://linkedin.com.attacker.invalid/' };
  render(<SavedContacts profiles={[unsafe]} onLoad={vi.fn()} onDelete={vi.fn()} />);
  expect(screen.queryByRole('link')).toBeNull();
});
