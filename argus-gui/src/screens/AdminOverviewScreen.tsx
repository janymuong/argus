import React, { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, Text, View } from "react-native";
import { useAuth } from "../context/AuthContext";
import { ClinicianAccount, fetchClinicians, fetchPatientAccounts, PatientAccount } from "../graphql/admin";
import { colors, radii, spacing } from "../theme/tokens";

type Props = { onOpenClinicians: () => void; onOpenPatients: () => void };

export default function AdminOverviewScreen({ onOpenClinicians, onOpenPatients }: Props) {
  const { accessToken } = useAuth();
  const [clinicians, setClinicians] = useState<ClinicianAccount[]>([]);
  const [patients, setPatients] = useState<PatientAccount[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    if (!accessToken) return;
    setLoading(true);
    setError("");
    try {
      const [clinicianRows, patientRows] = await Promise.all([
        fetchClinicians(accessToken),
        fetchPatientAccounts(accessToken),
      ]);
      setClinicians(clinicianRows);
      setPatients(patientRows);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load account overview.");
    } finally {
      setLoading(false);
    }
  }, [accessToken]);

  useEffect(() => { void load(); }, [load]);

  const metric = (label: string, value: number, detail: string) => (
    <View key={label} style={{ flex: 1, minWidth: 170, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, borderRadius: radii.lg, padding: spacing.lg, gap: spacing.xs }}>
      <Text style={{ color: colors.textSecondary, fontSize: 10, fontWeight: "800", letterSpacing: 0.8 }}>{label}</Text>
      <Text style={{ color: colors.textPrimary, fontSize: 29, fontWeight: "700" }}>{loading ? "—" : value}</Text>
      <Text style={{ color: colors.textSecondary, fontSize: 10 }}>{detail}</Text>
    </View>
  );

  const shortcut = (title: string, description: string, action: () => void) => (
    <Pressable key={title} onPress={action} style={({ pressed }) => ({ flex: 1, minWidth: 230, padding: spacing.lg, gap: spacing.sm, borderWidth: 1, borderColor: pressed ? colors.primary : colors.border, borderRadius: radii.lg, backgroundColor: colors.surface, opacity: pressed ? 0.8 : 1 })}>
      <Text style={{ color: colors.textPrimary, fontSize: 14, fontWeight: "700" }}>{title}</Text>
      <Text style={{ color: colors.textSecondary, fontSize: 11, lineHeight: 17 }}>{description}</Text>
      <Text style={{ color: colors.primary, fontSize: 10, fontWeight: "800", marginTop: spacing.xs }}>OPEN DIRECTORY →</Text>
    </Pressable>
  );

  const activeClinicians = clinicians.filter(item => item.isActive).length;
  const activePatients = patients.filter(item => item.isActive).length;

  return (
    <ScrollView style={{ flex: 1, backgroundColor: colors.background }} contentContainerStyle={{ padding: spacing.xl, gap: spacing.lg, maxWidth: 1100, width: "100%", alignSelf: "center" }}>
      <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: spacing.md }}>
        <View style={{ flex: 1 }}>
          <Text style={{ color: colors.primary, fontSize: 9, fontWeight: "800", letterSpacing: 1.4, marginBottom: spacing.xs }}>ARGUS ADMINISTRATION</Text>
          <Text style={{ color: colors.textPrimary, fontSize: 25, fontWeight: "700" }}>Workspace overview</Text>
          <Text style={{ color: colors.textSecondary, fontSize: 12, marginTop: spacing.xs }}>A snapshot of account access across the Argus platform.</Text>
        </View>
        <Pressable onPress={() => void load()} disabled={loading} style={{ minHeight: 36, paddingHorizontal: spacing.md, borderRadius: radii.md, borderWidth: 1, borderColor: colors.border, justifyContent: "center" }}>
          <Text style={{ color: colors.primary, fontSize: 10, fontWeight: "700" }}>Refresh</Text>
        </Pressable>
      </View>

      {error ? <View style={{ padding: spacing.md, borderRadius: radii.md, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.error }}><Text accessibilityRole="alert" style={{ color: colors.error, fontSize: 11 }}>{error}</Text></View> : null}
      {loading ? <View style={{ flexDirection: "row", alignItems: "center", gap: spacing.sm }}><ActivityIndicator color={colors.primary} /><Text style={{ color: colors.textSecondary, fontSize: 11 }}>Loading account overview…</Text></View> : null}

      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: spacing.md }}>
        {metric("CLINICIAN ACCOUNTS", clinicians.length, `${activeClinicians} active · ${clinicians.length - activeClinicians} inactive`)}
        {metric("PATIENT ACCOUNTS", patients.length, `${activePatients} active · ${patients.length - activePatients} inactive`)}
        {metric("ACTIVE ACCOUNTS", activeClinicians + activePatients, "Across loaded clinician and patient accounts")}
      </View>

      <View style={{ gap: spacing.xs }}>
        <Text style={{ color: colors.textPrimary, fontSize: 15, fontWeight: "700" }}>Account management</Text>
        <Text style={{ color: colors.textSecondary, fontSize: 11 }}>Open a directory to manage access, account recovery, and account status.</Text>
      </View>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: spacing.md }}>
        {shortcut("Clinician accounts", "Create clinical staff accounts, reset passwords, and activate or deactivate access.", onOpenClinicians)}
        {shortcut("Patient accounts", "Search patient accounts, review account status, export the loaded directory, and assist with recovery.", onOpenPatients)}
      </View>
      <Text style={{ color: colors.textSecondary, fontSize: 9, lineHeight: 14 }}>Patient totals reflect the first 200 accounts returned by the current directory query. They are not a complete platform-wide total when more than 200 patient accounts exist.</Text>
    </ScrollView>
  );
}
