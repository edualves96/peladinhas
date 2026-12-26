/** A pitch from above. Decoration only: the real place is one tap away, in "Abrir no mapa". */
export function PitchBanner() {
  return (
    <div className="-mx-4 h-[104px] overflow-hidden bg-[#11210f] lg:mx-0 lg:rounded-[14px]" aria-hidden="true">
      <svg width="100%" height="104" viewBox="0 0 390 104" preserveAspectRatio="xMidYMid slice" fill="none">
        {[0, 2, 4, 6].map((i) => (
          <rect key={i} x={i * 56} width="56" height="104" fill="#152a14" />
        ))}
        <g stroke="#3c6b34" strokeWidth="2">
          <rect x="26" y="10" width="338" height="84" rx="2" />
          <path d="M195 10v84" />
          <circle cx="195" cy="52" r="20" />
          <path d="M26 28a24 24 0 0 1 0 48M364 28a24 24 0 0 0 0 48" />
        </g>
        <circle cx="195" cy="52" r="3" fill="#C8F03C" />
      </svg>
    </div>
  )
}
