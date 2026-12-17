// @vitest-environment jsdom
import { describe, expect, it, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import WindowLayer from './WindowLayer';
import type { FloatingWindow } from './windowManager';

afterEach(() => cleanup());

const win: FloatingWindow = {
  id: 'w1', kind: 'blackbox', incidentId: 'a', title: 'BLACKBOX // A',
  rect: { x: 40, y: 30, w: 400, h: 300 }, minimized: false, z: 1,
};

function renderLayer(recasting: boolean, onRectCommit = vi.fn()) {
  return render(
    <WindowLayer
      windows={[win]}
      recasting={recasting}
      bounds={{ width: 1200, height: 800 }}
      onFocus={vi.fn()}
      onMinimize={vi.fn()}
      onRestore={vi.fn()}
      onClose={vi.fn()}
      onRectCommit={onRectCommit}
      renderContent={() => <div>WINDOW BODY</div>}
    />,
  );
}

describe('WindowLayer drag (M3 transient commit)', () => {
  it('drag previews without committing, commits once on release', () => {
    const onRectCommit = vi.fn();
    renderLayer(false, onRectCommit);
    const titlebar = screen.getByText('BLACKBOX // A').closest('.xf-window-titlebar')!;
    fireEvent.pointerDown(titlebar, { clientX: 100, clientY: 100, pointerId: 1 });
    fireEvent.pointerMove(titlebar, { clientX: 160, clientY: 140, pointerId: 1 });
    expect(onRectCommit).not.toHaveBeenCalled();
    fireEvent.pointerUp(titlebar, { clientX: 160, clientY: 140, pointerId: 1 });
    expect(onRectCommit).toHaveBeenCalledTimes(1);
    expect(onRectCommit).toHaveBeenCalledWith('w1', { x: 100, y: 70, w: 400, h: 300 });
  });

  it('resize commits the new size on release', () => {
    const onRectCommit = vi.fn();
    renderLayer(false, onRectCommit);
    const handle = screen.getByLabelText('Resize BLACKBOX // A');
    fireEvent.pointerDown(handle, { clientX: 440, clientY: 330, pointerId: 2 });
    fireEvent.pointerMove(handle, { clientX: 540, clientY: 390, pointerId: 2 });
    fireEvent.pointerUp(handle, { clientX: 540, clientY: 390, pointerId: 2 });
    expect(onRectCommit).toHaveBeenCalledWith('w1', { x: 40, y: 30, w: 500, h: 360 });
  });

  it('Plasma/Matter recast pauses window drag; the window stays mounted', () => {
    const onRectCommit = vi.fn();
    renderLayer(true, onRectCommit);
    const titlebar = screen.getByText('BLACKBOX // A').closest('.xf-window-titlebar')!;
    fireEvent.pointerDown(titlebar, { clientX: 100, clientY: 100, pointerId: 1 });
    fireEvent.pointerMove(titlebar, { clientX: 200, clientY: 200, pointerId: 1 });
    fireEvent.pointerUp(titlebar, { clientX: 200, clientY: 200, pointerId: 1 });
    expect(onRectCommit).not.toHaveBeenCalled();
    expect(screen.getByText('WINDOW BODY')).toBeTruthy();
  });

  it('minimized windows render as rail chips, not dialogs', () => {
    const onRestore = vi.fn();
    render(
      <WindowLayer
        windows={[{ ...win, minimized: true }]}
        recasting={false}
        bounds={{ width: 1200, height: 800 }}
        onFocus={vi.fn()}
        onMinimize={vi.fn()}
        onRestore={onRestore}
        onClose={vi.fn()}
        onRectCommit={vi.fn()}
        renderContent={() => <div>WINDOW BODY</div>}
      />,
    );
    expect(screen.queryByRole('dialog')).toBeNull();
    fireEvent.click(screen.getByTitle('Restore BLACKBOX // A'));
    expect(onRestore).toHaveBeenCalledWith('w1');
  });
});
