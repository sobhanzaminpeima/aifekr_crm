'use client';

import { createContext, useContext, useState, type ReactNode } from 'react';
import { usePlace } from '../use-place';
import { samePiece, stockOf, type Line, type Piece } from './goods';

const START: readonly Line[] = [{ product: 'satin', row: 'white', column: '40', count: 1 }];
const NOTHING: readonly Line[] = [];

function useCartState() {
  const { place, state } = usePlace();
  const [all, setAll] = useState(START);
  const lines = place === 'cart' && state === 'empty' ? NOTHING : all;
  const countOf = (piece: Piece) => lines.find((one) => samePiece(one, piece))?.count ?? 0;
  /** Zero takes the line away. More than the stock is refused by the caller, which can say why. */
  const setCount = (piece: Piece, count: number) =>
    setAll((now) => {
      const line = { product: piece.product, row: piece.row, column: piece.column, count };
      const rest = now.filter((one) => !samePiece(one, piece));
      if (count <= 0) return rest;
      return now.length === rest.length
        ? [...now, line]
        : now.map((one) => (samePiece(one, piece) ? line : one));
    });
  return {
    lines,
    count: lines.reduce((sum, line) => sum + line.count, 0),
    leftOf: (piece: Piece) => stockOf(piece) - countOf(piece),
    countOf,
    setCount,
  };
}

const CartContext = createContext<ReturnType<typeof useCartState> | null>(null);

export const CartProvider = ({ children }: { children: ReactNode }) => (
  <CartContext value={useCartState()}>{children}</CartContext>
);

export function useCart() {
  const value = useContext(CartContext);
  if (!value) throw new Error('useCart() needs CartProvider');
  return value;
}
