import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
    ActivityIndicator,
    Platform,
    Pressable,
    TextInput,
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
    const [search, setSearch] = useState("");
    const [actionFilter, setActionFilter] = useState("ALL");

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

    const filteredEvents = useMemo(() => {
        const query = search.trim().toLowerCase();
        return events.filter((event) => {
            const matchesAction = actionFilter === "ALL"
                || (actionFilter === "CLOSED"
                    ? event.action === "CANCELLED" || event.action === "EXPIRED"
                    : event.action === actionFilter);
            if (!matchesAction) return false;
            if (!query) return true;
            const searchable = [
                ACTION_LABELS[event.action] ?? event.action,
                event.actorUsername ?? "System",
                event.sessionId ?? "",
                event.recordId ?? "",
                getEventDetails(event),
                event.createdAt,
            ].join(" ").toLowerCase();
            return searchable.includes(query);
        });
    }, [events, search, actionFilter]);

    const exportCsv = () => {
        if (Platform.OS !== "web" || filteredEvents.length === 0) return;
        const escapeCsv = (value: unknown) => `"${String(value ?? "").replace(/"/g, '""')}"`;
        const headers = ["Event", "Action", "Date", "Actor", "Session ID", "Record ID", "Details"];
        const rows = filteredEvents.map((event) => [
            event.id,
            ACTION_LABELS[event.action] ?? event.action,
            event.createdAt,
            event.actorUsername ?? "System",
            event.sessionId ?? "",
            event.recordId ?? "",
            getEventDetails(event),
        ]);
        const csv = [headers, ...rows].map((row) => row.map(escapeCsv).join(",")).join("\r\n");
        const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
        const url = URL.createObjectURL(blob);
        const link = document.createElement("a");
        link.href = url;
        link.download = "argus-audit-log.csv";
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        URL.revokeObjectURL(url);
    };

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
                        <View>
                            <Text style={styles.sectionTitle}>Recent activity</Text>
                            <Text style={styles.sectionMeta}>Newest first · up to 200 events</Text>
                        </View>
                        {Platform.OS === "web" ? (
                            <Pressable onPress={exportCsv} disabled={filteredEvents.length === 0} style={[styles.exportButton, filteredEvents.length === 0 && styles.refreshButtonDisabled]}>
                                <Text style={styles.refreshText}>Export CSV</Text>
                            </Pressable>
                        ) : null}
                    </View>

                    {events.length > 0 ? (
                        <View style={styles.filters}>
                            <TextInput
                                value={search}
                                onChangeText={setSearch}
                                placeholder="Search actor, session, record or event details…"
                                placeholderTextColor={colors.textSecondary}
                                style={styles.searchInput}
                                autoCapitalize="none"
                                autoCorrect={false}
                                accessibilityLabel="Search audit events"
                            />
                            <View style={styles.filterRow}>
                                {[
                                    { value: "ALL", label: "All events" },
                                    { value: "CREATED", label: "Created" },
                                    { value: "REVIEWED", label: "Reviewed" },
                                    { value: "COMPLETED", label: "Completed" },
                                    { value: "CLOSED", label: "Cancelled / expired" },
                                ].map((option) => (
                                    <Pressable key={option.value} onPress={() => setActionFilter(option.value)} style={[styles.filterChip, actionFilter === option.value && styles.filterChipActive]}>
                                        <Text style={[styles.filterChipText, actionFilter === option.value && styles.filterChipTextActive]}>{option.label}</Text>
                                    </Pressable>
                                ))}
                            </View>
                            <Text style={styles.sectionMeta}>Showing {filteredEvents.length} of {events.length} loaded events</Text>
                        </View>
                    ) : null}

                    {events.length === 0 ? (
                        <View style={styles.stateCard}>
                            <Text style={styles.stateTitle}>No audit events yet</Text>
                            <Text style={styles.stateText}>
                                Screening creation, completion, cancellation, expiry and clinical review events will appear here as they occur.
                            </Text>
                        </View>
                    ) : filteredEvents.length === 0 ? (
                        <View style={styles.stateCard}>
                            <Text style={styles.stateTitle}>No matching events</Text>
                            <Text style={styles.stateText}>Try a different search term or event filter.</Text>
                            <Pressable onPress={() => { setSearch(""); setActionFilter("ALL"); }}>
                                <Text style={styles.historyLinkText}>Clear filters</Text>
                            </Pressable>
                        </View>
                    ) : (
                        <View style={styles.eventList}>
                            {filteredEvents.map((event) => {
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
