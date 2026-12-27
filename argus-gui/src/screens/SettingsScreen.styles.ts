import { StyleSheet } from "react-native";
import { colors, radii, spacing } from "../theme/tokens";

export const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: colors.background },
  content: { padding: spacing.xl, paddingBottom: 48, gap: spacing.lg, maxWidth: 1080, width: "100%", alignSelf: "center" },
  heading: { gap: 6, marginBottom: spacing.sm },
  eyebrow: { color: colors.primary, fontSize: 10, fontWeight: "700", letterSpacing: 1.5 },
  title: { color: colors.textPrimary, fontSize: 28, fontWeight: "600" },
  subtitle: { color: colors.textSecondary, fontSize: 13, lineHeight: 20 },
  panel: { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, borderRadius: radii.lg, padding: spacing.lg, gap: spacing.md },
  panelTitle: { color: colors.textPrimary, fontSize: 16, fontWeight: "600" },
  infoRow: { minHeight: 42, borderBottomWidth: 1, borderBottomColor: colors.border, flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: spacing.md },
  infoLabel: { color: colors.textSecondary, fontSize: 10, fontWeight: "700", letterSpacing: 0.8 },
  infoValue: { color: colors.textPrimary, fontSize: 13, fontWeight: "500", flexShrink: 1, textAlign: "right" },
  helper: { color: colors.textSecondary, fontSize: 12, lineHeight: 18 },
  field: { gap: 7 },
  label: { color: colors.textSecondary, fontSize: 10, fontWeight: "700", letterSpacing: 0.8 },
  input: { minHeight: 44, borderRadius: radii.md, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.background, color: colors.textPrimary, paddingHorizontal: 13, fontSize: 13 },
  error: { color: colors.error, backgroundColor: colors.errorBg, borderRadius: radii.sm, padding: spacing.md, fontSize: 12 },
  notice: { color: colors.success, backgroundColor: colors.successBg, borderRadius: radii.sm, padding: spacing.md, fontSize: 12 },
  submit: { minHeight: 44, borderRadius: radii.md, backgroundColor: colors.primary, alignItems: "center", justifyContent: "center", paddingHorizontal: spacing.lg, alignSelf: "flex-start", minWidth: 160 },
  submitPressed: { opacity: 0.78 },
  submitText: { color: colors.textOnPrimary, fontSize: 13, fontWeight: "600" },
});
