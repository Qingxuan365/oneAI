import type { ThemeId } from './types';

/** 各界面主题对应的 xterm 配色；新增主题须同步 shared/types.ts、index.css 与 index.html */

const DARK_TERMINAL_THEME = {
  background: '#161618', foreground: '#f5f5f7', cursor: '#409cff', selectionBackground: '#0a84ff40',
  black: '#48484a', red: '#ff453a', green: '#30d158', yellow: '#ffd60a', blue: '#409cff',
  magenta: '#bf5af2', cyan: '#64d2ff', white: '#d1d1d6', brightBlack: '#636366',
  brightRed: '#ff6961', brightGreen: '#4cd964', brightYellow: '#ffe620', brightBlue: '#70b5ff',
  brightMagenta: '#da8fff', brightCyan: '#8ce0ff', brightWhite: '#ffffff',
};

const LIGHT_TERMINAL_THEME = {
  background: '#ffffff', foreground: '#1d1d1f', cursor: '#007aff', selectionBackground: '#007aff38',
  black: '#1d1d1f', red: '#d70015', green: '#248a3d', yellow: '#a86800', blue: '#0071e3',
  magenta: '#8944ab', cyan: '#0071a4', white: '#6e6e73', brightBlack: '#525257',
  brightRed: '#b80012', brightGreen: '#1e7a34', brightYellow: '#8f5800', brightBlue: '#007aff',
  brightMagenta: '#af52de', brightCyan: '#007aff', brightWhite: '#1d1d1f',
};

const BEAN_TERMINAL_THEME = {
  background: '#cce8cf', foreground: '#223226', cursor: '#0e5e8a', selectionBackground: '#0e5e8a38',
  black: '#223226', red: '#b91c28', green: '#146e32', yellow: '#7a5200', blue: '#0e5e8a',
  magenta: '#6e40be', cyan: '#0b6b70', white: '#4c6250', brightBlack: '#3f5a45',
  brightRed: '#9a1520', brightGreen: '#0f5a28', brightYellow: '#6a4600', brightBlue: '#0a4c70',
  brightMagenta: '#5a30a0', brightCyan: '#085a5e', brightWhite: '#223226',
};

const PARCHMENT_TERMINAL_THEME = {
  background: '#f4ecd8', foreground: '#3b3126', cursor: '#1e64a0', selectionBackground: '#1e64a038',
  black: '#3b3126', red: '#be2828', green: '#28733c', yellow: '#8a5a00', blue: '#1e64a0',
  magenta: '#7846b4', cyan: '#16707a', white: '#6b5a46', brightBlack: '#5a4c3a',
  brightRed: '#9a1c1c', brightGreen: '#1e5a2e', brightYellow: '#734a00', brightBlue: '#14508a',
  brightMagenta: '#60388f', brightCyan: '#105a63', brightWhite: '#3b3126',
};

const DUSK_TERMINAL_THEME = {
  background: '#1e1b18', foreground: '#e2d8c6', cursor: '#e0a85a', selectionBackground: '#e0a85a38',
  black: '#4a433a', red: '#e8786e', green: '#8cc36e', yellow: '#e8b850', blue: '#7fa8d0',
  magenta: '#be96dc', cyan: '#78c0b4', white: '#cdc2af', brightBlack: '#7a705f',
  brightRed: '#f0948a', brightGreen: '#a4d488', brightYellow: '#f0cc78', brightBlue: '#9cc0e2',
  brightMagenta: '#d0b0e8', brightCyan: '#94d2c8', brightWhite: '#f2eadb',
};

const NORD_TERMINAL_THEME = {
  background: '#2e3440', foreground: '#d8dee9', cursor: '#88c0d0', selectionBackground: '#88c0d040',
  black: '#3b4252', red: '#d77882', green: '#a3be8c', yellow: '#ebcb8b', blue: '#81a1c1',
  magenta: '#b48ead', cyan: '#88c0d0', white: '#e5e9f0', brightBlack: '#6a7690',
  brightRed: '#e0919a', brightGreen: '#b5cf9f', brightYellow: '#f2d9a3', brightBlue: '#9bb6d0',
  brightMagenta: '#c4a3bd', brightCyan: '#8fbcbb', brightWhite: '#eceff4',
};

const LAVENDER_TERMINAL_THEME = {
  background: '#ece8f4', foreground: '#2c263e', cursor: '#4252b2', selectionBackground: '#4252b238',
  black: '#2c263e', red: '#b9233c', green: '#1e6e46', yellow: '#8a5a00', blue: '#4252b2', magenta: '#703eb4', cyan: '#136a78', white: '#5c5476',
  brightBlack: '#544c6e', brightRed: '#951a2f', brightGreen: '#17593a', brightYellow: '#734a00', brightBlue: '#323f96',
  brightMagenta: '#5a3092', brightCyan: '#0e5560', brightWhite: '#2c263e',
};

const MIST_TERMINAL_THEME = {
  background: '#e4e9ee', foreground: '#212a34', cursor: '#146096', selectionBackground: '#14609638',
  black: '#212a34', red: '#be2832', green: '#186c3c', yellow: '#8e5c00', blue: '#146096', magenta: '#7046b4', cyan: '#12687a', white: '#526070',
  brightBlack: '#485664', brightRed: '#9a1c26', brightGreen: '#125a31', brightYellow: '#764c00', brightBlue: '#0e4e7c',
  brightMagenta: '#5a3892', brightCyan: '#0e5463', brightWhite: '#212a34',
};

const FOREST_TERMINAL_THEME = {
  background: '#181f1b', foreground: '#d6e2d6', cursor: '#7ec896', selectionBackground: '#7ec89638',
  black: '#5b7062', red: '#e87c76', green: '#8ccd82', yellow: '#e2be64', blue: '#7fb0d8', magenta: '#b896d8', cyan: '#78c8b8', white: '#c4d2c4',
  brightBlack: '#7a8e7e', brightRed: '#f0968f', brightGreen: '#a6dc9c', brightYellow: '#ecd085', brightBlue: '#9cc4e4',
  brightMagenta: '#cdb0e6', brightCyan: '#96d8ca', brightWhite: '#eef5ee',
};

const INK_TERMINAL_THEME = {
  background: '#161a26', foreground: '#d8deec', cursor: '#8aaaf0', selectionBackground: '#8aaaf038',
  black: '#5a6890', red: '#ec7a80', green: '#82c88c', yellow: '#e6be64', blue: '#8aaaf0', magenta: '#ba98e2', cyan: '#78c4d4', white: '#c4cce0',
  brightBlack: '#808aa6', brightRed: '#f4949a', brightGreen: '#9cd8a4', brightYellow: '#f0d086', brightBlue: '#a6c0f6',
  brightMagenta: '#d0b2ee', brightCyan: '#96d6e2', brightWhite: '#f0f3fa',
};

const DARCULA_TERMINAL_THEME = {
  background: '#2b2b2b', foreground: '#a9b7c6', cursor: '#bbbbbb', selectionBackground: '#21428399',
  black: '#555555', red: '#ff6b68', green: '#a8c023', yellow: '#d6bf55', blue: '#5394ec',
  magenta: '#ae8abe', cyan: '#299999', white: '#bbbbbb', brightBlack: '#787878',
  brightRed: '#ff8785', brightGreen: '#bdd74a', brightYellow: '#ffc66d', brightBlue: '#589df6',
  brightMagenta: '#c3a3d2', brightCyan: '#3dbcbc', brightWhite: '#ffffff',
};

const MATERIAL_TERMINAL_THEME = {
  background: '#263238', foreground: '#eeffff', cursor: '#ffcc00', selectionBackground: '#546e7a66',
  black: '#546e7a', red: '#f07178', green: '#c3e88d', yellow: '#ffcb6b', blue: '#82aaff',
  magenta: '#c792ea', cyan: '#89ddff', white: '#b0bec5', brightBlack: '#78909c',
  brightRed: '#ff5370', brightGreen: '#d1f0a5', brightYellow: '#ffe08a', brightBlue: '#a1bfff',
  brightMagenta: '#dab4f2', brightCyan: '#a9e8ff', brightWhite: '#ffffff',
};

const MONOKAI_TERMINAL_THEME = {
  background: '#272822', foreground: '#f8f8f2', cursor: '#f8f8f0', selectionBackground: '#49483e',
  black: '#75715e', red: '#f92672', green: '#a6e22e', yellow: '#e6db74', blue: '#66d9ef',
  magenta: '#ae81ff', cyan: '#a1efe4', white: '#cfcfc2', brightBlack: '#8f8b77',
  brightRed: '#ff5c93', brightGreen: '#bdeb4f', brightYellow: '#f4ea9a', brightBlue: '#8fe3f5',
  brightMagenta: '#c4a5ff', brightCyan: '#bcf5ee', brightWhite: '#f9f8f5',
};

const MARIANA_TERMINAL_THEME = {
  background: '#2e3842', foreground: '#d8dee9', cursor: '#f9ae58', selectionBackground: '#596673b3',
  black: '#647382', red: '#ee6a6f', green: '#a3ce9e', yellow: '#fab763', blue: '#6699cc',
  magenta: '#c594c5', cyan: '#5fb4b4', white: '#d8dee9', brightBlack: '#a6acb9',
  brightRed: '#f58b8f', brightGreen: '#b9dcb5', brightYellow: '#fcc98a', brightBlue: '#86b1da',
  brightMagenta: '#d6b0d6', brightCyan: '#7fc7c7', brightWhite: '#ffffff',
};

const BREAKERS_TERMINAL_THEME = {
  background: '#fcfdfd', foreground: '#333333', cursor: '#449999', selectionBackground: '#d8dcdfb3',
  black: '#333333', red: '#d63a44', green: '#4f8c48', yellow: '#b87a1f', blue: '#3f7fbf',
  magenta: '#8f5288', cyan: '#2f8484', white: '#6b6b6b', brightBlack: '#666666',
  brightRed: '#b8222c', brightGreen: '#3e7d38', brightYellow: '#9a6410', brightBlue: '#2f69a5',
  brightMagenta: '#774471', brightCyan: '#236b6b', brightWhite: '#333333',
};

const SOLARIZED_DARK_TERMINAL_THEME = {
  background: '#042029', foreground: '#839496', cursor: '#819090', selectionBackground: '#124455',
  black: '#586e75', red: '#dc322f', green: '#859900', yellow: '#b58900', blue: '#268bd2',
  magenta: '#d33682', cyan: '#2aa198', white: '#eee8d5', brightBlack: '#657b83',
  brightRed: '#e8584f', brightGreen: '#9bb300', brightYellow: '#d0a000', brightBlue: '#4aa5e8',
  brightMagenta: '#e0589a', brightCyan: '#3fbfb5', brightWhite: '#fdf6e3',
};

const SOLARIZED_LIGHT_TERMINAL_THEME = {
  background: '#fdf6e3', foreground: '#586e75', cursor: '#073642', selectionBackground: '#d9d2b8',
  black: '#073642', red: '#dc322f', green: '#6b7d00', yellow: '#9a7400', blue: '#1f78b6',
  magenta: '#d33682', cyan: '#1f8a82', white: '#657b83', brightBlack: '#586e75',
  brightRed: '#cb4b16', brightGreen: '#5a6b00', brightYellow: '#7d5e00', brightBlue: '#1a68a0',
  brightMagenta: '#6c71c4', brightCyan: '#176b64', brightWhite: '#073642',
};

const COBALT_TERMINAL_THEME = {
  background: '#002240', foreground: '#ffffff', cursor: '#ffffff', selectionBackground: '#b36539bf',
  black: '#3b5f8a', red: '#ff628c', green: '#3ad900', yellow: '#ffdd00', blue: '#0088ff',
  magenta: '#d08cff', cyan: '#5ce1e6', white: '#d6e4f5', brightBlack: '#6c8db5',
  brightRed: '#ff8aa8', brightGreen: '#6ff03a', brightYellow: '#ffee80', brightBlue: '#4da8ff',
  brightMagenta: '#e0b0ff', brightCyan: '#8cf0f3', brightWhite: '#ffffff',
};

const IDEA_CLASSIC_LIGHT_TERMINAL_THEME = {
  background: '#ffffff', foreground: '#080808', cursor: '#000000', selectionBackground: '#a6d2ff',
  black: '#000000', red: '#c7222d', green: '#4a9249', yellow: '#a46704', blue: '#2470b3',
  magenta: '#7444d4', cyan: '#077a7f', white: '#6e6e6e', brightBlack: '#808080',
  brightRed: '#db3b4b', brightGreen: '#369650', brightYellow: '#c27d04', brightBlue: '#3574f0',
  brightMagenta: '#834df0', brightCyan: '#039ba1', brightWhite: '#080808',
};

const IDEA_LIGHT_TERMINAL_THEME = {
  background: '#ffffff', foreground: '#080808', cursor: '#080808', selectionBackground: '#a6d2ff',
  black: '#27282e', red: '#db3b4b', green: '#208a3c', yellow: '#a46704', blue: '#3369d6',
  magenta: '#7444d4', cyan: '#077a7f', white: '#6c707e', brightBlack: '#818594',
  brightRed: '#ad2b38', brightGreen: '#1f7536', brightYellow: '#8a5600', brightBlue: '#315fbd',
  brightMagenta: '#643cb8', brightCyan: '#096a6e', brightWhite: '#080808',
};

const IDEA_DARK_TERMINAL_THEME = {
  background: '#1e1f22', foreground: '#bcbec4', cursor: '#ced0d6', selectionBackground: '#2e436e',
  black: '#4e5157', red: '#db5c5c', green: '#5fad65', yellow: '#f2c55c', blue: '#548af7',
  magenta: '#a571e6', cyan: '#42b1a4', white: '#bcbec4', brightBlack: '#6f737a',
  brightRed: '#e37774', brightGreen: '#73bd79', brightYellow: '#f5d273', brightBlue: '#6b9bfa',
  brightMagenta: '#b589ec', brightCyan: '#60c0b5', brightWhite: '#dfe1e5',
};

const IDEA_CONTRAST_TERMINAL_THEME = {
  background: '#131314', foreground: '#ffffff', cursor: '#ffffff', selectionBackground: '#3333ff',
  black: '#808080', red: '#fa3232', green: '#54b33e', yellow: '#ffbf66', blue: '#33ccff',
  magenta: '#ff96ff', cyan: '#37cccc', white: '#ffffff', brightBlack: '#b3b3b3',
  brightRed: '#ff5a5a', brightGreen: '#6fd458', brightYellow: '#ffd08a', brightBlue: '#66d9ff',
  brightMagenta: '#ffb3ff', brightCyan: '#5fe0e0', brightWhite: '#ffffff',
};

const KIRO_DARK_TERMINAL_THEME = {
  background: '#211d25', foreground: '#f2f1f4', cursor: '#b080ff', selectionBackground: '#b080ff40',
  black: '#4a464f', red: '#ff8080', green: '#80ffb5', yellow: '#fff2b3', blue: '#8dc8fb',
  magenta: '#8e47ff', cyan: '#80f4ff', white: '#d0cdd6', brightBlack: '#938f9b',
  brightRed: '#ffa3a3', brightGreen: '#a3ffc9', brightYellow: '#fff7cc', brightBlue: '#a9d9fc',
  brightMagenta: '#b080ff', brightCyan: '#a3f8ff', brightWhite: '#ffffff',
};

const KIRO_LIGHT_TERMINAL_THEME = {
  background: '#f2f1f4', foreground: '#352f3d', cursor: '#7138cc', selectionBackground: '#7138cc33',
  black: '#352f3d', red: '#993333', green: '#367c53', yellow: '#a38400', blue: '#2d6a9f',
  magenta: '#8e47ff', cyan: '#0a7f8a', white: '#6b6573', brightBlack: '#938f9b',
  brightRed: '#7a2626', brightGreen: '#2a6342', brightYellow: '#806800', brightBlue: '#235480',
  brightMagenta: '#7138cc', brightCyan: '#086772', brightWhite: '#352f3d',
};

// One Dark：色值取自 Atom 编辑器的 One Dark 主题（MIT），亮色取自 One Dark Pro 的终端配色
const ONE_DARK_TERMINAL_THEME = {
  background: '#282c34', foreground: '#abb2bf', cursor: '#528bff', selectionBackground: '#528bff40',
  black: '#3f4451', red: '#e06c75', green: '#98c379', yellow: '#e5c07b', blue: '#61afef',
  magenta: '#c678dd', cyan: '#56b6c2', white: '#d7dae0', brightBlack: '#7f848e',
  brightRed: '#ff7b86', brightGreen: '#b1e18b', brightYellow: '#efb074', brightBlue: '#67cdff',
  brightMagenta: '#e48bff', brightCyan: '#63d4e0', brightWhite: '#ffffff',
};

const TERMINAL_THEMES: Record<ThemeId, typeof DARK_TERMINAL_THEME> = {
  light: LIGHT_TERMINAL_THEME,
  dark: DARK_TERMINAL_THEME,
  bean: BEAN_TERMINAL_THEME,
  parchment: PARCHMENT_TERMINAL_THEME,
  dusk: DUSK_TERMINAL_THEME,
  nord: NORD_TERMINAL_THEME,
  lavender: LAVENDER_TERMINAL_THEME,
  mist: MIST_TERMINAL_THEME,
  forest: FOREST_TERMINAL_THEME,
  ink: INK_TERMINAL_THEME,
  darcula: DARCULA_TERMINAL_THEME,
  material: MATERIAL_TERMINAL_THEME,
  monokai: MONOKAI_TERMINAL_THEME,
  mariana: MARIANA_TERMINAL_THEME,
  breakers: BREAKERS_TERMINAL_THEME,
  'solarized-dark': SOLARIZED_DARK_TERMINAL_THEME,
  'solarized-light': SOLARIZED_LIGHT_TERMINAL_THEME,
  cobalt: COBALT_TERMINAL_THEME,
  'idea-classic-light': IDEA_CLASSIC_LIGHT_TERMINAL_THEME,
  'idea-light': IDEA_LIGHT_TERMINAL_THEME,
  'idea-dark': IDEA_DARK_TERMINAL_THEME,
  'idea-contrast': IDEA_CONTRAST_TERMINAL_THEME,
  'kiro-dark': KIRO_DARK_TERMINAL_THEME,
  'kiro-light': KIRO_LIGHT_TERMINAL_THEME,
  'one-dark': ONE_DARK_TERMINAL_THEME,
};

/** 启用工作区壁纸时终端底色透明，透出底层壁纸与主题遮罩 */
export function resolveXtermTheme(theme: ThemeId, transparentBackground: boolean) {
  const base = TERMINAL_THEMES[theme];
  return transparentBackground ? { ...base, background: 'rgba(0, 0, 0, 0)' } : base;
}
