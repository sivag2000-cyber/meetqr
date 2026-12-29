import * as React from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { flushSync } from 'react-dom';
import { Button } from '@/components/ui/button';

type Style = 'primary' | 'secondary' | 'ghost';
type Control = HTMLButtonElement | HTMLAnchorElement;
type Record = {
  root: Root;
  host: HTMLSpanElement;
  element?: Control;
  label: string;
  // Shown instead of label on a phone. Screen readers always get the label.
  short?: string;
  small?: boolean;
  style: Style;
  attrs: { id?: string; title?: string; 'aria-label'?: string; hidden?: boolean };
  type: 'button' | 'submit' | 'reset';
  disabled: boolean;
  link?: { href: string; target: string; rel: string };
  onClick?: () => void;
};

const records = new Set<Record>();
const byElement = new WeakMap<Control, Record>();

function render(record: Record) {
  const classes = `btn meetqr-button meetqr-button-${record.style}${record.small ? ' meetqr-button-small' : ''}`;
  const variant = record.style === 'primary' ? 'default' : record.style === 'ghost' ? 'ghost' : 'outline';
  const common = {
    ...record.attrs, className: classes, variant,
  } as const;
  flushSync(() => record.root.render(record.link ? (
    <Button {...common} asChild><a {...record.link}>{record.label}</a></Button>
  ) : (
    <Button {...common} type={record.type} disabled={record.disabled} onClick={record.onClick}
      aria-label={record.short ? record.label : record.attrs['aria-label']}>
      {record.short ? <><span className="label-long">{record.label}</span><span className="label-short">{record.short}</span></> : record.label}
    </Button>
  )));
  record.element = record.host.querySelector<Control>('button, a')!;
  byElement.set(record.element, record);
}

function mount(original: Control, style: Style, onClick?: () => void) {
  const host = document.createElement('span');
  host.className = 'ui-button-host';
  original.replaceWith(host);
  const button = original instanceof HTMLButtonElement;
  const record: Record = {
    root: createRoot(host), host, label: original.textContent || '', style,
    short: original.dataset.short, small: original.classList.contains('btn-small'),
    attrs: {
      id: original.id || undefined, title: original.title || undefined,
      'aria-label': original.getAttribute('aria-label') || undefined,
      hidden: Boolean(original.hidden) || undefined,
    },
    type: button ? original.type : 'button',
    disabled: button ? original.disabled : false,
    link: button ? undefined : { href: original.getAttribute('href') || '#', target: original.target, rel: original.rel },
    onClick,
  };
  records.add(record);
  render(record);
  return host;
}

export function mountButtons(container: HTMLElement) {
  container.querySelectorAll<Control>('button.btn, a.btn').forEach(original => {
    if (byElement.has(original)) return;
    const style = original.classList.contains('btn-primary') ? 'primary'
      : original.classList.contains('btn-ghost') ? 'ghost' : 'secondary';
    mount(original, style);
  });
}

export function setButtonDisabled(button: HTMLButtonElement, disabled: boolean) {
  const record = byElement.get(button);
  if (!record) { button.disabled = disabled; return; }
  if (record.disabled === disabled) return;
  record.disabled = disabled;
  render(record);
}

export function setButtonLabel(button: HTMLButtonElement, label: string) {
  const record = byElement.get(button);
  if (!record) { button.textContent = label; return; }
  if (record.label === label) return;
  record.label = label;
  render(record);
}

export function createActionButton(label: string, style: Style, onClick: () => void) {
  const button = document.createElement('button');
  button.type = 'button';
  button.textContent = label;
  return mount(button, style, onClick);
}

export function disposeButtonsWithin(container: HTMLElement) {
  for (const record of records) {
    if (!container.contains(record.host)) continue;
    record.root.unmount();
    if (record.element) byElement.delete(record.element);
    records.delete(record);
  }
}

export function installButtons() {
  window.MeetQRButtons = { setDisabled: setButtonDisabled, setLabel: setButtonLabel, create: createActionButton, disposeWithin: disposeButtonsWithin };
  mountButtons(document.body);
}
