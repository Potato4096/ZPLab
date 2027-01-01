/** 界面图标：独立 SVG 资源位于根目录 assets/ui，这里只做统一导出，不在代码中绘制。 */

import back from '../../assets/ui/back.svg?raw';
import chem from '../../assets/ui/chem.svg?raw';
import circuit from '../../assets/ui/circuit.svg?raw';
import close from '../../assets/ui/close.svg?raw';
import colorblind from '../../assets/ui/colorblind.svg?raw';
import copy from '../../assets/ui/copy.svg?raw';
import fit from '../../assets/ui/fit.svg?raw';
import logo from '../../assets/ui/logo.svg?raw';
import mechanics from '../../assets/ui/mechanics.svg?raw';
import minus from '../../assets/ui/minus.svg?raw';
import pause from '../../assets/ui/pause.svg?raw';
import play from '../../assets/ui/play.svg?raw';
import moon from '../../assets/ui/moon.svg?raw';
import plus from '../../assets/ui/plus.svg?raw';
import redo from '../../assets/ui/redo.svg?raw';
import reset from '../../assets/ui/reset.svg?raw';
import save from '../../assets/ui/save.svg?raw';
import soundOff from '../../assets/ui/sound-off.svg?raw';
import soundOn from '../../assets/ui/sound-on.svg?raw';
import sun from '../../assets/ui/sun.svg?raw';
import textbook from '../../assets/ui/textbook.svg?raw';
import trash from '../../assets/ui/trash.svg?raw';
import undo from '../../assets/ui/undo.svg?raw';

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
  copy,
  chem,
  mechanics,
  circuit,
  logo,
  play,
  pause,
  reset,
  save,
  textbook,
  close,
  colorblind,
  soundOn,
  soundOff,
} as const;
