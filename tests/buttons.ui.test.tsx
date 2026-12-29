import { afterEach, describe, expect, it, vi } from 'vitest';
import { mountButtons, createActionButton, setButtonDisabled, disposeButtonsWithin } from '../src/buttons';

afterEach(() => {
  disposeButtonsWithin(document.body);
  document.body.innerHTML = '';
});

describe('shadcn React buttons', () => {
  it('renders the registry component and preserves native form submission', () => {
    document.body.innerHTML = '<form><button id="generate" type="submit" class="btn btn-primary">Generate QR</button></form>';
    mountButtons(document.body);
    const button = document.getElementById('generate') as HTMLButtonElement;
    expect(button.dataset.slot).toBe('button');
    expect(button.classList.contains('lg')).toBe(false);
    const submit = vi.fn((event: Event) => event.preventDefault());
    document.querySelector('form')!.addEventListener('submit', submit);
    button.click();
    expect(submit).toHaveBeenCalledTimes(1);
  });

  it('updates disabled state through React without replacing native listeners', () => {
    document.body.innerHTML = '<button id="export" class="btn btn-secondary" disabled>Download PNG</button>';
    mountButtons(document.body);
    const button = document.getElementById('export') as HTMLButtonElement;
    const click = vi.fn();
    button.addEventListener('click', click);
    button.click();
    expect(click).not.toHaveBeenCalled();
    setButtonDisabled(button, false);
    expect(document.getElementById('export')).toBe(button);
    expect(button.disabled).toBe(false);
    button.click();
    expect(click).toHaveBeenCalledTimes(1);
    setButtonDisabled(button, true);
    button.click();
    expect(click).toHaveBeenCalledTimes(1);
  });

  it('keeps recipient anchors as links with their security attributes', () => {
    document.body.innerHTML = '<a id="profile" class="btn btn-secondary" href="https://www.linkedin.com/in/test" target="_blank" rel="noopener noreferrer">Open LinkedIn</a>';
    mountButtons(document.body);
    const link = document.getElementById('profile') as HTMLAnchorElement;
    expect(link.tagName).toBe('A');
    expect(link.dataset.slot).toBe('button');
    expect(link.href).toBe('https://www.linkedin.com/in/test');
    expect(link.rel).toBe('noopener noreferrer');
  });

  it('renders dynamic saved-profile actions and disposes removed roots', () => {
    const container = document.createElement('div');
    document.body.appendChild(container);
    const click = vi.fn();
    container.appendChild(createActionButton('Load', 'secondary', click));
    const button = container.querySelector('button')!;
    expect(button.dataset.slot).toBe('button');
    button.click();
    expect(click).toHaveBeenCalledTimes(1);
    disposeButtonsWithin(container);
    expect(container.querySelector('button')).toBeNull();
  });
});

it('keeps the full label for screen readers when a short one is shown on phones', () => {
  document.body.innerHTML = '<button id="svg" class="btn btn-secondary btn-small" data-short="SVG">Download SVG</button>';
  mountButtons(document.body);
  const button = document.getElementById('svg')!;
  expect(button.getAttribute('aria-label')).toBe('Download SVG');
  expect(button.querySelector('.label-short')!.textContent).toBe('SVG');
});
