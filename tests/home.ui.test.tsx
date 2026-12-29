import { readFileSync } from 'node:fs';
import { expect, it, vi } from 'vitest';
import { fireEvent } from '@testing-library/react';
import * as phone from 'libphonenumber-js/min';
import '../contact.js';
import '../qr.js';
import '../capacity.js';
import { installButtons } from '../src/buttons';
import { installContactsTable } from '../src/contacts-table';

const at = (id: string) => document.getElementById(id)!;

// The real page and script. jsdom has no canvas, so only the drawing is faked.
it('offers a bigger code only while the meter says the code is too small for a visiting card', async () => {
  const page = new DOMParser().parseFromString(readFileSync('index.html', 'utf8'), 'text/html');
  page.querySelectorAll('script').forEach(script => script.remove());
  document.body.innerHTML = page.body.innerHTML;
  const usual = at('btn-visiting-card').textContent;
  expect(usual).toBe('Put these details on a visiting card');
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({ fillRect() {} } as never);
  vi.stubGlobal('libphonenumber', phone);
  installButtons();
  installContactsTable();
  // @ts-expect-error app.js is a plain script that sets up the page.
  await import('../app.js');

  const button = at('btn-visiting-card') as HTMLButtonElement;
  const type = (id: string, value: string) => fireEvent.input(at(id), { target: { value } });
  type('input-mobile', '98765 43210');
  // Up to the limit and back, so the usual label has to return.
  for (const [letters, state, label] of [
    [4, 'Fits', usual],
    [80, 'Almost full', usual],
    [150, 'Too small for a visiting card', 'Put it on a card with a bigger code'],
    [80, 'Almost full', usual],
    [150, 'Too small for a visiting card', 'Put it on a card with a bigger code'],
    // So dense that even the Big QR code layout can't print it: no promise.
    [260, 'Too small for a visiting card', usual],
    [700, 'Too long to make a code', usual],
    [4, 'Fits', usual],
  ] as const) {
    type('input-name', 'A'.repeat(letters));
    await vi.waitFor(() => expect(at('meter-state').textContent).toBe(state));
    expect(button.textContent, `${letters} letters`).toBe(label);
    // As before, the button is there whenever there is a code.
    expect(button.hidden).toBe(state === 'Too long to make a code');
    expect(button.disabled).toBe(false);
  }
  // Follows the button to the card page, as a browser would.
  vi.spyOn(console, 'error').mockImplementation(() => {});
  const open = async (letters: number) => {
    type('input-name', 'A'.repeat(letters));
    button.click();
    const home = [...document.body.childNodes];
    const card = new DOMParser().parseFromString(readFileSync('visiting-card.html', 'utf8'), 'text/html');
    card.querySelectorAll('script').forEach(script => script.remove());
    document.body.innerHTML = card.body.innerHTML;
    document.body.dataset.card = 'visit';
    vi.resetModules();
    // @ts-expect-error print.js is a plain script that sets up the page.
    await import('../print.js');
    const layout = document.querySelector<HTMLInputElement>('input[name=style]:checked')!.id;
    const problems = at('problems').textContent;
    document.body.replaceChildren(...home);
    return { layout, problems };
  };
  const big = await open(150);
  expect(big.layout).toBe('style-code');
  expect(big.problems).not.toMatch(/too dense|too much text/);
  const tooDense = await open(260);
  expect(tooDense.layout).toBe('style-bold');
  expect(tooDense.problems).toMatch(/too dense/);
  expect(tooDense.problems).not.toMatch(/Big QR code/);
  expect((await open(4)).layout).toBe('style-bold');
});
