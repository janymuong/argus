import React, { useCallback, useEffect, useMemo, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, Text, TextInput, View } from "react-native";
import { useAuth } from "../context/AuthContext";
import { AdminAuditEvent, fetchAdminAuditLog } from "../graphql/adminAudit";
import { colors, radii, spacing } from "../theme/tokens";

const actionLabels: Record<string, string> = {
  CLINICIAN_CREATED: "Clinician account created", CLINICIAN_ACTIVATED: "Clinician account activated",
  CLINICIAN_DEACTIVATED: "Clinician account deactivated", CLINICIAN_PASSWORD_RESET: "Clinician password reset",
  PATIENT_ACTIVATED: "Patient account activated", PATIENT_DEACTIVATED: "Patient account deactivated",
  PATIENT_PASSWORD_RESET: "Patient password reset",
};

export default function AdminAuditLogScreen() {
  const { accessToken } = useAuth();
  const [events, setEvents] = useState<AdminAuditEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState("ALL");
  const load = useCallback(async () => {
    if (!accessToken) return; setLoading(true); setError("");
    try { setEvents(await fetchAdminAuditLog(accessToken)); }
    catch (e) { setError(e instanceof Error ? e.message : "Could not load administrator activity."); }
    finally { setLoading(false); }
  }, [accessToken]);
  useEffect(() => { void load(); }, [load]);
  const filtered = useMemo(() => events.filter(event => {
    const matchesFilter = filter === "ALL" || event.targetRole.toUpperCase() === filter;
    const haystack = `${event.action} ${event.actorUsername ?? ""} ${event.targetUsername} ${event.targetRole}`.toLowerCase();
    return matchesFilter && haystack.includes(search.trim().toLowerCase());
  }), [events, filter, search]);
  return (
    <ScrollView style={{ flex: 1, backgroundColor: colors.background }} contentContainerStyle={{ padding: spacing.xl, gap: spacing.lg, maxWidth: 1100, width: "100%", alignSelf: "center" }}>
      <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: spacing.md }}>
        <View style={{ flex: 1 }}><Text style={{ color: colors.primary, fontSize: 9, fontWeight: "800", letterSpacing: 1.4 }}>ARGUS ADMINISTRATION</Text><Text style={{ color: colors.textPrimary, fontSize: 25, fontWeight: "700", marginTop: spacing.xs }}>Account activity</Text><Text style={{ color: colors.textSecondary, fontSize: 12, marginTop: spacing.xs }}>A record of administrator actions affecting patient and clinician access.</Text></View>
        <Pressable onPress={() => void load()} disabled={loading} style={{ padding: spacing.md, borderWidth: 1, borderColor: colors.border, borderRadius: radii.md }}><Text style={{ color: colors.primary, fontSize: 11, fontWeight: "700" }}>Refresh</Text></Pressable>
      </View>
      <TextInput value={search} onChangeText={setSearch} placeholder="Search actor, account, or action" placeholderTextColor={colors.textSecondary} style={{ minHeight: 42, borderWidth: 1, borderColor: colors.border, borderRadius: radii.md, paddingHorizontal: spacing.md, color: colors.textPrimary, backgroundColor: colors.surface }} />
      <View style={{ flexDirection: "row", gap: spacing.sm, flexWrap: "wrap" }}>
        {[{ label: "All accounts", value: "ALL" }, { label: "Patients", value: "PATIENT" }, { label: "Clinicians", value: "CLINICIAN" }].map(item => <Pressable key={item.value} onPress={() => setFilter(item.value)} style={{ paddingHorizontal: spacing.md, paddingVertical: spacing.sm, borderRadius: radii.md, borderWidth: 1, borderColor: filter === item.value ? colors.primary : colors.border, backgroundColor: filter === item.value ? colors.surface : "transparent" }}><Text style={{ color: filter === item.value ? colors.primary : colors.textSecondary, fontSize: 10, fontWeight: "700" }}>{item.label}</Text></Pressable>)}
      </View>
      {error ? <Text accessibilityRole="alert" style={{ color: colors.error, fontSize: 12 }}>{error}</Text> : null}
      {loading ? <View style={{ padding: spacing.xl, alignItems: "center", gap: spacing.sm }}><ActivityIndicator color={colors.primary} /><Text style={{ color: colors.textSecondary, fontSize: 11 }}>Loading account activity…</Text></View> : filtered.length === 0 ? <Text style={{ color: colors.textSecondary, fontSize: 12, padding: spacing.lg }}>No matching administrator actions found.</Text> : filtered.map(event => <View key={event.id} style={{ backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, borderRadius: radii.lg, padding: spacing.lg, gap: spacing.xs }}><Text style={{ color: colors.textPrimary, fontSize: 13, fontWeight: "700" }}>{actionLabels[event.action] ?? event.action}</Text><Text style={{ color: colors.textSecondary, fontSize: 11 }}>Target: {event.targetUsername} · {event.targetRole.toLowerCase()}</Text><Text style={{ color: colors.textSecondary, fontSize: 11 }}>Performed by: {event.actorUsername ?? "Unavailable"}</Text><Text style={{ color: colors.textSecondary, fontSize: 10 }}>{new Date(event.createdAt).toLocaleString()}</Text></View>)}
      <Text style={{ color: colors.textSecondary, fontSize: 9 }}>Showing {filtered.length} of {events.length} loaded events. The server returns at most 200 recent events.</Text>
    </ScrollView>
  );
}
