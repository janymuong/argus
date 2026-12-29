import { StyleSheet } from "react-native";
import { colors, radii, spacing } from "../theme/tokens";

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: colors.background },
  content: { width: "100%", maxWidth: 1040, alignSelf: "center", padding: spacing.xl, paddingBottom: 48, gap: spacing.lg },
  heading: { gap: 6, marginBottom: spacing.xs },
  eyebrow: { color: colors.primary, fontSize: 10, fontWeight: "700", letterSpacing: 1.5 },
  title: { color: colors.textPrimary, fontSize: 28, fontWeight: "600" },
  subtitle: { color: colors.textSecondary, fontSize: 13, lineHeight: 20, maxWidth: 660 },
  introCard: { flexDirection: "row", alignItems: "center", gap: spacing.lg, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, borderRadius: radii.lg, padding: spacing.xl },
  introMark: { width: 54, height: 54, borderRadius: 16, alignItems: "center", justifyContent: "center", backgroundColor: colors.surfaceMuted, borderWidth: 1, borderColor: colors.border },
  introMarkText: { color: colors.primary, fontSize: 27, fontWeight: "700" },
  introCopy: { flex: 1, gap: 6 },
  introTitle: { color: colors.textPrimary, fontSize: 17, fontWeight: "600" },
  introBody: { color: colors.textSecondary, fontSize: 13, lineHeight: 20 },
  cardGrid: { gap: spacing.md },
  card: { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, borderRadius: radii.lg, padding: spacing.lg, gap: spacing.md },
  cardTitle: { color: colors.textPrimary, fontSize: 15, fontWeight: "600" },
  body: { color: colors.textSecondary, fontSize: 12, lineHeight: 19, flex: 1 },
  bulletRow: { flexDirection: "row", alignItems: "flex-start", gap: spacing.sm },
  bullet: { width: 6, height: 6, borderRadius: 3, backgroundColor: colors.primary, marginTop: 7 },
  notice: { padding: spacing.lg, borderRadius: radii.lg, backgroundColor: colors.surfaceMuted, borderWidth: 1, borderColor: colors.border, gap: 6 },
  noticeTitle: { color: colors.textPrimary, fontSize: 13, fontWeight: "700" },
  noticeBody: { color: colors.textSecondary, fontSize: 12, lineHeight: 19 },
  steps: { gap: spacing.lg },
  step: { flexDirection: "row", alignItems: "flex-start", gap: spacing.md },
  stepNumber: { color: colors.primary, fontSize: 12, fontWeight: "800", letterSpacing: 0.5, width: 30, paddingTop: 1 },
  stepCopy: { flex: 1, gap: 4 },
  stepTitle: { color: colors.textPrimary, fontSize: 13, fontWeight: "600" },
  question: { gap: 5, paddingBottom: spacing.md, borderBottomWidth: 1, borderBottomColor: colors.border },
  questionTitle: { color: colors.textPrimary, fontSize: 12, fontWeight: "700" },
  footer: { color: colors.textSecondary, fontSize: 8, fontWeight: "700", letterSpacing: 1.3, textAlign: "center", opacity: 0.7, marginTop: spacing.xs },
});

export default styles;
