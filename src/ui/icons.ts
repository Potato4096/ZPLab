/** 界面图标：独立 SVG 资源位于 src/assets/icons，这里只做统一导出，不在代码中绘制。 */

import back from '../assets/icons/back.svg?raw';
import chem from '../assets/icons/chem.svg?raw';
import circuit from '../assets/icons/circuit.svg?raw';
import fit from '../assets/icons/fit.svg?raw';
import logo from '../assets/icons/logo.svg?raw';
import mechanics from '../assets/icons/mechanics.svg?raw';
import minus from '../assets/icons/minus.svg?raw';
import moon from '../assets/icons/moon.svg?raw';
import plus from '../assets/icons/plus.svg?raw';
import redo from '../assets/icons/redo.svg?raw';
import sun from '../assets/icons/sun.svg?raw';
import trash from '../assets/icons/trash.svg?raw';
import undo from '../assets/icons/undo.svg?raw';

export const ICON = {
  sun,
  moon,
  back,
  undo,
  redo,
  plus,
  minus,
  fit,
  trash,
  chem,
  mechanics,
  circuit,
  logo,
} as const;
