// Couleurs d'affichage des couleurs Notion (thème clair).
import type { ColorName } from '@shared/styles';

type Swatch = {
  /** Fond d'un nœud. */
  bg: string;
  /** Bordure d'un nœud, trait d'une flèche. */
  stroke: string;
  /** Texte libre. */
  text: string;
  /** Fond d'un post-it (plus soutenu). */
  sticky: string;
};

export const PALETTE: Record<ColorName, Swatch> = {
  gray: { bg: '#f1f1ef', stroke: '#9b9a97', text: '#787774', sticky: '#e3e2e0' },
  brown: { bg: '#f4eeee', stroke: '#937264', text: '#9f6b53', sticky: '#eee0da' },
  orange: { bg: '#fbecdd', stroke: '#d9730d', text: '#d9730d', sticky: '#fadec9' },
  yellow: { bg: '#fbf3db', stroke: '#dfab01', text: '#cb912f', sticky: '#fdecc8' },
  green: { bg: '#edf3ec', stroke: '#0f7b6c', text: '#448361', sticky: '#dbeddb' },
  blue: { bg: '#e7f3f8', stroke: '#0b6e99', text: '#337ea9', sticky: '#d3e5ef' },
  purple: { bg: '#f6f3f9', stroke: '#6940a5', text: '#9065b0', sticky: '#e8deee' },
  pink: { bg: '#faf1f5', stroke: '#ad1a72', text: '#c14c8a', sticky: '#f5e0e9' },
  red: { bg: '#fdebec', stroke: '#e03e3e', text: '#d44c47', sticky: '#ffe2dd' },
};

export const DEFAULT_STROKE = '#9b9a97';
export const DEFAULT_TEXT = '#37352f';
export const DEFAULT_STICKY = PALETTE.yellow.sticky;
