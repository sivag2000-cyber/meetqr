import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { SavedContacts, type SavedProfile } from '../src/contacts-table';
import '../contact.js';
import '../capacity.js';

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

it('lists all 100 contacts at once and counts search results', async () => {
  const user = userEvent.setup();
  const many = Array.from({ length: 100 }, (_, i) => profile(`Person ${i}`, `MEET-MANY-${1000 + i}`));
  render(<SavedContacts profiles={many} onLoad={vi.fn()} onDelete={vi.fn()} />);
  expect(screen.getAllByRole('row')).toHaveLength(101);
  expect(screen.getByRole('status').textContent).toBe('100 contacts');
  await user.type(screen.getByRole('textbox', { name: 'Search saved contacts' }), 'Person 42');
  expect(screen.getByRole('status').textContent).toBe('1 of 100 contacts');
});

it('shows a no-results state and clears search without deleting profiles', async () => {
  const user = userEvent.setup();
  render(<SavedContacts profiles={fixtures} onLoad={vi.fn()} onDelete={vi.fn()} />);
  await user.type(screen.getByRole('textbox', { name: 'Search saved contacts' }), 'NobodyMatches');
  expect(screen.getByText(/No matching contacts/i)).toBeTruthy();
  await user.click(screen.getByRole('button', { name: 'Clear search' }));
  expect(screen.getByText('Zara')).toBeTruthy();
});

it('does not turn unsafe legacy LinkedIn data into an active link', () => {
  const unsafe = { ...fixtures[0], linkedin: 'https://linkedin.com.attacker.invalid/' };
  render(<SavedContacts profiles={[unsafe]} onLoad={vi.fn()} onDelete={vi.fn()} />);
  expect(screen.queryByRole('link')).toBeNull();
});

it('marks contacts that share a name and number, and only those', () => {
  const rows = [profile('Zara', 'MEET-ZARA-0001'), { ...profile('zara', 'MEET-ZARA-0002'), title: 'Manager' },
    profile('Zara', 'MEET-ZARA-0003', '+919123456789'), profile('Amir', 'MEET-AMIR-0004')];
  render(<SavedContacts profiles={rows} onLoad={vi.fn()} onDelete={vi.fn()} />);
  const marked = screen.getAllByRole('row').slice(1).map(row => row.textContent!.includes('Possible duplicate'));
  expect(marked).toEqual([true, true, false, false]);
});

it('marks the two failures separately, and nothing else', () => {
  const long = 'அ'.repeat(400);
  render(<SavedContacts profiles={[
    profile('Fits', 'MEET-FITS-0001'),
    { ...profile(long, 'MEET-LONG-0002'), mobile: '+919876543211' },
    { ...profile('Stale', 'MEET-STAL-0003'), mobile: '+919876543212', needsSignedCard: true },
    { ...profile('அ'.repeat(90), 'MEET-MECA-0004'), mobile: '+919876543213', whatsapp: '' },
  ]} onLoad={vi.fn()} onDelete={vi.fn()} />);
  const [fits, tooLong, stale, mecard] = screen.getAllByRole('row').slice(1).map(row => row.textContent);
  expect(fits).not.toMatch(/Too long|Needs a new signed card/);
  expect(tooLong).toContain('Too long to make a code');
  expect(tooLong).not.toContain('Needs a new signed card');
  expect(stale).toContain('Needs a new signed card');
  expect(stale).not.toContain('Too long');
  expect(mecard).toContain('Too long to make a vCard code. MECARD still fits.');
});
