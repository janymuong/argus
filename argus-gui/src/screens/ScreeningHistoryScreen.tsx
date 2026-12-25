
import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
    ActivityIndicator,
    Pressable,
    Platform,
    ScrollView,
    Text,
    TextInput,
    View,
} from "react-native";

import { useAuth } from "../context/AuthContext";
import {
    fetchScreeningHistory,
    ScreeningHistoryRecord,
    submitClinicalReview,
} from "../graphql/history";
import { colors } from "../theme/tokens";
import { styles } from "./ScreeningHistoryScreen.styles";

type DateRange = "7" | "30" | "all";

function parseDate(value: string | null) {
    if (!value) return null;
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? null : date;
}

function formatDate(value: string | null) {
    const date = parseDate(value);
    if (!date) return "Date unavailable";
    return date.toLocaleDateString(undefined, {
        year: "numeric",
        month: "short",
        day: "2-digit",
    });
}

function formatTime(value: string | null) {
    const date = parseDate(value);
    if (!date) return "—";
    return date.toLocaleTimeString(undefined, {
        hour: "2-digit",
        minute: "2-digit",
    });
}

function percentage(value: number | null) {
    return value == null ? "—" : `${(value * 100).toFixed(1)}%`;
}

export default function ScreeningHistoryScreen() {
    const { user, accessToken } = useAuth();
    const [records, setRecords] = useState<ScreeningHistoryRecord[]>([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");
    const [search, setSearch] = useState("");
    const [dateRange, setDateRange] = useState<DateRange>("7");
    const [expandedRecord, setExpandedRecord] = useState<string | null>(null);
    const [assessment, setAssessment] = useState("");
    const [followUpRequired, setFollowUpRequired] = useState(false);
    const [submitting, setSubmitting] = useState(false);
    const [reviewMessage, setReviewMessage] = useState("");

    const isPatient = user?.role === "PATIENT";
    const isClinician = user?.role === "CLINICIAN";

    const loadHistory = useCallback(async () => {
        if (!accessToken) {
            setError("Please sign in again to view screening history.");
            setLoading(false);
            return;
        }

        try {
            setError("");
            const data = await fetchScreeningHistory(accessToken);
            setRecords(data);
        } catch (err) {
            setError(
                err instanceof Error
                    ? err.message
                    : "Unable to load screening history.",
            );
        } finally {
            setLoading(false);
        }
    }, [accessToken]);

    useEffect(() => {
        void loadHistory();
    }, [loadHistory]);

    const refreshHistory = () => {
        setLoading(true);
        void loadHistory();
    };

    const filteredRecords = useMemo(() => {
        const query = search.trim().toLowerCase();
        const now = new Date();
        const cutoff =
            dateRange === "all"
                ? null
                : new Date(
                    now.getTime() -
                    Number(dateRange) * 24 * 60 * 60 * 1000,
                );

        const groups = new Map<string, ScreeningHistoryRecord[]>();
        for (const record of records) {
            const key = record.sessionId
                ? `session-${record.sessionId}`
                : `legacy-${record.id}`;
            const group = groups.get(key) ?? [];
            group.push(record);
            groups.set(key, group);
        }

        return Array.from(groups.values())
            .filter((group) => {
                const latestDate = Math.max(
                    ...group.map((record) => parseDate(record.createdAt)?.getTime() ?? 0),
                );
                if (cutoff && latestDate < cutoff.getTime()) return false;
                if (!query) return true;

                return group.some((record) => [
                    record.id,
                    ...(!isPatient
                        ? [
                            record.patientUsername,
                            record.clinicianUsername,
                            record.predictedClass,
                        ]
                        : []),
                    ...(isPatient && record.isReviewed
                        ? [record.predictedClass]
                        : []),
                ].some((value) => value?.toLowerCase().includes(query)));
            })
            .flat()
            .sort(
                (a, b) =>
                    (parseDate(b.createdAt)?.getTime() ?? 0) -
                    (parseDate(a.createdAt)?.getTime() ?? 0),
            );
    }, [records, search, dateRange, isPatient]);

    const screeningGroups = useMemo(() => {
        const groups = new Map<string, {
            key: string;
            sessionId: string | null;
            sessionStatus: ScreeningHistoryRecord["sessionStatus"];
            records: ScreeningHistoryRecord[];
        }>();

        for (const record of filteredRecords) {
            const key = record.sessionId
                ? `session-${record.sessionId}`
                : `legacy-${record.id}`;
            const existing = groups.get(key);

            if (existing) {
                existing.records.push(record);
            } else {
                groups.set(key, {
                    key,
                    sessionId: record.sessionId,
                    sessionStatus: record.sessionStatus,
                    records: [record],
                });
            }
        }

        return Array.from(groups.values());
    }, [filteredRecords]);

    const exportCsv = () => {
        if (Platform.OS !== "web") return;

        const headers = [
            "Session ID",
            "Record ID",
            "Eye",
            "Date",
            "Patient",
            "Clinician",
            "Finding",
            "Confidence",
            "Review status",
            "Follow-up required",
        ];

        const escapeCsv = (value: string | number) =>
            `"${String(value).replace(/"/g, '""')}"`;

        const rows = filteredRecords.map((record) => [
            record.sessionId ?? "Legacy",
            record.id,
            record.eyeSide,
            record.createdAt,
            record.patientUsername,
            record.clinicianUsername,
            record.predictedClass ?? "Awaiting clinical review",
            percentage(record.confidence),
            record.isReviewed ? "Reviewed" : "Pending review",
            record.followUpRequired ? "Yes" : "No",
        ]);

        const csv = [headers, ...rows]
            .map((row) => row.map(escapeCsv).join(","))
            .join("\r\n");

        const blob = new Blob([csv], {
            type: "text/csv;charset=utf-8;",
        });
        const url = URL.createObjectURL(blob);
        const link = document.createElement("a");

        link.href = url;
        link.download = "argus-screening-history.csv";
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        URL.revokeObjectURL(url);
    };

    const pendingCount = records.filter(
        (record) => !record.isReviewed,
    ).length;

    const reviewedCount = records.filter(
        (record) => record.isReviewed,
    ).length;

    const followUpCount = records.filter(
        (record) => record.followUpRequired,
    ).length;

    const toggleRecord = (record: ScreeningHistoryRecord) => {
        const opening = expandedRecord !== record.id;

        setExpandedRecord(opening ? record.id : null);
        setAssessment("");
        setFollowUpRequired(false);
        setReviewMessage("");
    };

    const handleReview = async (recordId: string) => {
        if (!accessToken) return;

        if (!assessment.trim()) {
            setReviewMessage(
                "Please enter your clinical assessment.",
            );
            return;
        }

        try {
            setSubmitting(true);
            setReviewMessage("");

            const result = await submitClinicalReview(
                accessToken,
                recordId,
                assessment,
                followUpRequired,
            );

            if (!result.success) {
                setReviewMessage(result.message);
                return;
            }

            setReviewMessage(result.message);
            setAssessment("");
            setFollowUpRequired(false);

            await loadHistory();
        } catch (err) {
            setReviewMessage(
                err instanceof Error
                    ? err.message
                    : "Unable to submit clinical review.",
            );
        } finally {
            setSubmitting(false);
        }
    };

    const renderRecord = (record: ScreeningHistoryRecord, grouped = false) => {
        const expanded = expandedRecord === record.id;

        return (
            <View key={record.id} style={styles.recordCard}>
                <View style={styles.recordMainRow}>
                    <View style={styles.dateCell}>
                        <Text style={styles.mobileLabel}>
                            DATE / TIME
                        </Text>

                        <View style={styles.dateTimeRow}>
                            <Text style={styles.dateText}>
                                {formatDate(record.createdAt)}
                            </Text>
                            <Text style={styles.timeText}>
                                {formatTime(record.createdAt)}
                            </Text>
                        </View>

                        {!grouped && (
                            <Text style={styles.sessionText}>
                                {record.sessionId
                                    ? `Session #${record.sessionId}${record.sessionStatus ? ` · ${record.sessionStatus.replace(/_/g, " ")}` : ""}`
                                    : "Legacy record"}
                            </Text>
                        )}
                    </View>

                    {!isPatient && (
                        <View style={styles.personCell}>
                            <Text style={styles.mobileLabel}>
                                PATIENT
                            </Text>
                            <Text
                                style={styles.personText}
                                numberOfLines={1}
                            >
                                {record.patientUsername || "—"}
                            </Text>
                        </View>
                    )}

                    <View style={styles.findingCell}>
                        <Text style={styles.mobileLabel}>
                            FINDING
                        </Text>
                        <Text style={styles.findingText}>
                            {isPatient && !record.isReviewed
                                ? "Awaiting clinical review"
                                : record.predictedClass || "Unclassified"}
                        </Text>
                        <Text style={styles.confidenceText}>
                            {record.eyeSide === "OD"
                                ? "Right eye (OD)"
                                : record.eyeSide === "OS"
                                    ? "Left eye (OS)"
                                    : "Eye not specified"}
                        </Text>
                        {(!isPatient || record.isReviewed) && (
                            <Text style={styles.confidenceText}>
                                {percentage(record.confidence)} confidence
                            </Text>
                        )}
                    </View>

                    {!isPatient && (
                        <View style={styles.personCell}>
                            <Text style={styles.mobileLabel}>
                                CLINICIAN
                            </Text>
                            <Text
                                style={styles.personText}
                                numberOfLines={1}
                            >
                                {record.clinicianUsername || "—"}
                            </Text>
                        </View>
                    )}

                    <View style={styles.statusCell}>
                        <Text style={styles.mobileLabel}>
                            STATUS
                        </Text>
                        <View
                            style={[
                                styles.statusBadge,
                                record.isReviewed
                                    ? styles.reviewedBadge
                                    : styles.pendingBadge,
                            ]}
                        >
                            <Text
                                style={[
                                    styles.statusText,
                                    record.isReviewed
                                        ? styles.reviewedStatusText
                                        : styles.pendingStatusText,
                                ]}
                            >
                                {record.isReviewed
                                    ? "Reviewed"
                                    : "Pending review"}
                            </Text>
                        </View>
                        {record.followUpRequired && (
                            <Text style={styles.followUpFlag}>
                                Follow-up required
                            </Text>
                        )}
                    </View>

                    <Pressable
                        onPress={() => toggleRecord(record)}
                        style={styles.viewButton}
                    >
                        <Text style={styles.viewButtonText}>
                            {expanded ? "Close" : "View"}
                        </Text>
                    </Pressable>
                </View>

                {expanded && (
                    <View style={styles.detailArea}>
                        <View style={styles.detailGrid}>
                            <View style={styles.detailPanel}>
                                <Text style={styles.detailHeading}>
                                    SCREENING DETAILS
                                </Text>

                                <Text style={styles.detailLabel}>
                                    Screening session
                                </Text>
                                <Text style={styles.detailValue}>
                                    {record.sessionId
                                        ? `#${record.sessionId}${record.sessionStatus ? ` · ${record.sessionStatus.replace(/_/g, " ")}` : ""}`
                                        : "Legacy record"}
                                </Text>

                                <Text style={styles.detailLabel}>
                                    Eye
                                </Text>
                                <Text style={styles.detailValue}>
                                    {record.eyeSide === "OD"
                                        ? "Right (OD)"
                                        : record.eyeSide === "OS"
                                            ? "Left (OS)"
                                            : "Not specified"}
                                </Text>

                                <Text style={styles.detailLabel}>
                                    Record ID
                                </Text>
                                <Text style={styles.detailValue}>
                                    {record.id}
                                </Text>

                                {(!isPatient || record.isReviewed) && (
                                    <>
                                        <Text style={styles.detailLabel}>
                                            Model confidence
                                        </Text>
                                        <Text style={styles.detailValue}>
                                            {percentage(record.confidence)}
                                        </Text>

                                        {!isPatient && (
                                            <>
                                                <Text style={styles.detailLabel}>
                                                    Model probabilities
                                                </Text>
                                                <Text style={styles.reviewMeta}>
                                                    {(record.allProbabilities ?? [])
                                                        .map(
                                                            (item) =>
                                                                `${item.label} ${percentage(item.probability)}`,
                                                        )
                                                        .join(" · ")}
                                                </Text>
                                            </>
                                        )}
                                    </>
                                )}
                            </View>

                            <View style={styles.detailPanel}>
                                <Text style={styles.detailHeading}>
                                    CLINICAL REVIEW
                                </Text>

                                {record.isReviewed ? (
                                    <>
                                        <Text style={styles.assessmentText}>
                                            {record.clinicalAssessment ||
                                                "No assessment recorded."}
                                        </Text>
                                        <Text style={styles.reviewMeta}>
                                            Reviewed by{" "}
                                            {record.reviewedByUsername ||
                                                record.clinicianUsername}
                                        </Text>
                                        <Text style={styles.reviewMeta}>
                                            {formatDate(record.reviewedAt)} ·{" "}
                                            {formatTime(record.reviewedAt)}
                                        </Text>
                                        <Text style={styles.followUpText}>
                                            Follow-up:{" "}
                                            {record.followUpRequired
                                                ? "Required"
                                                : "Not indicated"}
                                        </Text>
                                    </>
                                ) : isClinician ? (
                                    <>
                                        <Text style={styles.inputLabel}>
                                            Clinical assessment
                                        </Text>
                                        <TextInput
                                            value={assessment}
                                            onChangeText={setAssessment}
                                            placeholder="Enter your clinical assessment..."
                                            placeholderTextColor={
                                                colors.textSecondary
                                            }
                                            multiline
                                            textAlignVertical="top"
                                            style={styles.assessmentInput}
                                        />

                                        <Pressable
                                            onPress={() =>
                                                setFollowUpRequired(
                                                    !followUpRequired,
                                                )
                                            }
                                            style={styles.followUpToggle}
                                        >
                                            <View
                                                style={[
                                                    styles.checkbox,
                                                    followUpRequired &&
                                                    styles.checkboxSelected,
                                                ]}
                                            >
                                                {followUpRequired && (
                                                    <Text
                                                        style={styles.checkboxTick}
                                                    >
                                                        ✓
                                                    </Text>
                                                )}
                                            </View>
                                            <Text style={styles.followUpLabel}>
                                                Follow-up required
                                            </Text>
                                        </Pressable>

                                        {!!reviewMessage && (
                                            <Text style={styles.reviewMessage}>
                                                {reviewMessage}
                                            </Text>
                                        )}

                                        <Pressable
                                            onPress={() =>
                                                void handleReview(record.id)
                                            }
                                            disabled={submitting}
                                            style={[
                                                styles.submitReviewButton,
                                                submitting &&
                                                styles.disabledButton,
                                            ]}
                                        >
                                            <Text style={styles.submitReviewText}>
                                                {submitting
                                                    ? "Saving review..."
                                                    : "Submit clinical review"}
                                            </Text>
                                        </Pressable>
                                    </>
                                ) : (
                                    <Text style={styles.reviewMeta}>
                                        The clinician's review has not yet been
                                        completed.
                                    </Text>
                                )}
                            </View>
                        </View>
                    </View>
                )}
            </View>
        );
    };

    return (
        <ScrollView
            style={styles.container}
            contentContainerStyle={styles.content}
        >
            <View style={styles.header}>
                <View style={styles.headerCopy}>
                    <Text style={styles.eyebrow}>
                        {isPatient
                            ? "MY HEALTH RECORDS"
                            : "CLINICAL RECORDS"}
                    </Text>
                    <Text style={styles.title}>
                        Screening history
                    </Text>
                    <Text style={styles.subtitle}>
                        {isPatient
                            ? "Review your previous retinal screening results."
                            : "A record of retinal screenings and clinical reviews."}
                    </Text>
                </View>

                <Pressable
                    onPress={refreshHistory}
                    style={({ pressed }) => [
                        styles.refreshButton,
                        pressed && styles.refreshButtonPressed,
                    ]}
                >
                    <Text style={styles.refreshText}>
                        ↻ Refresh
                    </Text>
                </Pressable>
            </View>

            {!loading && !error && (
                <View style={styles.summaryGrid}>
                    <View style={styles.summaryCard}>
                        <Text style={styles.summaryValue}>
                            {
                                new Set(
                                    records.map(
                                        (record) =>
                                            record.sessionId ??
                                            `legacy-${record.id}`,
                                    ),
                                ).size
                            }
                        </Text>
                        <Text style={styles.summaryLabel}>
                            TOTAL SCREENINGS
                        </Text>
                    </View>

                    <View style={styles.summaryCard}>
                        <Text style={styles.summaryValue}>
                            {pendingCount}
                        </Text>
                        <Text style={styles.summaryLabel}>
                            PENDING REVIEW
                        </Text>
                    </View>

                    <View style={styles.summaryCard}>
                        <Text style={styles.summaryValue}>
                            {reviewedCount}
                        </Text>
                        <Text style={styles.summaryLabel}>
                            REVIEWED
                        </Text>
                    </View>

                    <View style={styles.summaryCard}>
                        <Text style={styles.summaryValue}>
                            {followUpCount}
                        </Text>
                        <Text style={styles.summaryLabel}>
                            FOLLOW-UP REQUIRED
                        </Text>
                    </View>
                </View>
            )}

            <View style={styles.toolbar}>
                <View style={styles.searchBox}>
                    <Text style={styles.searchGlyph}>⌕</Text>
                    <TextInput
                        value={search}
                        onChangeText={setSearch}
                        placeholder={
                            isPatient
                                ? "Search by finding or record ID"
                                : "Search by patient, clinician, ID or finding"
                        }
                        placeholderTextColor={colors.textSecondary}
                        style={styles.searchInput}
                        autoCapitalize="none"
                        autoCorrect={false}
                    />
                </View>

                <View style={styles.toolbarActions}>
                    <View style={styles.rangeGroup}>
                        {(["7", "30", "all"] as DateRange[]).map(
                            (range) => (
                                <Pressable
                                    key={range}
                                    onPress={() => setDateRange(range)}
                                    style={[
                                        styles.rangeButton,
                                        dateRange === range &&
                                        styles.rangeButtonActive,
                                    ]}
                                >
                                    <Text
                                        style={[
                                            styles.rangeText,
                                            dateRange === range &&
                                            styles.rangeTextActive,
                                        ]}
                                    >
                                        {range === "all"
                                            ? "All time"
                                            : `${range} days`}
                                    </Text>
                                </Pressable>
                            ),
                        )}
                    </View>

                    {Platform.OS === "web" && !isPatient && (
                        <Pressable
                            onPress={exportCsv}
                            style={styles.exportButton}
                        >
                            <Text style={styles.exportButtonText}>
                                Export CSV
                            </Text>
                        </Pressable>
                    )}
                </View>
            </View>

            {loading ? (
                <View style={styles.stateCard}>
                    <ActivityIndicator color={colors.primary} />
                    <Text style={styles.stateText}>
                        Loading screening records...
                    </Text>
                </View>
            ) : error ? (
                <View style={styles.stateCard}>
                    <Text style={styles.errorTitle}>
                        Unable to load history
                    </Text>
                    <Text style={styles.stateText}>{error}</Text>
                    <Pressable onPress={refreshHistory}>
                        <Text style={styles.retryText}>Try again</Text>
                    </Pressable>
                </View>
            ) : records.length === 0 ? (
                <View style={styles.stateCard}>
                    <Text style={styles.emptyTitle}>
                        No screening records yet
                    </Text>
                    <Text style={styles.stateText}>
                        {isPatient
                            ? "Your screening results will appear here after a clinician screens you."
                            : "Screenings you perform will appear here."}
                    </Text>
                </View>
            ) : filteredRecords.length === 0 ? (
                <View style={styles.stateCard}>
                    <Text style={styles.emptyTitle}>
                        No matching records
                    </Text>
                    <Text style={styles.stateText}>
                        Try changing the date range or search terms.
                    </Text>
                    <Pressable
                        onPress={() => {
                            setSearch("");
                            setDateRange("all");
                        }}
                    >
                        <Text style={styles.retryText}>
                            Clear filters
                        </Text>
                    </Pressable>
                </View>
            ) : (
                <View style={styles.tableCard}>
                    <View style={styles.sectionHeader}>
                        <Text style={styles.sectionHeaderText}>
                            SCREENING RECORDS
                        </Text>
                        <Text style={styles.recordCount}>
                            {screeningGroups.length} screenings · {filteredRecords.length} eye records
                        </Text>
                    </View>

                    <View style={styles.tableHeader}>
                        <Text
                            style={[
                                styles.columnHeading,
                                styles.dateColumn,
                            ]}
                        >
                            DATE / TIME
                        </Text>

                        {!isPatient && (
                            <Text
                                style={[
                                    styles.columnHeading,
                                    styles.personColumn,
                                ]}
                            >
                                PATIENT
                            </Text>
                        )}

                        <Text
                            style={[
                                styles.columnHeading,
                                styles.findingColumn,
                            ]}
                        >
                            FINDINGS
                        </Text>

                        {!isPatient && (
                            <Text
                                style={[
                                    styles.columnHeading,
                                    styles.personColumn,
                                ]}
                            >
                                CLINICIAN
                            </Text>
                        )}

                        <Text
                            style={[
                                styles.columnHeading,
                                styles.statusColumn,
                            ]}
                        >
                            STATUS
                        </Text>

                        <Text
                            style={[
                                styles.columnHeading,
                                styles.actionColumn,
                            ]}
                        >
                            ACTION
                        </Text>
                    </View>

                    {screeningGroups.map((group) => (
                        <View key={group.key} style={styles.sessionGroup}>
                            <View style={styles.sessionGroupHeader}>
                                <View style={styles.sessionGroupCopy}>
                                    <Text style={styles.sessionGroupTitle}>
                                        {group.sessionId
                                            ? `Screening session #${group.sessionId}`
                                            : "Legacy screening"}
                                    </Text>
                                    <Text style={styles.sessionGroupMeta}>
                                        {group.sessionStatus
                                            ? group.sessionStatus.replace(/_/g, " ")
                                            : "Historical record"}
                                        {" · "}
                                        {group.records.length === 2
                                            ? "Both eyes"
                                            : group.records.length === 1
                                                ? "1 eye recorded"
                                                : `${group.records.length} eye records`}
                                    </Text>
                                </View>
                                <View style={styles.eyePills}>
                                    {group.records
                                        .slice()
                                        .sort((a, b) => {
                                            const order = (side: string) =>
                                                side === "OS" ? 0 : side === "OD" ? 1 : 2;
                                            return order(a.eyeSide) - order(b.eyeSide);
                                        })
                                        .map((record) => (
                                            <Text key={record.id} style={styles.eyePill}>
                                                {record.eyeSide === "OD"
                                                    ? "Right eye"
                                                    : record.eyeSide === "OS"
                                                        ? "Left eye"
                                                        : "Eye"}
                                            </Text>
                                        ))}
                                </View>
                            </View>
                            {group.records.map((record) => renderRecord(record, true))}
                        </View>
                    ))}
                </View>
            )}
        </ScrollView>
    );
}
