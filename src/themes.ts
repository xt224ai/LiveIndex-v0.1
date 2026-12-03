export type ThemeId = 'mint' | 'sakura' | 'night';

export interface ThemeDef {
  id: ThemeId;
  name: string;
  desc: string;
  /** 高德 JS API 底图风格 */
  mapStyle: string;
}

export const THEMES: ThemeDef[] = [
  {
    id: 'mint',
    name: '薄荷奶盖',
    desc: '奶油底 + 薄荷绿，白天看图清爽',
    mapStyle: 'amap://styles/fresh',
  },
  {
    id: 'sakura',
    name: '樱花软糖',
    desc: '粉彩糖果色，软萌治愈',
    mapStyle: 'amap://styles/macaron',
  },
  {
    id: 'night',
    name: '星夜导航',
    desc: '深夜蓝 + 霓虹点缀，适合熬夜看房',
    mapStyle: 'amap://styles/darkblue',
  },
];
