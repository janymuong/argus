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
  // Brand / clinical primary
  primary: "#438B8D",
  primaryDark: "#183036",
  accent: "#B28A50",

  // Surfaces
  background: "#10191C",
  surface: "#172327",
  surfaceMuted: "#1D2B2F",

  // Text
  textPrimary: "#E2E9E9",
  textSecondary: "#9AA9AB",
  textOnPrimary: "#FFFFFF",

  // Feedback
  success: "#63947E",
  successBg: "#20352D",

  error: "#B96D70",
  errorBg: "#382527",

  border: "#2A3A3D",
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