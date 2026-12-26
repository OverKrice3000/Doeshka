import type { Lot, Product } from '@doeshka/core';

export type Screen =
  | { name: 'stock' }
  | { name: 'lot'; lot?: Lot }
  | { name: 'settings' }
  | { name: 'settingsForm' }
  | { name: 'product'; product?: Product };

/** Сообщение внизу экрана. С undo — и кнопка «Отменить». */
export interface Notice {
  text: string;
  undo?: () => Promise<unknown>;
}
export type Notify = (notice: Notice) => void;
