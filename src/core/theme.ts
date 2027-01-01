/** 界面主题类型：全站统一使用，CSS 与 Canvas 渲染共用。 */
export type Theme = 'dark' | 'light';

/**
 * 配色模式：default 为默认配色；colorblind 为色弱友好配色。
 * 色弱友好模式只替换语义色（代表「正常 / 正向 / 反向 / 警示」的绿红等），
 * 不改变器皿、木料、金属等中性造型色。
 */
export type ColorVisionMode = 'default' | 'colorblind';
