import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
    ActivityIndicator,
    Pressable,
    ScrollView,
    Text,
    View,
} from "react-native";

import { useAuth } from "../context/AuthContext";
import {
    fetchScreeningAuditLog,
    ScreeningAuditEvent,
} from "../graphql/audit";
import { colors } from "../theme/tokens";
import { styles } from "./AuditLogScreen.styles";

type AuditLogScreenProps = {
    onOpenHistory: () => void;
};

const ACTION_LABELS: Record<string, string> = {
    CREATED: "Screening created",
    REVIEWED: "Clinical review completed",
    CANCELLED: "Screening cancelled",
    EXPIRED: "Screening expired",
    COMPLETED: "Screening completed",
};

function parseDate(value: string) {
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? null : date;
}

function formatDateTime(value: string) {
    const date = parseDate(value);
    if (!date) return "Date unavailable";
    return date.toLocaleString(undefined, {
        year: "numeric",
        month: "short",
        day: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
    });
}

function humanizeKey(value: string) {
    return value
        .replace(/_/g, " ")
        .replace(/\b\w/g, (character) => character.toUpperCase());
}

function formatDetailValue(value: unknown): string {
    if (Array.isArray(value)) return value.map(formatDetailValue).join(", ");
    if (typeof value === "boolean") return value ? "Yes" : "No";
    if (value === null || value === undefined) return "—";
    if (typeof value === "object") return JSON.stringify(value);
    return String(value);
}

function getEventDetails(event: ScreeningAuditEvent) {
    const details = event.details;
    if (!details || typeof details !== "object") return "";

    return Object.entries(details)
        .map(([key, value]) => `${humanizeKey(key)}: ${formatDetailValue(value)}`)
        .join(" · ");
}

function getRailStyle(action: string) {
    switch (action) {
        case "REVIEWED":
        case "COMPLETED":
            return styles.eventRailReviewed;
        case "CANCELLED":
            return styles.eventRailCancelled;
        case "EXPIRED":
            return styles.eventRailExpired;
        default:
            return styles.eventRailCreated;
    }
}

export default function AuditLogScreen({ onOpenHistory }: AuditLogScreenProps) {
    const { user, accessToken } = useAuth();
    const [events, setEvents] = useState<ScreeningAuditEvent[]>([]);
    const [loading, setLoading] = useState(true);
    const [refreshing, setRefreshing] = useState(false);
    const [error, setError] = useState("");

    const isClinician = user?.role === "CLINICIAN";

    const loadEvents = useCallback(async (isRefresh = false) => {
        if (!accessToken) {
            setError("Your session has expired. Please sign in again.");
            setLoading(false);
            setRefreshing(false);
            return;
        }

        if (isRefresh) setRefreshing(true);
        else setLoading(true);

        try {
            setError("");
            const loaded = await fetchScreeningAuditLog(accessToken, 200);
            setEvents(loaded);
        } catch (err) {
            setError(
                err instanceof Error
                    ? err.message
                    : "Unable to load the audit log.",
            );
        } finally {
            setLoading(false);
            setRefreshing(false);
        }
    }, [accessToken]);

    useEffect(() => {
        if (!isClinician) {
            setLoading(false);
            return;
        }
        void loadEvents();
    }, [isClinician, loadEvents]);

    const counts = useMemo(() => ({
        total: events.length,
        reviews: events.filter((event) => event.action === "REVIEWED").length,
        screenings: events.filter((event) => event.action === "CREATED").length,
        closed: events.filter((event) => event.action === "CANCELLED" || event.action === "EXPIRED").length,
    }), [events]);

    if (!isClinician) {
        return (
            <View style={styles.container}>
                <View style={styles.content}>
                    <View style={styles.stateCard}>
                        <Text style={styles.stateTitle}>Access restricted</Text>
                        <Text style={styles.stateText}>The screening audit log is available to clinician accounts only.</Text>
                    </View>
                </View>
            </View>
        );
    }

    return (
        <ScrollView
            style={styles.container}
            contentContainerStyle={styles.content}
            showsVerticalScrollIndicator={false}
        >
            <View style={styles.header}>
                <View style={styles.headerCopy}>
                    <Text style={styles.eyebrow}>CLINICAL GOVERNANCE</Text>
                    <Text style={styles.title}>Audit log</Text>
                    <Text style={styles.subtitle}>
                        A chronological record of screening activity and clinical review actions performed in your workspace.
                    </Text>
                </View>
                <Pressable
                    onPress={() => void loadEvents(true)}
                    disabled={loading || refreshing}
                    style={({ pressed }) => [
                        styles.refreshButton,
                        (loading || refreshing) && styles.refreshButtonDisabled,
                        pressed && styles.refreshButtonDisabled,
                    ]}
                >
                    <Text style={styles.refreshText}>{refreshing ? "Refreshing…" : "Refresh"}</Text>
                </Pressable>
            </View>

            {loading ? (
                <View style={styles.stateCard}>
                    <ActivityIndicator color={colors.primary} size="large" />
                    <Text style={styles.stateText}>Loading your audit history…</Text>
                </View>
            ) : error ? (
                <View style={styles.stateCard}>
                    <Text style={styles.stateTitle}>Audit log unavailable</Text>
                    <Text style={styles.errorText}>{error}</Text>
                    <Pressable onPress={() => void loadEvents()}>
                        <Text style={styles.historyLinkText}>Try again</Text>
                    </Pressable>
                </View>
            ) : (
                <>
                    <View style={styles.summaryRow}>
                        <View style={styles.summaryCard}>
                            <Text style={styles.summaryValue}>{counts.total}</Text>
                            <Text style={styles.summaryLabel}>EVENTS LOADED</Text>
                        </View>
                        <View style={styles.summaryCard}>
                            <Text style={styles.summaryValue}>{counts.screenings}</Text>
                            <Text style={styles.summaryLabel}>SCREENINGS CREATED</Text>
                        </View>
                        <View style={styles.summaryCard}>
                            <Text style={styles.summaryValue}>{counts.reviews}</Text>
                            <Text style={styles.summaryLabel}>CLINICAL REVIEWS</Text>
                        </View>
                        <View style={styles.summaryCard}>
                            <Text style={styles.summaryValue}>{counts.closed}</Text>
                            <Text style={styles.summaryLabel}>CANCELLED / EXPIRED</Text>
                        </View>
                    </View>

                    <View style={styles.sectionHeader}>
                        <Text style={styles.sectionTitle}>Recent activity</Text>
                        <Text style={styles.sectionMeta}>Newest first · up to 200 events</Text>
                    </View>

                    {events.length === 0 ? (
                        <View style={styles.stateCard}>
                            <Text style={styles.stateTitle}>No audit events yet</Text>
                            <Text style={styles.stateText}>
                                Screening creation, completion, cancellation, expiry and clinical review events will appear here as they occur.
                            </Text>
                        </View>
                    ) : (
                        <View style={styles.eventList}>
                            {events.map((event) => {
                                const details = getEventDetails(event);
                                const hasRelatedScreening = Boolean(event.sessionId || event.recordId);

                                return (
                                    <View key={event.id} style={styles.eventCard}>
                                        <View style={[styles.eventRail, getRailStyle(event.action)]} />
                                        <View style={styles.eventBody}>
                                            <View style={styles.eventTop}>
                                                <Text style={styles.eventTitle}>
                                                    {ACTION_LABELS[event.action] ?? humanizeKey(event.action)}
                                                </Text>
                                                <Text style={styles.eventDate}>{formatDateTime(event.createdAt)}</Text>
                                            </View>

                                            <View style={styles.eventMeta}>
                                                <View style={styles.metaPill}>
                                                    <Text style={styles.metaText}>By {event.actorUsername ?? "System"}</Text>
                                                </View>
                                                {event.sessionId ? (
                                                    <View style={styles.metaPill}>
                                                        <Text style={styles.metaText}>Session #{event.sessionId}</Text>
                                                    </View>
                                                ) : null}
                                                {event.recordId ? (
                                                    <View style={styles.metaPill}>
                                                        <Text style={styles.metaText}>Record #{event.recordId}</Text>
                                                    </View>
                                                ) : null}
                                            </View>

                                            {details ? <Text style={styles.detailsText}>{details}</Text> : null}

                                            {hasRelatedScreening ? (
                                                <Pressable onPress={onOpenHistory} style={styles.historyLink}>
                                                    <Text style={styles.historyLinkText}>Open screening history →</Text>
                                                </Pressable>
                                            ) : null}
                                        </View>
                                    </View>
                                );
                            })}
                        </View>
                    )}
                </>
            )}
        </ScrollView>
    );
}
