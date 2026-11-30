import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  Text,
  View,
} from "react-native";
import Svg, { Circle } from "react-native-svg";

import Logo from "../components/Logo";
import { useAuth } from "../context/AuthContext";
import {
  fetchScreeningHistory,
  ScreeningHistoryRecord,
} from "../graphql/history";
import { colors } from "../theme/tokens";
import { overviewStyles as styles } from "./OverviewScreen.styles";

type OverviewScreenProps = {
  onOpenScreening?: () => void;
  onOpenHistory?: () => void;
  onOpenPatients?: () => void;
};

function formatDate(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Date unavailable";
  return date.toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function percentage(value: number) {
  const percent = value <= 1 ? value * 100 : value;
  return `${percent.toFixed(1)}%`;
}

function severityTone(label: string) {
  const value = label.toLowerCase();
  if (value.includes("proliferative") || value.includes("severe")) {
    return { color: colors.error, backgroundColor: colors.errorBg };
  }
  if (value.includes("moderate")) {
    return { color: colors.accent, backgroundColor: colors.surfaceMuted };
  }
  if (value.includes("mild")) {
    return { color: colors.primary, backgroundColor: colors.surfaceMuted };
  }
  return { color: colors.success, backgroundColor: colors.successBg };
}

function ConfidenceRing({ value }: { value: number }) {
  const normalized = Math.max(0, Math.min(value <= 1 ? value : value / 100, 1));
  const radius = 43;
  const circumference = 2 * Math.PI * radius;
  const strokeDashoffset = circumference * (1 - normalized);

  return (
    <View style={styles.confidenceRingWrap}>
      <Svg width={112} height={112} viewBox="0 0 112 112">
        <Circle cx="56" cy="56" r={radius} stroke={colors.surfaceMuted} strokeWidth="9" fill="none" />
        <Circle
          cx="56"
          cy="56"
          r={radius}
          stroke={colors.primary}
          strokeWidth="9"
          strokeLinecap="round"
          fill="none"
          strokeDasharray={`${circumference} ${circumference}`}
          strokeDashoffset={strokeDashoffset}
          rotation="-90"
          origin="56, 56"
        />
      </Svg>
      <View style={styles.confidenceRingCenter}>
        <Text style={styles.confidenceValue}>{percentage(value)}</Text>
        <Text style={styles.confidenceCaption}>confidence</Text>
      </View>
    </View>
  );
}

function PatientPortal() {
  return (
    <ScrollView contentContainerStyle={styles.patientPage} showsVerticalScrollIndicator={false}>
      <View style={styles.patientCard}>
        <Logo width={150} height={48} />
        <Text style={styles.patientEyebrow}>PATIENT PORTAL</Text>
        <Text style={styles.patientTitle}>Your retinal screening starts with your clinician</Text>
        <Text style={styles.patientCopy}>
          Argus supports clinicians during retinal screening by providing AI-assisted analysis of retinal fundus images.
        </Text>
        <View style={styles.patientInfoCard}>
          <Text style={styles.patientInfoTitle}>What happens next?</Text>
          <Text style={styles.patientInfoItem}>Your clinician captures or selects a retinal image.</Text>
          <Text style={styles.patientInfoItem}>Argus analyzes the image for diabetic retinopathy severity.</Text>
          <Text style={styles.patientInfoItem}>Your clinician reviews the output and discusses the result with you.</Text>
        </View>
        <Text style={styles.patientDisclaimer}>
          Argus predictions support clinical decision-making and are not a substitute for professional judgment.
        </Text>
      </View>
    </ScrollView>
  );
}

export default function OverviewScreen({
  onOpenScreening,
  onOpenHistory,
  onOpenPatients,
}: OverviewScreenProps) {
  const { user, accessToken } = useAuth();
  const [records, setRecords] = useState<ScreeningHistoryRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [historyError, setHistoryError] = useState("");

  const loadRecentActivity = useCallback(async () => {
    if (!accessToken || user?.role !== "CLINICIAN") {
      setLoading(false);
      return;
    }
    try {
      setHistoryError("");
      const history = await fetchScreeningHistory(accessToken);
      setRecords(history);
    } catch (error) {
      setHistoryError(error instanceof Error ? error.message : "Unable to load recent activity.");
    } finally {
      setLoading(false);
    }
  }, [accessToken, user?.role]);

  useEffect(() => {
    void loadRecentActivity();
  }, [loadRecentActivity]);

  const recentRecords = useMemo(() => records.slice(0, 4), [records]);
  const pendingReviews = useMemo(() => records.filter((record) => !record.isReviewed).length, [records]);
  const latestRecord = records[0];
  const latestProbabilities = latestRecord?.allProbabilities ?? [];

  if (user?.role !== "CLINICIAN") return <PatientPortal />;

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={styles.page}
      showsVerticalScrollIndicator={false}
    >
      <View style={styles.dashboardGrid}>
        <View style={styles.mainColumn}>
          <View style={styles.welcomeCard}>
            <View style={styles.welcomeCopy}>
              <Text style={styles.eyebrow}>CLINICAL WORKSPACE</Text>
              <Text style={styles.title}>Good day, {user.username}</Text>
              <Text style={styles.subtitle}>AI-assisted retinal screening</Text>
              <Text style={styles.description}>
                Review retinal images, access patient records and follow up on previous screenings from one workspace.
              </Text>
            </View>
            <View style={styles.welcomeBrand}>
              <Logo width={118} height={38} />
            </View>
          </View>

          <View style={styles.uploadCard}>
            <View style={styles.sectionHeadingRow}>
              <View>
                <Text style={styles.sectionTitle}>Start a screening</Text>
                <Text style={styles.sectionSubtitle}>Open the screening workspace to select or capture a fundus image.</Text>
              </View>
              <View style={styles.uploadGlyph}>
                <Text style={styles.uploadGlyphText}>＋</Text>
              </View>
            </View>
            <View style={styles.uploadActionArea}>
              <View style={styles.uploadActionCopy}>
                <Text style={styles.uploadActionTitle}>Retinal image analysis</Text>
                <Text style={styles.uploadActionDescription}>
                  Select an existing patient or start a screening without a patient record.
                </Text>
              </View>
              <Pressable
                onPress={onOpenScreening}
                disabled={!onOpenScreening}
                style={({ pressed }) => [styles.primaryButton, pressed && styles.pressed, !onOpenScreening && styles.disabledButton]}
              >
                <Text style={styles.primaryButtonText}>Open screening  →</Text>
              </Pressable>
            </View>
          </View>

          <View style={styles.probabilityCard}>
            <View style={styles.sectionHeadingRow}>
              <View>
                <Text style={styles.sectionTitle}>Probability breakdown</Text>
                <Text style={styles.sectionSubtitle}>
                  {latestRecord ? `Most recent screening · ${latestRecord.patientUsername}` : "Class probabilities from the most recent screening"}
                </Text>
              </View>
              {latestRecord ? (
                <View style={[styles.resultBadge, severityTone(latestRecord.predictedClass)]}>
                  <Text style={[styles.resultBadgeText, { color: severityTone(latestRecord.predictedClass).color }]}>
                    {latestRecord.predictedClass}
                  </Text>
                </View>
              ) : null}
            </View>
            {latestRecord ? (
              <View style={styles.probabilityContent}>
                <View style={styles.ringColumn}>
                  <ConfidenceRing value={latestRecord.confidence} />
                  <Text style={styles.ringLabel}>Model confidence</Text>
                </View>
                <View style={styles.probabilityList}>
                  {latestProbabilities.map((item) => {
                    const value = item.probability <= 1 ? item.probability * 100 : item.probability;
                    return (
                      <View key={item.label} style={styles.probabilityRow}>
                        <Text style={styles.probabilityLabel} numberOfLines={1}>{item.label}</Text>
                        <View style={styles.probabilityTrack}>
                          <View style={[styles.probabilityFill, { width: `${Math.max(0, Math.min(value, 100))}%` }]} />
                        </View>
                        <Text style={styles.probabilityValue}>{percentage(item.probability)}</Text>
                      </View>
                    );
                  })}
                </View>
              </View>
            ) : (
              <View style={styles.emptyProbability}>
                <Text style={styles.emptyTitle}>No screening probabilities yet</Text>
                <Text style={styles.sectionSubtitle}>After the first screening, its original model probability distribution will appear here.</Text>
              </View>
            )}
          </View>
        </View>

        <View style={styles.sideColumn}>
          <View style={styles.summaryCard}>
            <Text style={styles.sectionTitle}>Screening overview</Text>
            <View style={styles.summaryMetric}>
              <Text style={styles.summaryMetricLabel}>Total screenings</Text>
              <Text style={styles.summaryMetricValue}>{loading ? "—" : records.length}</Text>
            </View>
            <View style={styles.summaryDivider} />
            <View style={styles.summaryMetric}>
              <Text style={styles.summaryMetricLabel}>Awaiting review</Text>
              <Text style={[styles.summaryMetricValue, pendingReviews > 0 && styles.pendingMetric]}>{loading ? "—" : pendingReviews}</Text>
            </View>
            <View style={styles.summaryDivider} />
            <View style={styles.summaryMetric}>
              <Text style={styles.summaryMetricLabel}>Latest activity</Text>
              <Text style={styles.summaryDate}>{latestRecord ? formatDate(latestRecord.createdAt) : "No activity"}</Text>
            </View>
          </View>

          <View style={styles.activityCard}>
            <View style={styles.sectionHeadingRow}>
              <Text style={styles.sectionTitle}>Recent activity</Text>
              <Pressable onPress={onOpenHistory} disabled={!onOpenHistory}>
                <Text style={styles.textLink}>View all</Text>
              </Pressable>
            </View>
            {loading ? (
              <View style={styles.loadingRow}><ActivityIndicator color={colors.primary} /><Text style={styles.sectionSubtitle}>Loading records…</Text></View>
            ) : historyError ? (
              <Text style={styles.mutedMessage}>{historyError}</Text>
            ) : recentRecords.length ? (
              recentRecords.map((record) => {
                const tone = severityTone(record.predictedClass);
                return (
                  <View key={record.id} style={styles.activityRow}>
                    <View style={styles.activityDot} />
                    <View style={styles.activityCopy}>
                      <Text style={styles.activityPatient} numberOfLines={1}>{record.patientUsername}</Text>
                      <Text style={styles.activityDate}>{formatDate(record.createdAt)}</Text>
                    </View>
                    <View style={[styles.resultBadge, tone]}>
                      <Text style={[styles.resultBadgeText, { color: tone.color }]}>{record.predictedClass}</Text>
                    </View>
                  </View>
                );
              })
            ) : (
              <Text style={styles.mutedMessage}>Screenings you perform will appear here.</Text>
            )}
          </View>

          <View style={styles.quickLinksCard}>
            <Text style={styles.sectionTitle}>Clinical workspace</Text>
            <Pressable onPress={onOpenPatients} disabled={!onOpenPatients} style={styles.quickLinkRow}>
              <Text style={styles.quickLinkTitle}>Patient directory</Text>
              <Text style={styles.quickLinkArrow}>→</Text>
            </Pressable>
            <Pressable onPress={onOpenHistory} disabled={!onOpenHistory} style={styles.quickLinkRow}>
              <Text style={styles.quickLinkTitle}>Screening history</Text>
              <Text style={styles.quickLinkArrow}>→</Text>
            </Pressable>
            <Text style={styles.quickLinksFootnote}>Review all AI-assisted findings before making clinical decisions.</Text>
          </View>
        </View>
      </View>
    </ScrollView>
  );
}
