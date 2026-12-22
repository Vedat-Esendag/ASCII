import { emptyPaint, listElementDefs, type LayerFile } from '@ascii-scene-studio/elements';
import { h, icon, type IconName } from './dom';
import type { Preview } from './preview';
import { layerName, store } from './state';
import type { Tools } from './tools';

const iconFor = (l: LayerFile): IconName =>
  l.element === 'picture' ? (l.mask ? 'area' : 'picture') : l.element === 'text' ? 'type' : l.element === 'paint' ? 'pencil' : 'spark';

/** The list of layers, front to back, and the menu that adds to it. */
export class Layers {
  private shown: unknown[] = [];
  private dragging: string | null = null;

  constructor(
    private readonly list: HTMLElement,
    private readonly menu: HTMLElement,
    private readonly tools: Tools,
    private readonly preview: Preview,
    private readonly actions: { addPicture: () => void; editText: () => void },
  ) {
    this.fillMenu();
    store.onChange(() => this.refresh());
    this.refresh();
  }

  private fillMenu(): void {
    const item = (label: string, name: IconName, act: () => void): HTMLElement =>
      h(
        'button',
        {
          type: 'button',
          role: 'menuitem',
          onclick: () => {
            this.menu.hidePopover();
            act();
          },
        },
        icon(name),
        label,
      );
    const effects = listElementDefs().filter((d) => !['picture', 'text', 'paint'].includes(d.id));
    this.menu.replaceChildren(
      item('Text', 'type', () => {
        const rows = this.preview.stage.grid.rows;
        store.add('text', { settings: { text: 'TEXT', size: Math.max(3, Math.round(rows / 6)) } });
        this.actions.editText();
      }),
      item('Drawing', 'pencil', () => {
        const { cols, rows } = this.preview.stage.grid;
        store.add('paint', { paint: emptyPaint(cols, rows) });
        this.tools.use('draw');
      }),
      item('Another picture', 'picture', this.actions.addPicture),
      item('Area of the picture', 'area', () => {
        if (store.base) store.select(store.base.id);
        this.tools.use('wand');
      }),
      h('p', { class: 'menu-title' }, 'Effects'),
      ...effects.map((d) => item(d.name, 'spark', () => store.add(d.id))),
    );
  }

  private refresh(): void {
    if (this.dragging) return;
    const { layers } = store.scene;
    const { selected } = store;
    // Rows only show these, so a moving slider doesn't rebuild the list.
    const now = layers.flatMap((l) => [l.id, layerName(l), l.visible, l.mask !== undefined, l.id === selected?.id]);
    if (now.length === this.shown.length && now.every((v, i) => v === this.shown[i])) return;
    this.shown = now;
    const focused = (document.activeElement as HTMLElement | null)?.closest<HTMLElement>('.layer')?.dataset.id;
    this.list.replaceChildren(...[...layers].reverse().map((l) => this.row(l, l.id === selected?.id)));
    if (layers.length === 0) this.list.append(h('p', { class: 'hint' }, 'No layers yet.'));
    if (focused) this.list.querySelector<HTMLElement>(`[data-id="${CSS.escape(focused)}"] .pick`)?.focus();
  }

  private row(l: LayerFile, selected: boolean): HTMLElement {
    const name = layerName(l);
    const button = (label: string, i: IconName, act: () => void): HTMLElement =>
      h('button', { type: 'button', class: 'mini', title: label, 'aria-label': `${label}: ${name}`, onclick: act }, icon(i));
    const pick = h(
      'button',
      { type: 'button', class: 'pick', 'aria-pressed': selected, onclick: () => store.select(l.id), ondblclick: () => this.rename(row, l) },
      icon(iconFor(l)),
      h('span', {}, name),
    );
    pick.title = 'Drag to change the order. Double-click to rename.';
    const row = h(
      'div',
      { class: 'layer', 'data-id': l.id },
      pick,
      selected && button('Duplicate', 'copy', () => store.duplicate(l.id)),
      selected && button('Delete', 'trash', () => store.remove(l.id)),
      button(l.visible ? 'Hide' : 'Show', l.visible ? 'eye' : 'hidden', () =>
        store.editLayer(l.id, (x) => ({ ...x, visible: !x.visible })),
      ),
    );
    row.classList.toggle('off', !l.visible);
    pick.addEventListener('keydown', (e) => {
      if (!e.altKey || (e.key !== 'ArrowUp' && e.key !== 'ArrowDown')) return;
      e.preventDefault();
      store.move(l.id, store.scene.layers.findIndex((x) => x.id === l.id) + (e.key === 'ArrowUp' ? 1 : -1));
    });
    pick.addEventListener('pointerdown', (e) => this.watchDrag(e, row, pick));
    return row;
  }

  private rename(row: HTMLElement, l: LayerFile): void {
    const box = h('input', { type: 'text', class: 'rename', value: layerName(l), maxLength: 60, 'aria-label': 'Layer name' });
    let open = true;
    const finish = (keep: boolean): void => {
      if (!open) return;
      open = false;
      this.shown = [];
      const name = box.value.trim();
      if (keep && name && name !== layerName(l)) store.editLayer(l.id, (x) => ({ ...x, name }));
      else this.refresh();
    };
    box.addEventListener('blur', () => finish(true));
    box.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') finish(true);
      if (e.key === 'Escape') finish(false);
      e.stopPropagation();
    });
    row.querySelector('.pick')?.replaceWith(box);
    box.focus();
    box.select();
  }

  /** Dragging a row up or down changes the order. */
  private watchDrag(down: PointerEvent, row: HTMLElement, pick: HTMLElement): void {
    if (down.button !== 0) return;
    const id = row.dataset.id!;
    const startY = down.clientY;
    let to: number | null = null;
    const move = (e: PointerEvent): void => {
      if (!this.dragging && Math.abs(e.clientY - startY) < 5) return;
      if (!this.dragging) {
        this.dragging = id;
        pick.setPointerCapture(down.pointerId);
        row.classList.add('dragged');
      }
      row.style.transform = `translateY(${e.clientY - startY}px)`;
      const others = [...this.list.querySelectorAll<HTMLElement>('.layer')].filter((r) => r !== row);
      const above = others.filter((r) => {
        const box = r.getBoundingClientRect();
        return box.top + box.height / 2 < e.clientY;
      }).length;
      others.forEach((r, i) => {
        r.classList.toggle('drop-before', i === above);
        r.classList.toggle('drop-after', i === above - 1 && above === others.length);
      });
      // The list shows the front first, and the document counts from the back.
      to = others.length - above;
    };
    const up = (): void => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
      if (!this.dragging) return;
      this.dragging = null;
      this.shown = [];
      if (to !== null) store.move(id, to);
      this.refresh();
      // The click that follows a drag must not count as one.
      pick.addEventListener('click', (e) => e.stopImmediatePropagation(), { capture: true, once: true });
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
  }
}
