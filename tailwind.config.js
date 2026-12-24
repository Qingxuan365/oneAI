/** @type {import('tailwindcss').Config} */
// 语义颜色取自 src/renderer/src/index.css 中的 CSS 变量（RGB 通道），深浅主题只改变量值。
const token = (name) => `rgb(var(--color-${name}) / <alpha-value>)`;

export default {
  content: [
    "./index.html",
    "./src/renderer/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    fontFamily: {
      sans: ['var(--font-ui)'],
      mono: ['var(--font-code)'],
    },
    extend: {
      colors: {
        canvas: token('canvas'),       // 终端区与输入框底色
        surface: token('surface'),     // 侧栏主体、弹窗页眉页脚
        panel: token('panel'),         // 顶栏与侧栏头尾条
        elevated: token('elevated'),   // 弹窗、浮层、菜单
        muted: token('muted'),         // 卡片、徽标、次级控件底色
        control: { DEFAULT: token('control'), hover: token('control-hover') }, // 次级按钮
        hover: token('hover'),         // 通用悬停底色
        selected: token('selected'),   // 当前选中项
        line: { DEFAULT: token('line'), strong: token('line-strong') },
        fg: {
          DEFAULT: token('fg'),
          muted: token('fg-muted'),
          subtle: token('fg-subtle'),
          faint: token('fg-faint'),
        },
        accent: token('accent'),
        primary: { DEFAULT: token('primary'), hover: token('primary-hover') },
        success: token('success'),
        warning: token('warning'),
        danger: token('danger'),
        violet: token('violet'),
      },
      // 字号对齐 macOS 文本样式：Body 13 / Callout 12 / Subheadline 11 / Footnote 10
      fontSize: {
        'footnote': ['0.625rem', { lineHeight: '0.8125rem' }],
        'subhead': ['0.6875rem', { lineHeight: '0.875rem' }],
        '2xs': ['0.75rem', { lineHeight: '1rem' }], // Callout 12
        'ui': ['0.8125rem', { lineHeight: '1.25rem' }], // Body 13
      },
      // 三级圆角，按「外层 = 内层 + 间距」同心嵌套：行项与按钮 8px（rounded-lg）、菜单与浮层 12px、弹窗 16px
      borderRadius: {
        'popover': '0.75rem',
        'sheet': '1rem',
      },
    },
  },
  plugins: [],
}
