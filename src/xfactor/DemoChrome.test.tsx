// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { DemoEmailCapture, DemoLimitPrompt } from './DemoChrome';
import { DEMO_COPY, DEMO_EMAIL_CAPTURE } from './demo';

afterEach(() => cleanup());

describe('DemoEmailCapture (limit-wall email capture)', () => {
  it('posts the MailerLite fields to the public form via a hidden iframe', () => {
    const { container } = render(<DemoEmailCapture />);

    const input = screen.getByLabelText(DEMO_COPY.captureLabel) as HTMLInputElement;
    expect(input.type).toBe('email');
    expect(input.name).toBe('fields[email]');
    expect(input.autocomplete).toBe('email');
    expect(input.required).toBe(true);

    const form = input.closest('form');
    expect(form).not.toBeNull();
    expect(form?.method).toBe('post');
    expect(form?.action).toBe(DEMO_EMAIL_CAPTURE.formAction);

    const hidden = (name: string) =>
      container.querySelector<HTMLInputElement>(`input[type="hidden"][name="${name}"]`);
    expect(hidden('ml-submit')?.value).toBe('1');
    expect(hidden('anticsrf')?.value).toBe('true');
    expect(hidden('fields[source]')?.value).toBe('xfactoros-demo-wall');

    // The form targets a hidden iframe so submitting never navigates the demo away.
    const frame = container.querySelector('iframe');
    expect(frame).not.toBeNull();
    expect(frame?.hidden).toBe(true);
    expect(form?.target).toBe(frame?.name);
    expect(form?.target.length).toBeGreaterThan(0);

    // Honest copy: optional, and signing up does not save the demo workspace.
    expect(screen.getByText(DEMO_COPY.captureNote)).toBeTruthy();
    expect(screen.getByRole('button', { name: DEMO_COPY.captureButton })).toBeTruthy();
  });

  it('shows a role=status success state after submit', () => {
    render(<DemoEmailCapture />);
    const input = screen.getByLabelText(DEMO_COPY.captureLabel);
    fireEvent.change(input, { target: { value: 'visitor@example.com' } });
    fireEvent.submit(input.closest('form') as HTMLFormElement);
    const status = screen.getByRole('status');
    expect(status.textContent).toBe(DEMO_COPY.captureSuccess);
    expect(screen.queryByLabelText(DEMO_COPY.captureLabel)).toBeNull();
  });

  it('sits inside the limit prompt without replacing the purchase or exit paths', () => {
    const onClose = vi.fn();
    const onResetDemo = vi.fn();
    render(
      <DemoLimitPrompt
        prompt={{ title: DEMO_COPY.quotaFullTitle, body: DEMO_COPY.quotaFullBody }}
        quotaUsed={3}
        quotaLimit={3}
        onClose={onClose}
        onResetDemo={onResetDemo}
      />,
    );
    // Purchase CTA, capture, reset, and keep-exploring all remain available.
    expect(screen.getByRole('link', { name: /GET THE PRE-RELEASE/ }).getAttribute('href'))
      .toBe('https://payhip.com/b/fgtjd');
    expect(screen.getByLabelText(DEMO_COPY.captureLabel)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /KEEP EXPLORING/ }));
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('button', { name: /RESET DEMO DATA/ })).toBeTruthy();
  });
});
