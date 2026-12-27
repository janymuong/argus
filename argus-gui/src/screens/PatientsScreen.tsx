import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  View,
} from "react-native";
import { useAuth } from "../context/AuthContext";
import { fetchPatients, PatientOption } from "../graphql/predict";
import { fetchPatientProfile, PatientProfile } from "../graphql/patients";
import { fetchScreeningHistory, ScreeningHistoryRecord } from "../graphql/history";
import { colors, radii, spacing } from "../theme/tokens";
import { styles } from "./PatientsScreen.styles";

type StatusFilter = "all" | "pending" | "reviewed";
type SeverityFilter = "all" | "no-dr" | "mild" | "moderate" | "severe";
type DateFilter = "all" | "7-days" | "30-days";
type PatientRow = {
  patient: PatientOption;
  latest: ScreeningHistoryRecord | null;
};

function initials(username: string) {
  return username.split(/[._-]/).filter(Boolean).slice(0, 2).map(part => part[0]?.toUpperCase()).join("") || "P";
}
function formatDate(value?: string | null) {
  if (!value) return "—";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "—" : date.toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" });
}
function resultLabel(value: string | null | undefined) {
  return (value || "Awaiting clinical review").replace(/[_-]/g, " ").replace(/\b\w/g, c => c.toUpperCase());
}
function severityOf(value?: string | null): "no-dr" | "mild" | "moderate" | "severe" | "unknown" {
  const label = (value || "").toLowerCase().replace(/[_-]/g, " ");
  if (!label) return "unknown";
  if (label.includes("proliferative") || label.includes("severe")) return "severe";
  if (label.includes("moderate")) return "moderate";
  if (label.includes("mild")) return "mild";
  if (label.includes("no dr") || label.includes("no diabetic") || label === "normal" || label.includes("no retinopathy")) return "no-dr";
  return "unknown";
}
function severityLabel(value?: string | null) {
  const severity = severityOf(value);
  if (severity === "no-dr") return "No DR";
  if (severity === "mild") return "Mild DR";
  if (severity === "moderate") return "Moderate DR";
  if (severity === "severe") return "Severe DR";
  return value ? resultLabel(value) : "Not screened";
}
function isWithinDays(value: string, days: number) {
  const date = new Date(value).getTime();
  return Number.isFinite(date) && date >= Date.now() - days * 24 * 60 * 60 * 1000;
}

function FilterChip({ label, active, onPress }: { label: string; active: boolean; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [styles.filterChip, active && styles.filterChipActive, pressed && styles.pressed]}>
      <Text style={[styles.filterChipText, active && styles.filterChipTextActive]}>{label}</Text>
    </Pressable>
  );
}

function Metric({ label, value, tone = "default" }: { label: string; value: number; tone?: "default" | "teal" | "warning" | "danger" }) {
  return (
    <View style={styles.metricCard}>
      <Text style={styles.metricLabel}>{label}</Text>
      <Text style={[styles.metricValue, tone === "teal" && styles.metricTeal, tone === "warning" && styles.metricWarning, tone === "danger" && styles.metricDanger]}>{value}</Text>
    </View>
  );
}

export default function PatientsScreen({ onStartScreening }: { onStartScreening: (patient: PatientOption) => void }) {
  const { accessToken } = useAuth();
  const [patients, setPatients] = useState<PatientOption[]>([]);
  const [history, setHistory] = useState<ScreeningHistoryRecord[]>([]);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [severityFilter, setSeverityFilter] = useState<SeverityFilter>("all");
  const [dateFilter, setDateFilter] = useState<DateFilter>("all");
  const [selected, setSelected] = useState<PatientOption | null>(null);
  const [profile, setProfile] = useState<PatientProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [profileLoading, setProfileLoading] = useState(false);
  const [error, setError] = useState("");
  const [profileError, setProfileError] = useState("");
  const [tableViewportWidth, setTableViewportWidth] = useState(0);

  const loadDirectory = useCallback(async () => {
    if (!accessToken) {
      setError("Please sign in again to access patients.");
      setLoading(false);
      return;
    }
    try {
      setError("");
      const [patientData, historyData] = await Promise.all([
        fetchPatients(accessToken),
        fetchScreeningHistory(accessToken),
      ]);
      setPatients(patientData);
      setHistory(historyData);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to load the patient directory.");
    } finally {
      setLoading(false);
    }
  }, [accessToken]);

  useEffect(() => {
    setLoading(true);
    void loadDirectory();
  }, [loadDirectory]);

  const latestByPatient = useMemo(() => {
    const latest = new Map<string, ScreeningHistoryRecord>();
    for (const record of history) {
      const key = record.patientUsername.toLowerCase();
      const current = latest.get(key);
      if (!current || new Date(record.createdAt).getTime() > new Date(current.createdAt).getTime()) latest.set(key, record);
    }
    return latest;
  }, [history]);

  const rows = useMemo<PatientRow[]>(() => {
    const needle = search.trim().toLowerCase();
    return patients
      .map(patient => ({ patient, latest: latestByPatient.get(patient.username.toLowerCase()) ?? null }))
      .filter(({ patient, latest }) => {
        if (needle && !`${patient.username} ${patient.email} ${patient.id}`.toLowerCase().includes(needle)) return false;
        if (statusFilter === "pending" && (!latest || latest.isReviewed)) return false;
        if (statusFilter === "reviewed" && (!latest || !latest.isReviewed)) return false;
        if (severityFilter !== "all" && severityOf(latest?.predictedClass) !== severityFilter) return false;
        if (dateFilter === "7-days" && (!latest || !isWithinDays(latest.createdAt, 7))) return false;
        if (dateFilter === "30-days" && (!latest || !isWithinDays(latest.createdAt, 30))) return false;
        return true;
      })
      .sort((a, b) => a.patient.username.localeCompare(b.patient.username));
  }, [patients, latestByPatient, search, statusFilter, severityFilter, dateFilter]);

  const latestRecords = useMemo(() => Array.from(latestByPatient.values()), [latestByPatient]);
  const screenedThisWeek = useMemo(() => latestRecords.filter(record => isWithinDays(record.createdAt, 7)).length, [latestRecords]);
  const pendingReview = useMemo(() => history.filter(record => !record.isReviewed).length, [history]);
  const severeCount = useMemo(() => latestRecords.filter(record => severityOf(record.predictedClass) === "severe").length, [latestRecords]);

  const openPatient = async (patient: PatientOption) => {
    setSelected(patient);
    setProfile(null);
    setProfileError("");
    if (!accessToken) return;
    setProfileLoading(true);
    try {
      const result = await fetchPatientProfile(accessToken, patient.id);
      setProfile(result);
    } catch (err) {
      setProfileError(err instanceof Error ? err.message : "Unable to load patient profile.");
    } finally {
      setProfileLoading(false);
    }
  };

  const cycleStatus = () => setStatusFilter(value => value === "all" ? "pending" : value === "pending" ? "reviewed" : "all");
  const cycleSeverity = () => setSeverityFilter(value => value === "all" ? "no-dr" : value === "no-dr" ? "mild" : value === "mild" ? "moderate" : value === "moderate" ? "severe" : "all");
  const cycleDate = () => setDateFilter(value => value === "all" ? "7-days" : value === "7-days" ? "30-days" : "all");

  const profileRecords = profile?.screeningRecords ?? [];
  const profileSessions = useMemo(() => {
    const grouped = new Map<string, {
      key: string;
      sessionId: string | null;
      sessionStatus: ScreeningHistoryRecord["sessionStatus"];
      records: ScreeningHistoryRecord[];
    }>();

    for (const record of profileRecords) {
      const key = record.sessionId ? `session-${record.sessionId}` : `legacy-${record.id}`;
      const current = grouped.get(key);
      if (current) {
        current.records.push(record);
      } else {
        grouped.set(key, {
          key,
          sessionId: record.sessionId,
          sessionStatus: record.sessionStatus,
          records: [record],
        });
      }
    }

    return Array.from(grouped.values()).map(group => ({
      ...group,
      records: [...group.records].sort((a, b) => {
        const order = { OS: 0, OD: 1, UNSPECIFIED: 2 };
        return order[a.eyeSide] - order[b.eyeSide];
      }),
    }));
  }, [profileRecords]);
  const profileFollowUps = profileRecords.filter(record => record.followUpRequired).length;

  const sessionStatusLabel = (status: ScreeningHistoryRecord["sessionStatus"]) => {
    switch (status) {
      case "IN_PROGRESS": return "In progress";
      case "COMPLETED": return "Capture complete";
      case "CANCELLED": return "Cancelled";
      case "EXPIRED": return "Expired";
      default: return "Legacy record";
    }
  };

  return (
    <ScrollView style={styles.page} contentContainerStyle={styles.pageContent} showsVerticalScrollIndicator={false}>
      <View style={styles.header}>
        <View style={styles.headerCopy}>
          <Text style={styles.eyebrow}>PATIENT MANAGEMENT</Text>
          <Text style={styles.title}>Patient directory</Text>
          <Text style={styles.subtitle}>Search patient accounts and review screening outcomes and follow-up status.</Text>
        </View>
        <Pressable onPress={() => { setLoading(true); void loadDirectory(); }} style={({ pressed }) => [styles.refreshButton, pressed && styles.pressed]}>
          <Text style={styles.refreshLabel}>↻ Refresh</Text>
        </Pressable>
      </View>

      <View style={styles.metricsRow}>
        <Metric label="TOTAL PATIENTS" value={patients.length} />
        <Metric label="SCREENED THIS WEEK" value={screenedThisWeek} tone="teal" />
        <Metric label="PENDING REVIEW" value={pendingReview} tone="warning" />
        <Metric label="SEVERE OR WORSE" value={severeCount} tone="danger" />
      </View>

      <View style={styles.toolbar}>
        <View style={styles.searchBox}>
          <Text style={styles.searchGlyph}>⌕</Text>
          <TextInput value={search} onChangeText={setSearch} placeholder="Search patients by name or ID" placeholderTextColor={colors.textSecondary} style={styles.searchInput} autoCapitalize="none" autoCorrect={false} />
          {search.length > 0 && <Pressable onPress={() => setSearch("")} hitSlop={8}><Text style={styles.clearSearch}>×</Text></Pressable>}
        </View>
        <FilterChip label={`Status: ${statusFilter === "all" ? "All" : statusFilter === "pending" ? "Pending" : "Reviewed"}`} active={statusFilter !== "all"} onPress={cycleStatus} />
        <FilterChip label={`Severity: ${severityFilter === "all" ? "All" : severityFilter === "no-dr" ? "No DR" : severityFilter}`} active={severityFilter !== "all"} onPress={cycleSeverity} />
        <FilterChip label={`Date: ${dateFilter === "all" ? "All time" : dateFilter === "7-days" ? "7 days" : "30 days"}`} active={dateFilter !== "all"} onPress={cycleDate} />
        {(statusFilter !== "all" || severityFilter !== "all" || dateFilter !== "all" || search.length > 0) && (
          <Pressable onPress={() => { setSearch(""); setStatusFilter("all"); setSeverityFilter("all"); setDateFilter("all"); }} style={styles.clearFilters}><Text style={styles.clearFiltersText}>Clear</Text></Pressable>
        )}
      </View>

      <View style={styles.directoryPanel}>
        <View style={styles.directoryHeader}>
          <View><Text style={styles.directoryTitle}>Patients</Text><Text style={styles.directorySubtitle}>{rows.length} of {patients.length} patient accounts</Text></View>
          <Text style={styles.directoryMeta}>LATEST SCREENING STATUS</Text>
        </View>
        {loading ? (
          <View style={styles.state}><ActivityIndicator color={colors.primary} /><Text style={styles.stateText}>Loading patient directory…</Text></View>
        ) : error ? (
          <View style={styles.state}><Text style={styles.errorTitle}>Directory unavailable</Text><Text style={styles.stateText}>{error}</Text><Pressable onPress={() => { setLoading(true); void loadDirectory(); }}><Text style={styles.retryText}>Try again</Text></Pressable></View>
        ) : rows.length === 0 ? (
          <View style={styles.state}><Text style={styles.emptyTitle}>{search || statusFilter !== "all" || severityFilter !== "all" || dateFilter !== "all" ? "No matching patients" : "No patient accounts"}</Text><Text style={styles.stateText}>Try changing your search or clearing the filters.</Text></View>
        ) : (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator
            onLayout={(event) =>
              setTableViewportWidth(event.nativeEvent.layout.width)
            }
          >
            <View
              style={[
                styles.table,
                { width: Math.max(tableViewportWidth, 1035) },
              ]}
            >
              <View style={styles.tableHeader}>
                <Text style={[styles.columnHeading, styles.patientColumn]}>PATIENT</Text>
                <Text style={[styles.columnHeading, styles.emailColumn]}>EMAIL</Text>
                <Text style={[styles.columnHeading, styles.dateColumn]}>LAST SCREENED</Text>
                <Text style={[styles.columnHeading, styles.severityColumn]}>SEVERITY</Text>
                <Text style={[styles.columnHeading, styles.statusColumn]}>REVIEW</Text>
                <Text style={[styles.columnHeading, styles.actionsColumn]}>ACTIONS</Text>
              </View>
              {rows.map(({ patient, latest }) => {
                const selectedRow = selected?.id === patient.id;
                const severity = severityOf(latest?.predictedClass);
                return (
                  <View key={patient.id} style={[styles.tableRow, selectedRow && styles.tableRowSelected]}>
                    <Pressable onPress={() => void openPatient(patient)} style={[styles.patientCell, styles.patientColumn]}>
                      <View style={styles.avatar}><Text style={styles.avatarText}>{initials(patient.username)}</Text></View>
                      <View style={styles.patientIdentity}><Text numberOfLines={1} style={styles.patientName}>{patient.username}</Text><Text numberOfLines={1} style={styles.patientId}>ID · {patient.id.slice(0, 8)}</Text></View>
                    </Pressable>
                    <Text numberOfLines={1} style={[styles.cellText, styles.emailColumn]}>{patient.email || "—"}</Text>
                    <Text style={[styles.cellText, styles.dateColumn]}>{formatDate(latest?.createdAt)}</Text>
                    <View style={[styles.severityColumn, styles.centerCell]}><View style={[styles.severityBadge, severity === "no-dr" ? styles.badgeGood : severity === "mild" ? styles.badgeMild : severity === "moderate" ? styles.badgeModerate : severity === "severe" ? styles.badgeSevere : styles.badgeNeutral]}><Text style={[styles.severityText, severity === "no-dr" ? styles.textGood : severity === "mild" ? styles.textMild : severity === "moderate" ? styles.textModerate : severity === "severe" ? styles.textSevere : styles.textNeutral]}>{severityLabel(latest?.predictedClass)}</Text></View></View>
                    <View style={[styles.statusColumn, styles.centerCell]}><Text style={[styles.reviewStatus, latest ? latest.isReviewed ? styles.reviewed : styles.pending : styles.notScreened]}>{latest ? latest.isReviewed ? "Reviewed" : "Pending" : "—"}</Text></View>
                    <View style={[styles.actionsColumn, styles.actionCell]}>
                      <Pressable onPress={() => void openPatient(patient)} style={({ pressed }) => [styles.actionButton, pressed && styles.pressed]}><Text style={styles.actionText}>View history</Text></Pressable>
                      <Pressable onPress={() => onStartScreening(patient)} style={({ pressed }) => [styles.actionButtonPrimary, pressed && styles.pressed]}><Text style={styles.actionPrimaryText}>New screening</Text></Pressable>
                    </View>
                  </View>
                );
              })}
            </View>
          </ScrollView>
        )}
      </View>

      {selected && (
        <View style={styles.profilePanel}>
          <View style={styles.profileHeading}>
            <View style={styles.profileIdentity}>
              <Text style={styles.profileEyebrow}>PATIENT PROFILE</Text>
              <Text style={styles.profileName}>{selected.username}</Text>
              <Text style={styles.profileEmail}>{selected.email || "No email listed"}</Text>
            </View>
            <Pressable onPress={() => { setSelected(null); setProfile(null); }} hitSlop={10}><Text style={styles.closeProfile}>Close ×</Text></Pressable>
          </View>
          {profileLoading ? <View style={styles.profileState}><ActivityIndicator color={colors.primary} /><Text style={styles.stateText}>Loading screening history…</Text></View> : profileError ? <View style={styles.profileState}><Text style={styles.errorTitle}>Profile unavailable</Text><Text style={styles.stateText}>{profileError}</Text><Pressable onPress={() => void openPatient(selected)}><Text style={styles.retryText}>Retry</Text></Pressable></View> : profile ? (
            <>
              <View style={styles.profileMetrics}>
                <View style={styles.profileMetric}>
                  <Text style={styles.profileMetricValue}>{profileSessions.length}</Text>
                  <Text style={styles.profileMetricLabel}>SCREENING SESSIONS</Text>
                </View>
                <View style={styles.profileMetric}>
                  <Text style={styles.profileMetricValue}>{profileRecords.length}</Text>
                  <Text style={styles.profileMetricLabel}>EYE RECORDS</Text>
                </View>
                <View style={styles.profileMetric}>
                  <Text style={[styles.profileMetricValue, profileFollowUps > 0 && styles.metricWarning]}>{profileFollowUps}</Text>
                  <Text style={styles.profileMetricLabel}>FOLLOW-UP FLAGS</Text>
                </View>
                <Pressable onPress={() => onStartScreening(selected)} style={styles.profileStartButton}>
                  <Text style={styles.profileStartText}>Start screening →</Text>
                </Pressable>
              </View>
              {profileSessions.length === 0 ? (
                <Text style={styles.stateText}>No screening records are available for this patient yet.</Text>
              ) : profileSessions.map(session => (
                <View key={session.key} style={styles.sessionCard}>
                  <View style={styles.sessionHeading}>
                    <View style={styles.sessionHeadingMain}>
                      <Text style={styles.sessionTitle}>Screening · {formatDate(session.records[0]?.createdAt)}</Text>
                      <Text style={styles.sessionMeta}>
                        {session.sessionId ? `Session #${session.sessionId}` : "Older screening record"}
                        {` · ${session.records.length} ${session.records.length === 1 ? "eye" : "eyes"} recorded`}
                      </Text>
                    </View>
                    <Text style={[
                      styles.sessionStatus,
                      session.sessionStatus === "COMPLETED" ? styles.sessionStatusComplete :
                        session.sessionStatus === "IN_PROGRESS" ? styles.sessionStatusProgress :
                          session.sessionStatus === "CANCELLED" || session.sessionStatus === "EXPIRED" ? styles.sessionStatusClosed :
                            styles.sessionStatusLegacy,
                    ]}>{sessionStatusLabel(session.sessionStatus)}</Text>
                  </View>
                  <View style={styles.sessionEyes}>
                    {session.records.map(record => (
                      <View key={record.id} style={styles.sessionEyeCard}>
                        <Text style={styles.sessionEyeLabel}>
                          {record.eyeSide === "OD" ? "RIGHT EYE (OD)" : record.eyeSide === "OS" ? "LEFT EYE (OS)" : "EYE NOT SPECIFIED"}
                        </Text>
                        <Text style={styles.sessionFinding}>{resultLabel(record.predictedClass)}</Text>
                        <Text style={styles.sessionEyeMeta}>
                          {record.confidence == null ? "Confidence unavailable" : `${(record.confidence * 100).toFixed(1)}% model confidence`}
                        </Text>
                        <Text style={[styles.historyReview, record.isReviewed ? styles.reviewed : styles.pending]}>
                          {record.isReviewed ? "Clinically reviewed" : "Awaiting review"}
                        </Text>
                        {record.isReviewed && record.clinicalAssessment ? (
                          <Text style={styles.sessionAssessment}>{record.clinicalAssessment}</Text>
                        ) : null}
                        {record.isReviewed ? (
                          <Text style={styles.sessionFollowUp}>
                            Follow-up: {record.followUpRequired ? "Required" : "Not indicated"}
                          </Text>
                        ) : null}
                      </View>
                    ))}
                  </View>
                </View>
              ))}
            </>
          ) : <Text style={styles.stateText}>This patient profile is not available.</Text>}
        </View>
      )}
      <Text style={styles.scopeNote}>Screening and review indicators reflect records available to your clinician account.</Text>
    </ScrollView>
  );
}
