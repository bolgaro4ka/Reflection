import type { ITheme } from '@xterm/xterm'

/**
 * Цветовая схема, повторяющая дефолтный терминал Ubuntu
 * (Tango-палитра, тёмно-пурпурный фон #300a24, жирный шрифт = яркий цвет).
 */
export const ubuntuTheme: ITheme = {
  background: 'rgba(48, 10, 36, 0.92)',
  foreground: '#eeeeec',

  cursor: '#bbbbbb',
  cursorAccent: '#300a24',

  selectionBackground: 'rgba(255, 255, 255, 0.25)',
  selectionInactiveBackground: 'rgba(255, 255, 255, 0.12)',

  // Стандартные 8 цветов Tango
  black: '#2e3436',
  red: '#cc0000',
  green: '#4e9a06',
  yellow: '#c4a000',
  blue: '#3465a4',
  magenta: '#75507b',
  cyan: '#06989a',
  white: '#d3d7cf',

  // Яркие 8 цветов Tango
  brightBlack: '#555753',
  brightRed: '#ef2929',
  brightGreen: '#8ae234',
  brightYellow: '#fce94f',
  brightBlue: '#729fcf',
  brightMagenta: '#ad7fa8',
  brightCyan: '#34e2e2',
  brightWhite: '#eeeeec',
}

/** Опции подсветки результатов поиска */
export const searchDecorations = {
  matchBackground: '#ffcc00',
  matchOverviewRuler: '#ffcc00',
  activeMatchBackground: '#ff6600',
  activeMatchColorOverviewRuler: '#ff6600',
}
