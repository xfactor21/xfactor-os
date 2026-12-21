// @vitest-environment jsdom
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import DemoSampleProject from './DemoSampleProject';

describe('DemoSampleProject', () => {
  it('lets the visitor click through files and run the sandboxed preview', () => {
    render(<DemoSampleProject onBack={vi.fn()}/>);
    expect(screen.getByRole('heading', { name: 'SIGNAL GARDEN.' })).not.toBeNull();
    expect(screen.getByText(/in-browser preview of this sample only/i)).not.toBeNull();

    fireEvent.click(screen.getByRole('button', { name: /src\/garden\.js/i }));
    expect(screen.getByText(/function makeBloom/)).not.toBeNull();

    fireEvent.click(screen.getByRole('button', { name: /run preview/i }));
    const frame = screen.getByTitle(/Signal Garden in-browser preview/i);
    expect(frame.getAttribute('sandbox')).toBe('allow-scripts');
    expect(frame.getAttribute('srcdoc')).toContain('Signal Garden');
    expect(frame.getAttribute('srcdoc')).toContain('<canvas id="garden"');

    fireEvent.click(screen.getAllByRole('button', { name: /stop/i })[0]);
    expect(screen.queryByTitle(/Signal Garden in-browser preview/i)).toBeNull();
  });
});
