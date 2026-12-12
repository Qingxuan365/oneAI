/** 两岸分开缩放，日轮保持正圆，中间留给工作台标题。 */
export function HomeLandscape() {
  return (
    <div className="home-landscape" aria-hidden="true">
      <span className="home-sun" />
      <svg viewBox="0 0 1000 220" preserveAspectRatio="none" fill="currentColor">
        <defs>
          <linearGradient id="home-wash" x2="0" y2="1">
            <stop stopColor="currentColor" />
            <stop offset="1" stopColor="currentColor" stopOpacity="0" />
          </linearGradient>
          <path id="home-pine" d="M0 0l-.5-7-7 1 5-5-4 .4 5-6-3 .5L0-24l3 7-2-.4 4 5-4-.4 6 6-6-1L1 0Z" />
        </defs>
        <g fill="url(#home-wash)">
          <path opacity=".26" d="M0 65l37 17 31-11 14 4 42-27 13 6 16-5 42 37 19-6 28 19 27-15 10 1 25-13 13 7 19-4 39 29 60 41H0Z" />
          <path opacity=".3" d="M570 154l86-44 20 2 36-24 15 5 33-19 15 3 29-21 18 5 26-20 10 2 9-7 51 38 27-6 55 19v67Z" />
          <path opacity=".46" d="M0 67l28 14 33-18 13 4 16-9 11 3 34 33 19 7 28-9 22 11 43-33 10 2 12-7 35 31 9-2 31 25 65 38H0Z" />
          <path opacity=".47" d="M638 163l68-32 20-17 14 1 37-24 13 3 21-11 40 26 37-26 10 2 41-33 12 2 14-11 35 17v103Z" />
          <path opacity=".78" d="M0 75Q31 80 59 97l26-4 38 22 23 4 30 17 32 6 37 26H0ZM1000 79l-25 17-16-3-31 15-33 8-21 16-46 7-60 30h232Z" />
        </g>
        <g opacity=".55">
          <use href="#home-pine" transform="translate(73 101) scale(.62 .94)" />
          <use href="#home-pine" transform="translate(82 98) scale(.4 .55)" />
          <use href="#home-pine" transform="translate(124 118) scale(.36 .5)" />
          <use href="#home-pine" transform="translate(890 124) scale(.55 .66)" />
          <use href="#home-pine" transform="translate(902 119) scale(.7 1.2)" />
          <use href="#home-pine" transform="translate(912 117) scale(.5 .8)" />
          <path d="M654 63q6-2 10 3 4-8 14-8-10 2-14 11-4-6-10-6m-23 12q5-1 8 2 3-6 10-6-7 2-10 8-3-4-8-4m52-27q4 0 7 2 3-5 9-5-6 1-9 7Z" />
        </g>
        <path opacity=".32" d="M17 153l319-1-135 3Zm95 10 104-1-53 3Zm94-17 121-2-51 3Zm433 9 297-2-160 4Zm92 10 95-1-37 3Zm-19-20 127-2-46 3Z" />
      </svg>
    </div>
  );
}
