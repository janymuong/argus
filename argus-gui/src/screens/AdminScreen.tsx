import React, { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, Text, TextInput, View } from "react-native";
import { useAuth } from "../context/AuthContext";
import { ClinicianAccount, createClinician, fetchClinicians, setClinicianActive } from "../graphql/admin";
import { colors } from "../theme/tokens";
import { styles } from "./AdminScreen.styles";

export default function AdminScreen() {
  const { accessToken } = useAuth();
  const [clinicians, setClinicians] = useState<ClinicianAccount[]>([]);
  const [username, setUsername] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [updatingClinicianId, setUpdatingClinicianId] = useState<string | null>(null);

  const loadClinicians = useCallback(async () => {
    if (!accessToken) return;
    setLoading(true);
    try { setClinicians(await fetchClinicians(accessToken)); setError(""); }
    catch (e) { setError(e instanceof Error ? e.message : "Could not load clinician accounts."); }
    finally { setLoading(false); }
  }, [accessToken]);

  useEffect(() => { void loadClinicians(); }, [loadClinicians]);

  const toggleClinician = async (clinician: ClinicianAccount) => {
    if (!accessToken || updatingClinicianId) return;
    setError("");
    setNotice("");
    setUpdatingClinicianId(clinician.id);
    try {
      const result = await setClinicianActive(accessToken, clinician.id, !clinician.isActive);
      if (!result.success) {
        setError(result.message);
        return;
      }
      setNotice(result.message);
      await loadClinicians();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not update clinician access.");
    } finally {
      setUpdatingClinicianId(null);
    }
  };

  const submit = async () => {
    if (!accessToken || saving) return;
    setError(""); setNotice("");
    if (!username.trim() || !password) { setError("Enter a username and temporary password."); return; }
    setSaving(true);
    try {
      const result = await createClinician(accessToken, username.trim(), password, email.trim());
      if (!result.success) { setError(result.message); return; }
      setNotice(result.message); setUsername(""); setEmail(""); setPassword("");
      await loadClinicians();
    } catch (e) { setError(e instanceof Error ? e.message : "Could not create the clinician account."); }
    finally { setSaving(false); }
  };

  return (
    <ScrollView style={styles.page} contentContainerStyle={styles.content}>
      <View style={styles.heading}>
        <View><Text style={styles.eyebrow}>ARGUS ADMINISTRATION</Text><Text style={styles.title}>Clinician accounts</Text><Text style={styles.subtitle}>Provision and review access for clinical staff.</Text></View>
        <View style={styles.count}><Text style={styles.countValue}>{clinicians.filter(item => item.isActive).length}</Text><Text style={styles.countLabel}>ACTIVE CLINICIANS</Text></View>
      </View>

      <View style={styles.panel}>
        <Text style={styles.panelTitle}>Create clinician account</Text>
        <Text style={styles.panelHint}>New accounts receive clinician access. Public registration remains patient-only.</Text>
        <View style={styles.fields}>
          <View style={styles.field}><Text style={styles.label}>USERNAME</Text><TextInput value={username} onChangeText={setUsername} autoCapitalize="none" autoCorrect={false} placeholder="e.g. dr.mwangi" placeholderTextColor={colors.textSecondary} style={styles.input} /></View>
          <View style={styles.field}><Text style={styles.label}>EMAIL (OPTIONAL)</Text><TextInput value={email} onChangeText={setEmail} autoCapitalize="none" keyboardType="email-address" placeholder="clinician@example.org" placeholderTextColor={colors.textSecondary} style={styles.input} /></View>
          <View style={styles.field}><Text style={styles.label}>TEMPORARY PASSWORD</Text><TextInput value={password} onChangeText={setPassword} secureTextEntry placeholder="Enter a strong password" placeholderTextColor={colors.textSecondary} style={styles.input} /></View>
        </View>
        {error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}
        {notice ? <Text accessibilityRole="alert" style={styles.notice}>{notice}</Text> : null}
        <Pressable onPress={() => void submit()} disabled={saving} style={({ pressed }) => [styles.submit, (pressed || saving) && styles.submitPressed]}>
          {saving ? <ActivityIndicator color={colors.textOnPrimary} /> : <Text style={styles.submitText}>Create clinician account</Text>}
        </Pressable>
      </View>

      <View style={styles.listPanel}>
        <View style={styles.listHeading}><View><Text style={styles.panelTitle}>Registered clinicians</Text><Text style={styles.panelHint}>Manage access for active and deactivated clinician accounts.</Text></View><Pressable onPress={() => void loadClinicians()}><Text style={styles.refresh}>Refresh</Text></Pressable></View>
        {loading ? <View style={styles.loading}><ActivityIndicator color={colors.primary} /><Text style={styles.panelHint}>Loading accounts…</Text></View> : clinicians.length === 0 ? <Text style={styles.empty}>No clinician accounts found.</Text> : clinicians.map(item => (
          <View key={item.id} style={styles.clinicianRow}>
            <View style={styles.avatar}><Text style={styles.avatarText}>{item.username.slice(0, 1).toUpperCase()}</Text></View>
            <View style={styles.clinicianInfo}><Text style={styles.clinicianName}>{item.username}</Text><Text style={styles.clinicianEmail}>{item.email || "No email listed"}</Text></View>
            <View style={[styles.statusTag, item.isActive ? styles.activeTag : styles.inactiveTag]}><Text style={[styles.statusText, item.isActive ? styles.activeText : styles.inactiveText]}>{item.isActive ? "ACTIVE" : "INACTIVE"}</Text></View>
            <Pressable
              onPress={() => void toggleClinician(item)}
              disabled={updatingClinicianId !== null}
              style={[styles.accessButton, item.isActive ? styles.deactivateButton : styles.activateButton, updatingClinicianId !== null && styles.accessButtonDisabled]}
            >
              {updatingClinicianId === item.id ? <ActivityIndicator color={colors.textPrimary} size="small" /> : <Text style={styles.accessButtonText}>{item.isActive ? "Deactivate" : "Reactivate"}</Text>}
            </Pressable>
          </View>
        ))}
      </View>
    </ScrollView>
  );
}
