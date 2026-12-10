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

const MONOKAI_TERMINAL_THEME = {
  background: '#272822', foreground: '#f8f8f2', cursor: '#f8f8f0', selectionBackground: '#49483e',
  black: '#75715e', red: '#f92672', green: '#a6e22e', yellow: '#e6db74', blue: '#66d9ef',
  magenta: '#ae81ff', cyan: '#a1efe4', white: '#cfcfc2', brightBlack: '#8f8b77',
  brightRed: '#ff5c93', brightGreen: '#bdeb4f', brightYellow: '#f4ea9a', brightBlue: '#8fe3f5',
  brightMagenta: '#c4a5ff', brightCyan: '#bcf5ee', brightWhite: '#f9f8f5',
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

const IDEA_CLASSIC_LIGHT_TERMINAL_THEME = {
  background: '#ffffff', foreground: '#080808', cursor: '#000000', selectionBackground: '#a6d2ff',
  black: '#000000', red: '#c7222d', green: '#4a9249', yellow: '#a46704', blue: '#2470b3',
  magenta: '#7444d4', cyan: '#077a7f', white: '#6e6e6e', brightBlack: '#808080',
  brightRed: '#db3b4b', brightGreen: '#369650', brightYellow: '#c27d04', brightBlue: '#3574f0',
  brightMagenta: '#834df0', brightCyan: '#039ba1', brightWhite: '#080808',
};

// One Dark：色值取自 Atom 编辑器的 One Dark 主题（MIT），亮色取自 One Dark Pro 的终端配色
const ONE_DARK_TERMINAL_THEME = {
  background: '#282c34', foreground: '#abb2bf', cursor: '#528bff', selectionBackground: '#528bff40',
  black: '#3f4451', red: '#e06c75', green: '#98c379', yellow: '#e5c07b', blue: '#61afef',
  magenta: '#c678dd', cyan: '#56b6c2', white: '#d7dae0', brightBlack: '#7f848e',
  brightRed: '#ff7b86', brightGreen: '#b1e18b', brightYellow: '#efb074', brightBlue: '#67cdff',
  brightMagenta: '#e48bff', brightCyan: '#63d4e0', brightWhite: '#ffffff',
};

const GITHUB_LIGHT_TERMINAL_THEME = {
  background: '#ffffff', foreground: '#24292f', cursor: '#0969da', selectionBackground: '#0969da30',
  black: '#24292f', red: '#cf222e', green: '#116329', yellow: '#4d2d00', blue: '#0969da',
  magenta: '#8250df', cyan: '#1b7c83', white: '#57606a', brightBlack: '#6e7781',
  brightRed: '#a40e26', brightGreen: '#1a7f37', brightYellow: '#633c01', brightBlue: '#218bff',
  brightMagenta: '#a475f9', brightCyan: '#3192aa', brightWhite: '#24292f',
};

const GRUVBOX_DARK_TERMINAL_THEME = {
  background: '#282828', foreground: '#ebdbb2', cursor: '#fabd2f', selectionBackground: '#665c54',
  black: '#504945', red: '#cc241d', green: '#98971a', yellow: '#d79921', blue: '#458588',
  magenta: '#b16286', cyan: '#689d6a', white: '#a89984', brightBlack: '#928374',
  brightRed: '#fb4934', brightGreen: '#b8bb26', brightYellow: '#fabd2f', brightBlue: '#83a598',
  brightMagenta: '#d3869b', brightCyan: '#8ec07c', brightWhite: '#ebdbb2',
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
  monokai: MONOKAI_TERMINAL_THEME,
  'solarized-dark': SOLARIZED_DARK_TERMINAL_THEME,
  'solarized-light': SOLARIZED_LIGHT_TERMINAL_THEME,
  'idea-classic-light': IDEA_CLASSIC_LIGHT_TERMINAL_THEME,
  'one-dark': ONE_DARK_TERMINAL_THEME,
  'github-light': GITHUB_LIGHT_TERMINAL_THEME,
  'gruvbox-dark': GRUVBOX_DARK_TERMINAL_THEME,
};

/** 启用工作区壁纸时终端底色透明，透出底层壁纸与主题遮罩 */
export function resolveXtermTheme(theme: ThemeId, transparentBackground: boolean) {
  const base = TERMINAL_THEMES[theme];
  return transparentBackground ? { ...base, background: 'rgba(0, 0, 0, 0)' } : base;
}
