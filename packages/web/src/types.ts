import type { Lot, Product, Recipe } from '@doeshka/core';

export type Screen =
  | { name: 'stock' }
  | { name: 'lot'; lot?: Lot }
  | { name: 'recipes' }
  | { name: 'recipe'; id: number }
  | { name: 'recipeForm'; recipe?: Recipe }
  | { name: 'settings' }
  | { name: 'settingsForm' }
  | { name: 'product'; product?: Product };

/** A message at the bottom of the screen. With undo it also has the "Отменить" button. */
export interface Notice {
  text: string;
  undo?: () => Promise<unknown>;
}
export type Notify = (notice: Notice) => void;
