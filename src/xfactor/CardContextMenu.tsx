import { useEffect, useRef, useState } from 'react';
import { Archive, Crosshair, FolderPlus, PictureInPicture2, Trash2 } from 'lucide-react';

/**
 * Incident card context menu (Phase 3, M8).
 *
 * Opened by right-click or the Long Press primitive (400ms sink →
 * lift). A real menu: role="menu", arrow-key navigation, focus
 * return to the card on close. Escape is handled by the shell's
 * layer stack.
 */

export interface CardMenuState {
  incidentId: string;
  x: number;
  y: number;
}

export default function CardContextMenu({
  menu,
  incidentName,
  selectedCount,
  onOpen,
  onOpenInWindow,
  onArchive,
  onDelete,
  onPileSelection,
  onClose,
}: {
  menu: CardMenuState;
  incidentName: string;
  selectedCount: number;
  onOpen: () => void;
  /** Phase 4 windowed mode: open the dossier as a floating window. */
  onOpenInWindow?: () => void;
  onArchive: () => void;
  onDelete: () => void;
  onPileSelection: () => void;
  onClose: () => void;
}) {
  const menuRef = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState(0);

  const items = [
    { label: 'OPEN DOSSIER', icon: Crosshair, action: onOpen },
    ...(onOpenInWindow ? [{ label: 'OPEN IN WINDOW', icon: PictureInPicture2, action: onOpenInWindow }] : []),
    ...(selectedCount > 1 ? [{ label: `PILE SELECTED (${selectedCount})`, icon: FolderPlus, action: onPileSelection }] : []),
    { label: 'ARCHIVE INCIDENT', icon: Archive, action: onArchive },
    { label: 'DELETE INCIDENT', icon: Trash2, action: onDelete },
  ];

  useEffect(() => {
    const first = menuRef.current?.querySelector<HTMLButtonElement>('button');
    first?.focus();
  }, []);

  useEffect(() => {
    const onPointerDown = (event: PointerEvent) => {
      if (!menuRef.current?.contains(event.target as Node)) onClose();
    };
    document.addEventListener('pointerdown', onPointerDown, true);
    return () => document.removeEventListener('pointerdown', onPointerDown, true);
  }, [onClose]);

  const run = (index: number) => {
    const item = items[index];
    if (!item) return;
    onClose();
    item.action();
  };

  return (
    <div
      ref={menuRef}
      className="xf-card-menu"
      role="menu"
      aria-label={`Actions for ${incidentName}`}
      style={{ left: menu.x, top: menu.y }}
      onKeyDown={event => {
        if (event.key === 'ArrowDown') { event.preventDefault(); setActive(a => (a + 1) % items.length); }
        if (event.key === 'ArrowUp') { event.preventDefault(); setActive(a => (a - 1 + items.length) % items.length); }
        if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); run(active); }
      }}
    >
      <div className="xf-card-menu-head">{incidentName}</div>
      {items.map((item, index) => (
        <button
          key={item.label}
          role="menuitem"
          className={index === active ? 'is-active' : ''}
          onMouseEnter={() => setActive(index)}
          onClick={() => run(index)}
        >
          <item.icon size={12} /> {item.label}
        </button>
      ))}
    </div>
  );
}
