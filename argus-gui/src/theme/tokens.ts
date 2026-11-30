/**
 * Argus clinical design tokens.
 *
 * Dark clinical interface:
 * - Deep navy/teal application background
 * - Elevated clinical surfaces
 * - High-contrast typography
 * - Teal for system/AI activity
 * - Gold reserved for important attention states
 * - Green reserved for successful/positive states
 */

export const colors = {
  // Restrained, natural clinical palette: ink, slate, and muted teal.
  primary: "#648F92",
  primaryDark: "#18292D",
  accent: "#B89B69",

  // Surfaces
  background: "#10191C",
  surface: "#182326",
  surfaceMuted: "#202D30",

  // Text
  textPrimary: "#E2E9E9",
  textSecondary: "#9AA9AB",
  textOnPrimary: "#FFFFFF",

  // Feedback colors are reserved for actual states, not decoration.
  success: "#719B83",
  successBg: "#202E29",

  error: "#B87878",
  errorBg: "#302324",

  border: "#2C3A3D",
};

export const spacing = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 20,
  xl: 32,
};

export const radii = {
  sm: 8,
  md: 12,
  lg: 16,
  pill: 999,
};

export const typography = {
  title: {
    fontSize: 30,
    fontWeight: "600" as const,
  },

  subtitle: {
    fontSize: 14,
    fontWeight: "400" as const,
  },

  body: {
    fontSize: 15,
    fontWeight: "400" as const,
  },

  label: {
    fontSize: 16,
    fontWeight: "600" as const,
  },
};