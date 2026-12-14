import { useColorScheme } from 'react-native';

// Mesmas cores das variáveis CSS do frontend web (frontend/src/index.css).
const light = {
  bg: '#f5f5f7',
  surface: '#ffffff',
  surfaceMuted: '#f5f5f7',
  surfaceSubtle: '#f5f5f7',
  surfaceControl: '#e6e6e8',
  border: '#e6e6e8',
  borderStrong: '#d6d6d6',
  controlBorder: '#86868b',
  text: '#1d1d1f',
  textSecondary: '#707070',
  primary: '#6366f1',
  primaryStrong: '#4f46e5',
  primarySoft: '#eef0ff',
  link: '#4f46e5',
  onPrimary: '#ffffff',
  danger: '#b42318',
  success: '#047857',
  successBg: '#ecfdf5',
  successText: '#047857',
  warningBg: '#fffbeb',
  warningText: '#92400e',
  dangerBg: '#fef2f2',
  dangerText: '#b42318',
  infoBg: '#ecfeff',
  infoText: '#0e7490',
};

const dark = {
  ...light,
  bg: '#0b1020',
  surface: '#12192a',
  surfaceMuted: '#171f32',
  surfaceSubtle: '#20293d',
  surfaceControl: '#2d374d',
  border: '#2d374d',
  borderStrong: '#46516a',
  controlBorder: '#858fa6',
  text: '#f5f7ff',
  textSecondary: '#b3bdcf',
  primary: '#818cf8',
  primaryStrong: '#6366f1',
  primarySoft: '#24294d',
  link: '#a5b4fc',
  successBg: '#0f2e25',
  successText: '#6ee7b7',
  warningBg: '#33270f',
  warningText: '#fcd34d',
  dangerBg: '#3a1616',
  dangerText: '#fca5a5',
  infoBg: '#0f2a33',
  infoText: '#67e8f9',
};

export const radius = { sm: 10, md: 16, lg: 22, pill: 999 };
export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24 };

export function useTheme() {
  const scheme = useColorScheme();
  return scheme === 'dark' ? dark : light;
}
