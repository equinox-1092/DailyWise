import { dark, light } from '@/app/shared/presentation/theme/palette';

/** El mapa con los colores de la app: agua y parques en el verde de la marca, y las vías rápidas en el ámbar de la llama. */
export const mapColors = {
  light: { land: light.bg, park: '#D0E8DA', water: '#AEDCD6', waterText: '#1F625C', building: '#E1E9E6', minor: '#FFFFFF', major: '#FFFFFF', fast: '#FFE0AE', roadEdge: '#CDD8D4', text: light.text, muted: light.textMuted, primary: light.primary, onPrimary: light.onPrimary, ring: '#FFFFFF', surface: light.surface },
  dark: { land: '#161D1C', park: '#15352C', water: '#07433D', waterText: '#A9CFC8', building: '#1F2827', minor: '#2E3B39', major: '#41504D', fast: '#6B5024', roadEdge: '#0F1413', text: dark.text, muted: dark.textMuted, primary: dark.primary, onPrimary: dark.onPrimary, ring: '#ECF2F0', surface: dark.surface },
} as const;
