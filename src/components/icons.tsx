import type { ReactNode, SVGProps } from 'react'

type IconProps = SVGProps<SVGSVGElement> & { size?: number }

function Icon({ size = 22, children, ...props }: IconProps & { children: ReactNode }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.9}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      {...props}
    >
      {children}
    </svg>
  )
}

/** A referee's whistle. */
export const IconWhistle = (p: IconProps) => (
  <Icon {...p}>
    <circle cx="8.5" cy="15" r="5.5" />
    <circle cx="8.5" cy="15" r="1.5" />
    <path d="M8.5 9.5H20a1 1 0 0 1 1 1V13h-7.4M12 6V3.5M8 6 7 4M16 6l1-2" />
  </Icon>
)
export const IconSend = (p: IconProps) => (
  <Icon {...p}>
    <path d="M12 19V5M6 11l6-6 6 6" />
  </Icon>
)
export const IconClose = (p: IconProps) => (
  <Icon {...p}>
    <path d="M6 6l12 12M18 6 6 18" />
  </Icon>
)
export const IconHome = (p: IconProps) => (
  <Icon {...p}>
    <path d="M4 10.5 12 4l8 6.5V20a1 1 0 0 1-1 1h-4.5v-6h-5v6H5a1 1 0 0 1-1-1z" />
  </Icon>
)
export const IconTeam = (p: IconProps) => (
  <Icon {...p}>
    <circle cx="9" cy="8" r="3.2" />
    <path d="M3 20c0-3.3 2.7-5.5 6-5.5s6 2.2 6 5.5" />
    <circle cx="17" cy="9" r="2.6" />
    <path d="M16.5 14.6c2.6.2 4.5 2.1 4.5 4.9" />
  </Icon>
)
export const IconCup = (p: IconProps) => (
  <Icon {...p}>
    <path d="M7 4h10v5.5a5 5 0 0 1-10 0z" />
    <path d="M7 6H4v1.5A3.5 3.5 0 0 0 7.5 11M17 6h3v1.5a3.5 3.5 0 0 1-3.5 3.5" />
    <path d="M12 14.5V20M8.5 20h7" />
  </Icon>
)
export const IconWallet = (p: IconProps) => (
  <Icon {...p}>
    <rect x="3" y="6" width="18" height="13" rx="2.5" />
    <path d="M16 12.5h2M3 9.5h18" />
  </Icon>
)
export const IconUser = (p: IconProps) => (
  <Icon {...p}>
    <circle cx="12" cy="8" r="3.6" />
    <path d="M4.5 20c0-3.9 3.4-6.3 7.5-6.3s7.5 2.4 7.5 6.3" />
  </Icon>
)
export const IconBack = (p: IconProps) => (
  <Icon {...p}>
    <path d="M15 5l-7 7 7 7" />
  </Icon>
)
export const IconChevron = (p: IconProps) => (
  <Icon size={18} {...p}>
    <path d="M9 5l7 7-7 7" />
  </Icon>
)
export const IconShare = (p: IconProps) => (
  <Icon {...p}>
    <path d="M12 3v12M7.5 7.5 12 3l4.5 4.5" />
    <path d="M5 12v7a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-7" />
  </Icon>
)
export const IconPin = (p: IconProps) => (
  <Icon size={17} {...p}>
    <path d="M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 0 1 13 0c0 5.4-6.5 11-6.5 11z" />
    <circle cx="12" cy="10" r="2.3" />
  </Icon>
)
export const IconClock = (p: IconProps) => (
  <Icon size={17} {...p}>
    <circle cx="12" cy="12" r="8.5" />
    <path d="M12 7.5V12l3 2" />
  </Icon>
)
export const IconEuro = (p: IconProps) => (
  <Icon size={17} {...p}>
    <path d="M17 7.2A6.5 6.5 0 1 0 17 16.8" />
    <path d="M4.5 10.5h8M4.5 13.5h8" />
  </Icon>
)
export const IconSearch = (p: IconProps) => (
  <Icon size={19} {...p}>
    <circle cx="11" cy="11" r="6.5" />
    <path d="m20 20-4.2-4.2" />
  </Icon>
)
export const IconScale = (p: IconProps) => (
  <Icon size={20} {...p}>
    <path d="M12 4v16M5 20h14M6 7h12" />
    <path d="M6 7l-3 6a3 3 0 0 0 6 0zM18 7l-3 6a3 3 0 0 0 6 0z" />
  </Icon>
)
export const IconShuffle = (p: IconProps) => (
  <Icon size={19} {...p}>
    <path d="M4 7h3.5c4 0 5 10 9 10H20M4 17h3.5c1.5 0 2.5-1.3 3.4-3M16.5 7H20M17.5 4.5 20 7l-2.5 2.5M17.5 14.5 20 17l-2.5 2.5" />
  </Icon>
)
export const IconCheck = (p: IconProps) => (
  <Icon size={14} strokeWidth={2.6} {...p}>
    <path d="M5 12.5l4.5 4.5L19 7.5" />
  </Icon>
)
export const IconPlus = (p: IconProps) => (
  <Icon size={19} {...p}>
    <path d="M12 5v14M5 12h14" />
  </Icon>
)
export const IconMinus = (p: IconProps) => (
  <Icon size={19} {...p}>
    <path d="M5 12h14" />
  </Icon>
)
export const IconMore = (p: IconProps) => (
  <Icon size={20} {...p}>
    <circle cx="12" cy="5.5" r="1.2" fill="currentColor" />
    <circle cx="12" cy="12" r="1.2" fill="currentColor" />
    <circle cx="12" cy="18.5" r="1.2" fill="currentColor" />
  </Icon>
)
export const IconLink = (p: IconProps) => (
  <Icon size={19} {...p}>
    <path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1" />
    <path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1" />
  </Icon>
)
export const IconChart = (p: IconProps) => (
  <Icon size={22} {...p}>
    <path d="M4 20h16M7 20v-7M12 20V5M17 20v-10" />
  </Icon>
)

export const IconBell = (p: IconProps) => (
  <Icon size={20} {...p}>
    <path d="M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15z" />
    <path d="M10 20a2 2 0 0 0 4 0" />
  </Icon>
)
