import { createContext, useContext } from 'react'

export type Theme = 'light' | 'dark'

/** Chart colours per theme (SVG presentation attributes cannot read CSS variables reliably). */
export interface ChartPalette {
  grid: string
  axis: string
  text: string
  tooltipBg: string
  tooltipBorder: string
  cooling: string
  carbon: string
  canopy: string
  good: string
  bad: string
  neutral: string
}

export const PALETTES: Record<Theme, ChartPalette> = {
  light: {
    grid: '#e7eae4',
    axis: '#87938d',
    text: '#15201b',
    tooltipBg: '#ffffff',
    tooltipBorder: '#cdd3cb',
    cooling: '#2563eb',
    carbon: '#1d7a50',
    canopy: '#65a30d',
    good: '#1d7a50',
    bad: '#c2410c',
    neutral: '#a1a9a4',
  },
  dark: {
    grid: '#202a26',
    axis: '#6a7872',
    text: '#e7ece9',
    tooltipBg: '#131a18',
    tooltipBorder: '#314039',
    cooling: '#60a5fa',
    carbon: '#4cb782',
    canopy: '#a3e635',
    good: '#4cb782',
    bad: '#fb923c',
    neutral: '#55625c',
  },
}

export const ThemeContext = createContext<{ theme: Theme; palette: ChartPalette }>({
  theme: 'light',
  palette: PALETTES.light,
})
export const useTheme = () => useContext(ThemeContext)
