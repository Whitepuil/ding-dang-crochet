import { useEffect, useState } from 'react';

type CrochetKind = 'knittingImg' | 'yarnHook' | 'yarnBasket' | 'scarf' | 'bearKeychain';

interface FallingItem {
  id: number;
  kind: CrochetKind;
  left: number;
  size: number;
  duration: number;
  delay: number;
  opacity: number;
  blur: boolean;
}

const KINDS: CrochetKind[] = [
  'knittingImg',
  'yarnHook',
  'yarnBasket',
  'scarf',
  'bearKeychain',
];

const FALLING_ITEMS: FallingItem[] = Array.from({ length: 22 }, (_, i) => {
  const layer = i % 3; // 0: far, 1: mid, 2: near
  return {
    id: i,
    kind: KINDS[i % KINDS.length],
    left: (i * 4.5 + (i % 4) * 1.4) % 94,
    size: layer === 0 ? 36 : layer === 1 ? 52 : 68,
    duration: layer === 0 ? 24 + (i % 5) * 2 : layer === 1 ? 16 + (i % 4) * 2 : 12 + (i % 3) * 2,
    delay: -((i * 1.9) % 20),
    opacity: layer === 0 ? 0.32 : layer === 1 ? 0.52 : 0.7,
    blur: layer === 0,
  };
});

function CrochetIcon({ kind, size }: { kind: CrochetKind; size: number }) {
  switch (kind) {
    /* 1. User's uploaded Flaticon knitting heart yarn icon */
    case 'knittingImg':
      return (
        <img
          src="/icons/knitting.png"
          alt=""
          width={size}
          height={size}
          className="object-contain drop-shadow-sm"
          draggable={false}
        />
      );

    /* 2. Cuộn len tròn + kim móc cong (Filled Outline style matching knitting.png) */
    case 'yarnHook':
      return (
        <svg width={size} height={size} viewBox="0 0 80 80" fill="none">
          <path
            d="M14 66 L61 17 C64 14, 69 16, 67 20 C65.5 23, 62 23, 60.5 21"
            stroke="#2e1502"
            strokeWidth="5.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path
            d="M14 66 L61 17"
            stroke="#c48a54"
            strokeWidth="2.4"
            strokeLinecap="round"
          />
          <circle cx="40" cy="43" r="22" fill="#e98a63" stroke="#2e1502" strokeWidth="3.2" />
          <path d="M21 35 C34 26, 49 28, 60 41" stroke="#2e1502" strokeWidth="2.8" strokeLinecap="round" />
          <path d="M19 46 C33 37, 50 39, 61 52" stroke="#2e1502" strokeWidth="2.8" strokeLinecap="round" />
          <path d="M26 59 C38 52, 49 54, 56 60" stroke="#2e1502" strokeWidth="2.8" strokeLinecap="round" />
          <path d="M33 22 C28 38, 30 53, 39 64" stroke="#2e1502" strokeWidth="2.6" strokeLinecap="round" />
          <path d="M46 22 C41 37, 43 52, 51 62" stroke="#2e1502" strokeWidth="2.6" strokeLinecap="round" />
          <path d="M59 56 C67 61, 63 71, 73 69" stroke="#2e1502" strokeWidth="3" strokeLinecap="round" />
        </svg>
      );

    /* 3. Giỏ mây đựng các cuộn len (Filled Outline style) */
    case 'yarnBasket':
      return (
        <svg width={size} height={size} viewBox="0 0 80 80" fill="none">
          {/* Yarn balls peeking out */}
          <circle cx="29" cy="34" r="13" fill="#f27d72" stroke="#2e1502" strokeWidth="3" />
          <path d="M20 31 Q29 25 38 33" stroke="#2e1502" strokeWidth="2.2" strokeLinecap="round" />
          <circle cx="51" cy="33" r="14" fill="#9fb379" stroke="#2e1502" strokeWidth="3" />
          <path d="M41 30 Q51 24 61 32" stroke="#2e1502" strokeWidth="2.2" strokeLinecap="round" />
          <circle cx="40" cy="28" r="11" fill="#f5c26b" stroke="#2e1502" strokeWidth="3" />
          {/* Basket */}
          <path
            d="M14 40 H66 L60 66 C59 69, 56 71, 52 71 H28 C24 71, 21 69, 20 66 L14 40 Z"
            fill="#d4a373"
            stroke="#2e1502"
            strokeWidth="3.2"
            strokeLinejoin="round"
          />
          <rect x="11" y="36" width="58" height="8" rx="4" fill="#c08a56" stroke="#2e1502" strokeWidth="3" />
          <path d="M25 51 H55 M27 60 H53" stroke="#2e1502" strokeWidth="2.2" strokeLinecap="round" strokeDasharray="5 5" />
        </svg>
      );

    /* 4. Khăn choàng len đan kẻ sọc (Filled Outline style) */
    case 'scarf':
      return (
        <svg width={size} height={size} viewBox="0 0 80 80" fill="none">
          {/* Hanging tail */}
          <rect x="44" y="34" width="18" height="32" rx="4" fill="#e98a63" stroke="#2e1502" strokeWidth="3" />
          <line x1="44" y1="46" x2="62" y2="46" stroke="#fff4ec" strokeWidth="4" />
          <line x1="44" y1="55" x2="62" y2="55" stroke="#9fb379" strokeWidth="4" />
          {/* Fringes */}
          <path d="M47 66 V73 M53 66 V73 M59 66 V73" stroke="#2e1502" strokeWidth="2.8" strokeLinecap="round" />
          {/* Main neck wrap */}
          <rect x="16" y="18" width="48" height="22" rx="10" fill="#f27d72" stroke="#2e1502" strokeWidth="3.2" />
          <path d="M24 29 H56" stroke="#2e1502" strokeWidth="2.4" strokeLinecap="round" strokeDasharray="5 5" />
        </svg>
      );

    /* 5. Móc khóa Gấu bông len (Filled Outline style) */
    case 'bearKeychain':
      return (
        <svg width={size} height={size} viewBox="0 0 80 80" fill="none">
          <circle cx="40" cy="12" r="6" stroke="#2e1502" strokeWidth="3" />
          <line x1="40" y1="18" x2="40" y2="24" stroke="#2e1502" strokeWidth="3" strokeLinecap="round" />
          <circle cx="24" cy="31" r="8.5" fill="#c98d63" stroke="#2e1502" strokeWidth="3" />
          <circle cx="56" cy="31" r="8.5" fill="#c98d63" stroke="#2e1502" strokeWidth="3" />
          <ellipse cx="40" cy="48" rx="21" ry="19" fill="#dfa87e" stroke="#2e1502" strokeWidth="3.2" />
          <ellipse cx="40" cy="53" rx="8.5" ry="6.5" fill="#fff4ec" stroke="#2e1502" strokeWidth="2.2" />
          <circle cx="32" cy="45" r="2.6" fill="#2e1502" />
          <circle cx="48" cy="45" r="2.6" fill="#2e1502" />
          <ellipse cx="40" cy="51" rx="2.8" ry="2" fill="#2e1502" />
          <ellipse cx="26" cy="51" rx="3.5" ry="2.2" fill="#f27d72" opacity="0.75" />
          <ellipse cx="54" cy="51" rx="3.5" ry="2.2" fill="#f27d72" opacity="0.75" />
        </svg>
      );
  }
}

export default function AuthBackground() {
  const [spot, setSpot] = useState({ x: 50, y: 50 });

  useEffect(() => {
    const onMove = (e: MouseEvent) => {
      setSpot({
        x: (e.clientX / window.innerWidth) * 100,
        y: (e.clientY / window.innerHeight) * 100,
      });
    };
    window.addEventListener('mousemove', onMove);
    return () => window.removeEventListener('mousemove', onMove);
  }, []);

  return (
    <div className="pointer-events-none select-none absolute inset-0 overflow-hidden" aria-hidden="true">
      {/* Warm Kraft cursor spotlight */}
      <div
        className="absolute inset-0 transition-opacity duration-300"
        style={{
          background: `radial-gradient(520px circle at ${spot.x}% ${spot.y}%, rgba(255, 245, 228, 0.55), rgba(180, 128, 78, 0.12) 48%, transparent 75%)`,
        }}
      />

      {/* Subtle warm sepia corner vignettes to match Kraft logo */}
      <div className="absolute -top-28 -left-28 w-96 h-96 rounded-full bg-[#c9a679]/35 blur-3xl" />
      <div className="absolute -bottom-28 -right-28 w-96 h-96 rounded-full bg-[#b58d5e]/30 blur-3xl" />

      {/* 3-layer parallax falling knitting & crochet icons */}
      {FALLING_ITEMS.map((item) => (
        <div
          key={item.id}
          className={`absolute -top-24 animate-crochet-fall ${item.blur ? 'blur-[1px]' : ''}`}
          style={{
            left: `${item.left}%`,
            opacity: item.opacity,
            animationDuration: `${item.duration}s`,
            animationDelay: `${item.delay}s`,
          }}
        >
          <CrochetIcon kind={item.kind} size={item.size} />
        </div>
      ))}
    </div>
  );
}
