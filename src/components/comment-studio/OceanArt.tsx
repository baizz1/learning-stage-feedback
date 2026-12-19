/**
 * 海洋主题插画，全部手绘 SVG，不依赖外部图片。
 * 颜色取自页面的浅蓝色板，放大缩小都不会糊。
 */

type ArtProps = { className?: string };

/** 首页主视觉：海面、纸船载着一封信、鲸鱼尾巴、海鸥 */
export function HeroScene({ className }: ArtProps) {
  return (
    <svg className={className} viewBox="0 0 560 300" role="img" aria-label="海面上一只纸船载着信，旁边有鲸鱼">
      <defs>
        <linearGradient id="hs-sky" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#e9f6ff" />
          <stop offset="1" stopColor="#cfeafc" />
        </linearGradient>
        <linearGradient id="hs-sea1" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#8fd0f5" />
          <stop offset="1" stopColor="#5fb1ea" />
        </linearGradient>
        <linearGradient id="hs-sea2" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#5fb1ea" />
          <stop offset="1" stopColor="#2f93dc" />
        </linearGradient>
        <linearGradient id="hs-sea3" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#3aa0e2" />
          <stop offset="1" stopColor="#1f77c0" />
        </linearGradient>
        <clipPath id="hs-clip">
          <rect width="560" height="300" rx="28" />
        </clipPath>
      </defs>
      <g clipPath="url(#hs-clip)">
        <rect width="560" height="300" fill="url(#hs-sky)" />
        {/* 太阳与光晕 */}
        <circle cx="452" cy="74" r="46" fill="#fff6d8" opacity="0.7" />
        <circle cx="452" cy="74" r="30" fill="#ffe7a3" />
        {/* 云 */}
        <g fill="#fff" opacity="0.95">
          <ellipse cx="118" cy="62" rx="46" ry="15" />
          <ellipse cx="146" cy="52" rx="28" ry="17" />
          <ellipse cx="98" cy="54" rx="20" ry="12" />
          <ellipse cx="330" cy="40" rx="34" ry="10" />
          <ellipse cx="350" cy="33" rx="20" ry="12" />
        </g>
        {/* 海鸥 */}
        <g fill="none" stroke="#5b7690" strokeWidth="2.4" strokeLinecap="round">
          <path d="M228 78 q8 -9 16 0 q8 -9 16 0" />
          <path d="M268 100 q6 -7 12 0 q6 -7 12 0" />
        </g>
        {/* 远处的海 */}
        <path d="M0 160 C70 146 130 172 200 160 S330 146 400 160 S500 170 560 156 V300 H0 Z" fill="url(#hs-sea1)" />
        {/* 鲸鱼尾巴 */}
        <g transform="translate(78 120)">
          <path d="M40 56 C38 36 30 22 14 16 C28 14 40 22 46 32 C52 22 64 14 78 16 C62 22 54 36 52 56 Z" fill="#1f77c0" />
          <path d="M30 60 q16 -10 32 0" stroke="#e3f2fd" strokeWidth="3" fill="none" strokeLinecap="round" />
          <g fill="#ffffff" opacity="0.9">
            <circle cx="20" cy="8" r="3" />
            <circle cx="70" cy="4" r="2.4" />
            <circle cx="84" cy="10" r="2" />
          </g>
        </g>
        {/* 中间的海浪 */}
        <path d="M0 196 C60 180 120 206 190 194 S320 178 390 194 S500 206 560 188 V300 H0 Z" fill="url(#hs-sea2)" />
        {/* 纸船与信 */}
        <g className="hs-boat" transform="translate(300 128)">
          <path d="M8 62 L132 62 L112 86 L28 86 Z" fill="#ffffff" />
          <path d="M8 62 L70 62 L50 86 L28 86 Z" fill="#e3f2fd" />
          <path d="M70 6 L70 62 L22 62 Z" fill="#ffffff" />
          <path d="M70 6 L70 62 L116 62 Z" fill="#c4e4fa" />
          {/* 信封 */}
          <g transform="translate(76 20) rotate(8)">
            <rect width="44" height="30" rx="4" fill="#fff4dc" stroke="#f2c46d" strokeWidth="2" />
            <path d="M2 3 L22 17 L42 3" fill="none" stroke="#f2c46d" strokeWidth="2" strokeLinejoin="round" />
            <path d="M22 26 c-6 -4 -9 -7 -9 -10 a4 4 0 0 1 9 -1 a4 4 0 0 1 9 1 c0 3 -3 6 -9 10z" fill="#ff8a7a" />
          </g>
        </g>
        {/* 近处的海浪 */}
        <path d="M0 236 C80 218 150 248 230 234 S380 216 460 236 S530 246 560 232 V300 H0 Z" fill="url(#hs-sea3)" />
        <g fill="none" stroke="#e3f2fd" strokeWidth="3" strokeLinecap="round" opacity="0.8">
          <path d="M40 262 q14 -8 28 0" />
          <path d="M210 272 q14 -8 28 0" />
          <path d="M420 258 q14 -8 28 0" />
        </g>
        {/* 泡泡 */}
        <g fill="none" stroke="#ffffff" strokeWidth="2" opacity="0.85">
          <circle cx="500" cy="270" r="6" />
          <circle cx="516" cy="252" r="4" />
          <circle cx="160" cy="282" r="5" />
        </g>
      </g>
    </svg>
  );
}

/** 拖入文件区域：漂流瓶，里面卷着一封信 */
export function MessageBottle({ className }: ArtProps) {
  return (
    <svg className={className} viewBox="0 0 160 130" role="img" aria-label="漂流瓶">
      <defs>
        <linearGradient id="mb-glass" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#e3f2fd" />
          <stop offset="1" stopColor="#95cdf3" />
        </linearGradient>
      </defs>
      <path d="M8 108 C30 98 50 116 80 106 S130 98 152 108" fill="none" stroke="#95cdf3" strokeWidth="4" strokeLinecap="round" />
      <path d="M22 120 C40 112 58 126 82 118 S120 112 140 120" fill="none" stroke="#c4e4fa" strokeWidth="4" strokeLinecap="round" />
      <g transform="rotate(-18 80 64)">
        <rect x="104" y="52" width="20" height="22" rx="4" fill="#c98d55" />
        <rect x="100" y="56" width="6" height="14" rx="2" fill="#a86f3c" />
        <path d="M36 44 h56 a12 12 0 0 1 12 12 v14 a12 12 0 0 1 -12 12 h-56 a22 22 0 0 1 0 -38 z" fill="url(#mb-glass)" stroke="#5fb1ea" strokeWidth="3" />
        <rect x="42" y="52" width="46" height="22" rx="11" fill="#fff4dc" stroke="#f2c46d" strokeWidth="2" />
        <path d="M50 60 h28 M50 66 h20" stroke="#f2c46d" strokeWidth="2" strokeLinecap="round" />
        <path d="M44 50 q8 -4 18 -2" stroke="#ffffff" strokeWidth="3" fill="none" strokeLinecap="round" />
      </g>
      <g fill="#ffd36b">
        <path d="M24 26 l3 7 7 3 -7 3 -3 7 -3 -7 -7 -3 7 -3z" />
        <path d="M134 18 l2 5 5 2 -5 2 -2 5 -2 -5 -5 -2 5 -2z" />
      </g>
    </svg>
  );
}

/** 小鲸鱼：空状态、完成状态用 */
export function WhaleBuddy({ className, happy = true }: ArtProps & { happy?: boolean }) {
  return (
    <svg className={className} viewBox="0 0 180 130" role="img" aria-label="小鲸鱼">
      <g fill="none" stroke="#5fb1ea" strokeWidth="3" strokeLinecap="round">
        <path d="M84 30 q-4 -14 -14 -20" />
        <path d="M88 28 q0 -16 0 -22" />
        <path d="M92 30 q4 -14 14 -20" />
      </g>
      <path d="M150 70 C164 58 172 56 176 60 C170 66 166 72 168 82 C160 78 154 78 148 82 Z" fill="#2f93dc" />
      <path d="M20 78 C20 50 48 34 84 34 C122 34 152 52 152 80 C152 104 124 116 86 116 C46 116 20 104 20 78 Z" fill="#5fb1ea" />
      <path d="M26 88 C40 108 70 112 92 112 C120 112 142 104 150 88 C130 98 110 100 88 100 C62 100 42 96 26 88 Z" fill="#e3f2fd" />
      <circle cx="58" cy="70" r="6" fill="#0f3557" />
      <circle cx="60" cy="68" r="2" fill="#ffffff" />
      <ellipse cx="44" cy="84" rx="8" ry="4" fill="#ff9e91" opacity="0.6" />
      {happy ? (
        <path d="M66 86 q10 8 20 0" stroke="#0f3557" strokeWidth="3" fill="none" strokeLinecap="round" />
      ) : (
        <path d="M68 90 h16" stroke="#0f3557" strokeWidth="3" fill="none" strokeLinecap="round" />
      )}
      <path d="M96 96 q14 10 24 -2" stroke="#2f93dc" strokeWidth="4" fill="none" strokeLinecap="round" />
    </svg>
  );
}

/** 生成中：一条小鱼游来游去 */
export function SwimmingFish({ className }: ArtProps) {
  return (
    <svg className={className} viewBox="0 0 64 32" aria-hidden="true">
      <g className="sf-fish">
        <path d="M44 16 L58 6 L56 16 L58 26 Z" fill="#2bb3a8" />
        <ellipse cx="28" cy="16" rx="20" ry="11" fill="#5fb1ea" />
        <path d="M24 6 q6 -6 14 2" fill="#2f93dc" />
        <circle cx="16" cy="14" r="2.6" fill="#0f3557" />
      </g>
      <g className="sf-bubbles" fill="none" stroke="#95cdf3" strokeWidth="1.6">
        <circle cx="5" cy="9" r="2.4" />
        <circle cx="2" cy="3" r="1.6" />
      </g>
    </svg>
  );
}

/** 灯塔：评语库入口 */
export function Lighthouse({ className }: ArtProps) {
  return (
    <svg className={className} viewBox="0 0 48 48" aria-hidden="true">
      <path d="M24 6 l-14 -4 v10 z M24 6 l14 -4 v10 z" fill="#ffe7a3" opacity="0.8" />
      <rect x="18" y="4" width="12" height="8" rx="2" fill="#ffd36b" />
      <path d="M16 12 h16 l-2 4 h-12 z" fill="#1f77c0" />
      <path d="M18 16 h12 l3 24 h-18 z" fill="#ffffff" stroke="#1f77c0" strokeWidth="2" />
      <path d="M17.2 24 h13.6 M16.4 32 h15.2" stroke="#ff8a7a" strokeWidth="4" />
      <path d="M4 44 q10 -6 20 0 t20 0" stroke="#5fb1ea" strokeWidth="3" fill="none" strokeLinecap="round" />
    </svg>
  );
}

/** 页面底部的波浪装饰 */
export function WaveFooter({ className }: ArtProps) {
  return (
    <svg className={className} viewBox="0 0 1440 120" preserveAspectRatio="none" aria-hidden="true">
      <path d="M0 64 C180 30 360 98 540 66 S900 22 1080 60 S1320 96 1440 58 V120 H0 Z" fill="#c4e4fa" opacity="0.6" />
      <path d="M0 86 C220 56 380 116 600 88 S960 52 1160 84 S1360 108 1440 82 V120 H0 Z" fill="#95cdf3" opacity="0.55" />
    </svg>
  );
}

/** 情况分组用的小贝壳 / 海星 / 珊瑚图标，按表现区分 */
export function SituationIcon({ kind, className }: ArtProps & { kind: "strong" | "steady" | "weak" | "noexit" | "absent" }) {
  switch (kind) {
    case "strong":
      // 海星：表现突出
      return (
        <svg className={className} viewBox="0 0 32 32" aria-hidden="true">
          <path d="M16 3 l3.6 8 8.6 .8 -6.5 5.8 1.9 8.5 -7.6 -4.5 -7.6 4.5 1.9 -8.5 -6.5 -5.8 8.6 -.8z" fill="#ffb84d" stroke="#f29a1f" strokeWidth="1.5" strokeLinejoin="round" />
          <circle cx="13" cy="14" r="1.2" fill="#fff" />
          <circle cx="19" cy="14" r="1.2" fill="#fff" />
        </svg>
      );
    case "steady":
      // 贝壳：平稳
      return (
        <svg className={className} viewBox="0 0 32 32" aria-hidden="true">
          <path d="M16 27 C6 27 3 18 5 12 C8 6 13 5 16 5 C19 5 24 6 27 12 C29 18 26 27 16 27 Z" fill="#95cdf3" stroke="#2f93dc" strokeWidth="1.5" />
          <path d="M16 27 V6 M16 27 L9 9 M16 27 L23 9 M16 27 L5.5 15 M16 27 L26.5 15" stroke="#2f93dc" strokeWidth="1.2" fill="none" />
        </svg>
      );
    case "weak":
      // 救生圈：需要拉一把
      return (
        <svg className={className} viewBox="0 0 32 32" aria-hidden="true">
          <circle cx="16" cy="16" r="11" fill="none" stroke="#ff8a7a" strokeWidth="6" />
          <circle cx="16" cy="16" r="11" fill="none" stroke="#ffffff" strokeWidth="6" strokeDasharray="6 11.3" />
        </svg>
      );
    case "noexit":
      // 漂流瓶：东西还没交
      return (
        <svg className={className} viewBox="0 0 32 32" aria-hidden="true">
          <g transform="rotate(-30 16 16)">
            <rect x="22" y="13" width="5" height="6" rx="1.5" fill="#c98d55" />
            <rect x="5" y="10" width="18" height="12" rx="6" fill="#e3f2fd" stroke="#5fb1ea" strokeWidth="1.6" />
            <rect x="8" y="13.5" width="10" height="5" rx="2.5" fill="#fff4dc" />
          </g>
        </svg>
      );
    default:
      // 锚：基本没看，先停下来
      return (
        <svg className={className} viewBox="0 0 32 32" aria-hidden="true">
          <g fill="none" stroke="#5b7690" strokeWidth="2.4" strokeLinecap="round">
            <circle cx="16" cy="7" r="3" />
            <path d="M16 10 V27 M10 15 H22 M6 20 q2 7 10 7 q8 0 10 -7" />
          </g>
        </svg>
      );
  }
}
