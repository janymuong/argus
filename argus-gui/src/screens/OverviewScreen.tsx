import React, { useEffect, useState } from "react";
import { Pressable, ScrollView, Text, View } from "react-native";
import Svg, { Circle, Path, Rect } from "react-native-svg";

import AppButton from "../components/AppButton";
import Logo from "../components/Logo";
import { useAuth } from "../context/AuthContext";
import { fetchScreeningHistory, ScreeningHistoryRecord } from "../graphql/history";
import { overviewStyles as styles } from "./OverviewScreen.styles";

type OverviewScreenProps = {
  onOpenScreening?: () => void;
  onOpenHistory?: () => void;
  onOpenPatients?: () => void;
};

function ScreeningIllustration() {
  return (
    <Svg width={64} height={64} viewBox="0 0 64 64">
      <Circle cx="32" cy="32" r="27" fill="#0B252B" stroke="#2A9DA6" strokeWidth="1.5" />
      <Circle cx="32" cy="32" r="17" fill="none" stroke="#2A9DA6" strokeWidth="1.5" opacity="0.8" />
      <Circle cx="32" cy="32" r="8" fill="#2A9DA6" opacity="0.25" />
      <Circle cx="32" cy="32" r="3.5" fill="#E8A23C" />
      <Path d="M32 8 V17 M32 47 V56 M8 32 H17 M47 32 H56" stroke="#8FA7AC" strokeWidth="1.5" strokeLinecap="round" />
    </Svg>
  );
}


function WelcomeArtwork() {
  const particles = Array.from({ length: 150 }, (_, index) => {
    const progress = index / 149;
    const x = 8 + progress * 504;
    const centerWave = Math.sin(progress * Math.PI * 3.1) * 20;
    const spread = 7 + Math.sin(progress * Math.PI) * 25;
    const drift = Math.sin(index * 2.17) * spread + Math.cos(index * 0.73) * 5;
    const y = 85 + centerWave + drift;
    const radius = index % 13 === 0 ? 1.9 : index % 4 === 0 ? 1.2 : 0.65;
    const opacity = 0.14 + 0.62 * (0.5 + 0.5 * Math.sin(index * 0.91));
    return { x, y, radius, opacity };
  });

  const dust = Array.from({ length: 44 }, (_, index) => ({
    x: 12 + ((index * 83) % 496),
    y: 22 + ((index * 47) % 126),
    radius: index % 7 === 0 ? 1.15 : 0.55,
    opacity: 0.12 + (index % 5) * 0.045,
  }));

  return (
    <Svg width="100%" height={170} viewBox="0 0 520 170" preserveAspectRatio="xMidYMid meet">
      <Path
        d="M4 88 C58 18 118 143 178 85 S300 25 354 85 S450 145 516 78"
        fill="none"
        stroke="#2A9DA6"
        strokeWidth="1.1"
        opacity="0.25"
      />
      <Path
        d="M4 94 C65 145 122 32 184 91 S300 145 360 81 S454 28 516 96"
        fill="none"
        stroke="#5BC0C5"
        strokeWidth="0.9"
        opacity="0.18"
      />
      <Path
        d="M18 83 C95 58 122 112 202 84 S326 54 390 88 S468 111 504 82"
        fill="none"
        stroke="#8DDDE0"
        strokeWidth="0.65"
        opacity="0.12"
      />
      {dust.map((particle, index) => (
        <Circle
          key={`dust-${index}`}
          cx={particle.x}
          cy={particle.y}
          r={particle.radius}
          fill="#B9E8E8"
          opacity={particle.opacity}
        />
      ))}
      {particles.map((particle, index) => (
        <Circle
          key={`particle-${index}`}
          cx={particle.x}
          cy={particle.y}
          r={particle.radius}
          fill={index % 11 === 0 ? "#E8A23C" : "#8DDDE0"}
          opacity={particle.opacity}
        />
      ))}
      <Circle cx="260" cy="85" r="48" fill="#0B252B" opacity="0.58" />
      <Circle cx="260" cy="85" r="39" fill="none" stroke="#2A9DA6" strokeWidth="1" opacity="0.34" />
      <Circle cx="260" cy="85" r="27" fill="none" stroke="#5BC0C5" strokeWidth="1.1" opacity="0.55" />
      <Circle cx="260" cy="85" r="15" fill="#2A9DA6" opacity="0.18" />
      <Circle cx="260" cy="85" r="5" fill="#E8A23C" opacity="0.95" />
      <Path d="M260 30 V49 M260 121 V140 M205 85 H224 M296 85 H315" stroke="#8DDDE0" strokeWidth="0.9" opacity="0.3" />
    </Svg>
  );
}

function HistoryIllustration() {
  return (
    <Svg width={58} height={58} viewBox="0 0 58 58">
      <Rect x="10" y="9" width="38" height="42" rx="8" fill="#12272D" stroke="#2A9DA6" strokeWidth="1.4" />
      <Path d="M19 21 H39 M19 29 H39 M19 37 H33" stroke="#8FA7AC" strokeWidth="2" strokeLinecap="round" />
      <Circle cx="42" cy="42" r="9" fill="#0B252B" stroke="#E8A23C" strokeWidth="1.5" />
      <Path d="M42 37 V42 L46 44" stroke="#E8A23C" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
    </Svg>
  );
}

function PatientIllustration() {
  return (
    <Svg width={58} height={58} viewBox="0 0 58 58">
      <Circle cx="29" cy="19" r="9" fill="#12272D" stroke="#8FA7AC" strokeWidth="1.5" />
      <Path d="M12 48 C13 37 19 31 29 31 C39 31 45 37 46 48" fill="#12272D" stroke="#8FA7AC" strokeWidth="1.5" strokeLinecap="round" />
      <Path d="M42 13 V23 M37 18 H47" stroke="#2A9DA6" strokeWidth="2" strokeLinecap="round" />
    </Svg>
  );
}

export default function OverviewScreen({
  onOpenScreening,
  onOpenHistory,
  onOpenPatients,
}: OverviewScreenProps) {
  const { user, accessToken } = useAuth();
  const [latestRecords, setLatestRecords] = useState<ScreeningHistoryRecord[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);

  useEffect(() => {
    let mounted = true;
    if (user?.role !== "CLINICIAN" || !accessToken) return;
    setHistoryLoading(true);
    fetchScreeningHistory(accessToken)
      .then((records) => {
        if (!mounted || records.length === 0) return;
        const latest = records[0];
        const sameSession = records.filter((record) => latest.sessionId
          ? record.sessionId === latest.sessionId
          : record.id === latest.id);
        setLatestRecords(sameSession);
      })
      .catch(() => { if (mounted) setLatestRecords([]); })
      .finally(() => { if (mounted) setHistoryLoading(false); });
    return () => { mounted = false; };
  }, [accessToken, user?.role]);

  if (user?.role !== "CLINICIAN") {
    return (
      <ScrollView contentContainerStyle={styles.page} showsVerticalScrollIndicator={false}>
        <View style={styles.shell}>
          <View style={styles.patientCard}>
            <Logo width={150} height={48} />
            <Text style={styles.patientEyebrow}>ARGUS PATIENT PORTAL</Text>
            <Text style={styles.patientTitle}>Your retinal screening starts with your clinician</Text>
            <Text style={styles.patientCopy}>
              Argus supports clinicians during retinal screening by providing AI-assisted analysis of retinal fundus images.
            </Text>
            <View style={styles.patientInfoCard}>
              <Text style={styles.patientInfoTitle}>What happens next?</Text>
              <Text style={styles.patientInfoItem}>• Your clinician captures or selects a retinal image.</Text>
              <Text style={styles.patientInfoItem}>• Argus analyzes the image for diabetic retinopathy severity.</Text>
              <Text style={styles.patientInfoItem}>• Your clinician reviews the output and discusses the result with you.</Text>
            </View>
            <View style={styles.patientStatus}>
              <View style={styles.patientStatusDot} />
              <Text style={styles.patientStatusText}>Argus is ready when your clinician is ready.</Text>
            </View>
            <View style={styles.disclaimerBox}>
              <Text style={styles.disclaimerText}>
                Argus predictions are decision-support outputs and are not a substitute for professional clinical judgment.
              </Text>
            </View>
          </View>
        </View>
      </ScrollView>
    );
  }

  const displayName = user.username
    .replace(/[._-]+/g, " ")
    .replace(/\b\w/g, (character) => character.toUpperCase());

  return (
    <ScrollView contentContainerStyle={styles.page} showsVerticalScrollIndicator={false}>
      <View style={styles.shell}>
        <View style={styles.welcomeCard}>
          <View style={styles.welcomeCopy}>
            {/* <Text style={styles.eyebrow}>YOUR OVERVIEW</Text> */}
            <Text style={styles.title}>Good to see you, {displayName}</Text>
            <Text style={styles.subtitle}>Your next screening starts here.</Text>
            <Text style={styles.description}>
              Review recent findings, begin a screening, or continue with patient records.
            </Text>
          </View>
          <View style={styles.welcomeArtwork}>
            <WelcomeArtwork />
          </View>
        </View>

        <View style={styles.latestScreeningCard}>
          <View style={styles.latestScreeningHeader}>
            <View>
              <Text style={styles.sectionEyebrow}>MOST RECENT SESSION</Text>
              <Text style={styles.latestScreeningTitle}>Latest screening results</Text>
            </View>
            <Pressable onPress={onOpenHistory}>
              <Text style={styles.cardLink}>View history →</Text>
            </Pressable>
          </View>
          {historyLoading ? (
            <Text style={styles.latestScreeningHint}>Loading latest results…</Text>
          ) : latestRecords.length === 0 ? (
            <Text style={styles.latestScreeningHint}>No screening results have been recorded yet.</Text>
          ) : (
            <View style={styles.latestResultGrid}>
              {latestRecords.map((record) => (
                <View key={record.id} style={styles.latestResultItem}>
                  <Text style={styles.latestResultEye}>{record.eyeSide === "OD" ? "RIGHT EYE · OD" : record.eyeSide === "OS" ? "LEFT EYE · OS" : "EYE NOT SPECIFIED"}</Text>
                  <Text style={styles.latestResultFinding}>{record.predictedClass ?? "Unclassified"}</Text>
                  <Text style={styles.latestResultConfidence}>{record.confidence == null ? "—" : `${(record.confidence * 100).toFixed(1)}%`} confidence</Text>
                  <Text style={styles.latestResultProbabilities}>
                    Model probabilities: {(record.allProbabilities ?? []).map((item) => `${item.label} ${(item.probability * 100).toFixed(1)}%`).join(" · ")}
                  </Text>
                </View>
              ))}
            </View>
          )}
        </View>

        <View style={styles.sectionHeader}>
          <View>
            <Text style={styles.sectionEyebrow}>TOOLS</Text>
            <Text style={styles.sectionTitle}>Clinical tools</Text>
          </View>
          <Text style={styles.sectionHint}>Choose a workflow to continue</Text>
        </View>

        <View style={styles.toolGrid}>
          <Pressable
            onPress={onOpenScreening}
            style={({ pressed }) => [styles.primaryToolCard, pressed && styles.cardPressed]}
          >
            <View style={styles.cardTopRow}>
              <ScreeningIllustration />
            </View>
            <Text style={styles.toolEyebrow}>AI-ASSISTED SCREENING</Text>
            <Text style={styles.toolTitle}>Retinal screening</Text>
            <Text style={styles.toolDescription}>
              Upload or capture a retinal fundus image and run Argus AI-assisted screening for diabetic retinopathy.
            </Text>
            <View style={styles.toolButton}>
              <AppButton title="Start a screening" onPress={onOpenScreening ?? (() => { })} />
            </View>
          </Pressable>

          <Pressable
            onPress={onOpenHistory}
            style={({ pressed }) => [styles.secondaryToolCard, pressed && styles.cardPressed]}
          >
            <View style={styles.cardTopRow}>
              <HistoryIllustration />
            </View>
            <Text style={styles.toolEyebrow}>CLINICAL RECORDS</Text>
            <Text style={styles.toolTitle}>Screening history</Text>
            <Text style={styles.toolDescription}>
              Review previous screening sessions, AI outputs, and clinical review information.
            </Text>
            <Text style={styles.cardLink}>View screening history  →</Text>
          </Pressable>

          <Pressable
            onPress={onOpenPatients}
            style={({ pressed }) => [styles.secondaryToolCard, pressed && styles.cardPressed]}
          >
            <View style={styles.cardTopRow}>
              <PatientIllustration />
            </View>
            <Text style={styles.toolEyebrow}>PATIENT MANAGEMENT</Text>
            <Text style={styles.toolTitle}>Patients</Text>
            <Text style={styles.toolDescription}>
              Browse patient accounts and review their screening activity.
            </Text>
            <Text style={styles.cardLink}>Open patient directory  →</Text>
          </Pressable>
        </View>

        <View style={styles.statusCard}>
          <View style={styles.statusIndicator}><View style={styles.statusDot} /></View>
          <View style={styles.statusContent}>
            <Text style={styles.statusTitle}>Argus is ready</Text>
            <Text style={styles.statusText}>The screening and clinical history workflows are available.</Text>
          </View>
          <View style={styles.statusBadge}><Text style={styles.statusBadgeText}>SYSTEM READY</Text></View>
        </View>

        <View style={styles.disclaimerBox}>
          <Text style={styles.disclaimerText}>
            Argus provides decision-support information only. Results should be reviewed by a qualified clinician and should not be used as a standalone clinical diagnosis.
          </Text>
        </View>
      </View>
    </ScrollView>
  );
}
