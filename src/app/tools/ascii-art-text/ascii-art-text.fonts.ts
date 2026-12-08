// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools

/**
 * Font a blocchi scritti a mano. Ogni glifo è un elenco di righe della stessa larghezza: `#` è un punto pieno
 * (sostituito dal carattere di riempimento scelto), lo spazio è vuoto. Le lettere accentate usano il glifo
 * della lettera base, le minuscole quello della maiuscola.
 */

/** Righe di un glifo scritte come «riga|riga|riga». */
const g = (s: string): string[] => s.split('|');

/** Font a 5 righe (usato da «block» e «slant»). */
export const FIVE: Record<string, string[]> = {
  ' ': g('   |   |   |   |   '),
  A: g(' ### |#   #|#####|#   #|#   #'),
  B: g('#### |#   #|#### |#   #|#### '),
  C: g(' ####|#    |#    |#    | ####'),
  D: g('#### |#   #|#   #|#   #|#### '),
  E: g('#####|#    |#### |#    |#####'),
  F: g('#####|#    |#### |#    |#    '),
  G: g(' ####|#    |# ###|#   #| ### '),
  H: g('#   #|#   #|#####|#   #|#   #'),
  I: g('#####|  #  |  #  |  #  |#####'),
  J: g('  ###|    #|    #|#   #| ### '),
  K: g('#   #|#  # |###  |#  # |#   #'),
  L: g('#    |#    |#    |#    |#####'),
  M: g('#   #|## ##|# # #|#   #|#   #'),
  N: g('#   #|##  #|# # #|#  ##|#   #'),
  O: g(' ### |#   #|#   #|#   #| ### '),
  P: g('#### |#   #|#### |#    |#    '),
  Q: g(' ### |#   #|# # #|#  # | ## #'),
  R: g('#### |#   #|#### |#  # |#   #'),
  S: g(' ####|#    | ### |    #|#### '),
  T: g('#####|  #  |  #  |  #  |  #  '),
  U: g('#   #|#   #|#   #|#   #| ### '),
  V: g('#   #|#   #|#   #| # # |  #  '),
  W: g('#   #|#   #|# # #|## ##|#   #'),
  X: g('#   #| # # |  #  | # # |#   #'),
  Y: g('#   #| # # |  #  |  #  |  #  '),
  Z: g('#####|   # |  #  | #   |#####'),
  '0': g(' ### |#  ##|# # #|##  #| ### '),
  '1': g('  #  | ##  |  #  |  #  | ### '),
  '2': g(' ### |#   #|  ## | #   |#####'),
  '3': g('#### |    #| ### |    #|#### '),
  '4': g('#  # |#  # |#####|   # |   # '),
  '5': g('#####|#    |#### |    #|#### '),
  '6': g(' ### |#    |#### |#   #| ### '),
  '7': g('#####|    #|   # |  #  | #   '),
  '8': g(' ### |#   #| ### |#   #| ### '),
  '9': g(' ### |#   #| ####|    #| ### '),
  '.': g(' | | | |#'),
  ',': g('  |  |  | #|# '),
  '!': g('#|#|#| |#'),
  '?': g(' ### |#   #|  ## |     |  #  '),
  '-': g('   |   |###|   |   '),
  _: g('     |     |     |     |#####'),
  ':': g(' |#| |#| '),
  ';': g('  | #|  | #|# '),
  "'": g('#|#| | | '),
  '"': g('# #|# #|   |   |   '),
  '(': g(' #|# |# |# | #'),
  ')': g('# | #| #| #|# '),
  '+': g('     |  #  |#####|  #  |     '),
  '=': g('     |#####|     |#####|     '),
  '/': g('    #|   # |  #  | #   |#    '),
  '\\': g('#    | #   |  #  |   # |    #'),
  '*': g('     |# # #| ### |# # #|     '),
  '#': g(' # # |#####| # # |#####| # # '),
  '<': g('  #| # |#  | # |  #'),
  '>': g('#  | # |  #| # |#  '),
};

/** Font a 3 righe, molto compatto. */
export const THREE: Record<string, string[]> = {
  ' ': g('  |  |  '),
  A: g(' # |###|# #'),
  B: g('## |###|## '),
  C: g(' ##|#  | ##'),
  D: g('## |# #|## '),
  E: g('###|## |###'),
  F: g('###|## |#  '),
  G: g(' ##|# #| ##'),
  H: g('# #|###|# #'),
  I: g('###| # |###'),
  J: g('  #|  #|## '),
  K: g('# #|## |# #'),
  L: g('#  |#  |###'),
  M: g('#   #|## ##|# # #'),
  N: g('## |# #|# #'),
  O: g(' # |# #| # '),
  P: g('###|###|#  '),
  Q: g(' # |# #| ##'),
  R: g('###|## |# #'),
  S: g(' ##| # |## '),
  T: g('###| # | # '),
  U: g('# #|# #|###'),
  V: g('# #|# #| # '),
  W: g('# # #|# # #|## ##'),
  X: g('# #| # |# #'),
  Y: g('# #| # | # '),
  Z: g('## | # | ##'),
  '0': g('###|# #|###'),
  '1': g('## | # |###'),
  '2': g('## | ##|###'),
  '3': g('###| ##|###'),
  '4': g('# #|###|  #'),
  '5': g('###|## | ##'),
  '6': g('#  |###|###'),
  '7': g('###|  #|  #'),
  '8': g('###|###|###'),
  '9': g('###|###|  #'),
  '.': g(' | |#'),
  ',': g('  | #|# '),
  '!': g('#|#|#'),
  '?': g('## |  #| # '),
  '-': g('   |###|   '),
  _: g('   |   |###'),
  ':': g('#| |#'),
  "'": g('#| | '),
  '(': g(' #|# | #'),
  ')': g('# | #|# '),
  '+': g(' # |###| # '),
  '=': g('###|   |###'),
  '/': g('  #| # |#  '),
};

export type FontId = 'block' | 'slant' | 'small';
export const FONT_IDS: readonly FontId[] = ['block', 'slant', 'small'];

export interface FontSpec {
  id: FontId;
  height: number;
  glyphs: Record<string, string[]>;
  /** Ripetizioni orizzontali di ogni colonna (2 = punti larghi il doppio, più «quadrati»). */
  hscale: number;
  /** Inclinazione: spostamento a destra della riga i = floor((height-1-i)/slantDiv); 0 = nessuna. */
  slantDiv: number;
}

export const FONTS: Record<FontId, FontSpec> = {
  block: { id: 'block', height: 5, glyphs: FIVE, hscale: 2, slantDiv: 0 },
  slant: { id: 'slant', height: 5, glyphs: FIVE, hscale: 1, slantDiv: 2 },
  small: { id: 'small', height: 3, glyphs: THREE, hscale: 1, slantDiv: 0 },
};
