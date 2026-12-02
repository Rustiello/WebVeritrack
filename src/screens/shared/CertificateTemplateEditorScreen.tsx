import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Image,
  Modal,
  PanResponder,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  useWindowDimensions,
} from "react-native";
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import * as ImagePicker from "expo-image-picker";
import { format } from "date-fns";
import { useNavigation, useRoute } from "@react-navigation/native";

import CustomButton from "../../components/CustomButton";
import TextField from "../../components/TextField";
import { useAuth } from "../../context/AuthContext";
import { useAppTheme } from "../../context/ThemeContext";
import { useOrganizerAccess } from "../../hooks/useOrganizerAccess";
import {
  CertificateTemplate,
  CertificateTemplateConfig,
  Event,
} from "../../models/types";
import {
  applyCertificateTemplatePlaceholders,
  getDefaultCertificateTemplateConfig,
  normalizeCertificateTemplateConfig,
} from "../../services/certificateTemplateService";
import { buildCertificateMarkup } from "../../services/certificateService";
import {
  uploadCertificateBackgroundImage,
  uploadCertificateSignatureImage,
} from "../../services/eventImageService";
import {
  getEvent,
  updateEventCertificateTemplateDesign,
} from "../../services/eventService";

type Source = "starter" | "upload";
type Inspector = "design" | "layers" | "details";
type Layer = "recipient" | "title" | "date" | "time" | "signature" | "qr";

const PRESETS: Array<{
  value: CertificateTemplate;
  label: string;
  icon: string;
}> = [
  { value: "classic", label: "Classic", icon: "certificate-outline" },
  { value: "formal", label: "Formal", icon: "bookmark-check-outline" },
  { value: "modern", label: "Modern", icon: "shape-outline" },
];

const LAYERS: Array<{ key: Layer; title: string; optional?: boolean }> = [
  { key: "recipient", title: "Recipient name" },
  { key: "title", title: "Event title", optional: true },
  { key: "date", title: "Event date", optional: true },
  { key: "time", title: "Event time", optional: true },
  { key: "signature", title: "Signature", optional: true },
  { key: "qr", title: "Verification QR", optional: true },
];
const RATIO = 1123 / 794;

const CertificateTemplateEditorScreen: React.FC = () => {
  const { colors, spacing, radius, typography } = useAppTheme();
  const { width, height } = useWindowDimensions();
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const { userProfile } = useAuth();
  const eventId = route.params?.eventId as string;
  const hasAccess = useOrganizerAccess();
  const landscape = width > height;
  const stageSize = useRef({ width: 0, height: 0 });
  const [canvasWidth, setCanvasWidth] = useState(0);
  const [event, setEvent] = useState<Event | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [source, setSource] = useState<Source>("starter");
  const [inspector, setInspector] = useState<Inspector>("design");
  const [template, setTemplate] = useState<CertificateTemplate>("classic");
  const [config, setConfig] = useState<CertificateTemplateConfig>(
    getDefaultCertificateTemplateConfig(),
  );
  const [selectedLayer, setSelectedLayer] = useState<Layer>("recipient");
  const [uploading, setUploading] = useState(false);
  const [printPreviewOpen, setPrintPreviewOpen] = useState(false);
  const [printZoom, setPrintZoom] = useState(0);
  const [previewMarkup, setPreviewMarkup] = useState<string | null>(null);
  const canEdit =
    userProfile?.role === "admin" || event?.organizerId === userProfile?.uid;

  useEffect(() => {
    void load();
  }, [eventId]);
  useEffect(() => {
    let current = true;

    void buildCertificateMarkup({
      attendeeName: "Juan Dela Cruz",
      eventTitle: event?.title ?? "Leadership Summit 2026",
      issuedBy: event?.organizerName ?? "Event organizer",
      eventDate: event ? format(event.startDate, "PPP") : "August 14, 2026",
      eventTime: event ? format(event.startDate, "p") : "9:00 AM",
      verificationCode: "PREVIEW-CERTIFICATE",
      template,
      templateConfig:
        source === "upload"
          ? config
          : { ...config, backgroundImageUrl: undefined },
    }).then((markup) => {
      if (current) setPreviewMarkup(markup);
    });

    return () => {
      current = false;
    };
  }, [config, event, source, template]);
  const load = async () => {
    try {
      const data = await getEvent(eventId);
      setEvent(data);
      if (data) {
        const nextTemplate = data.certificateTemplate ?? "classic";
        const nextConfig = normalizeCertificateTemplateConfig(
          nextTemplate,
          data.certificateTemplateConfig,
        );
        setTemplate(nextTemplate);
        setConfig(nextConfig);
        setSource(nextConfig.backgroundImageUrl ? "upload" : "starter");
      }
    } catch {
      Alert.alert(
        "Template unavailable",
        "The event template could not be loaded.",
      );
    } finally {
      setLoading(false);
    }
  };
  const change = (key: keyof CertificateTemplateConfig, value: any) =>
    setConfig((current) => ({ ...current, [key]: value }));
  const positionKeys: Record<
    Layer,
    [keyof CertificateTemplateConfig, keyof CertificateTemplateConfig]
  > = {
    recipient: ["recipientNameX", "recipientNameY"],
    title: ["eventTitleX", "eventTitleY"],
    date: ["eventDateX", "eventDateY"],
    time: ["eventTimeX", "eventTimeY"],
    signature: ["signatureX", "signatureY"],
    qr: ["verificationQrX", "verificationQrY"],
  };
  const visibilityKeys: Partial<
    Record<Layer, keyof CertificateTemplateConfig>
  > = {
    title: "showEventTitle",
    date: "showEventDate",
    time: "showEventTime",
    signature: "showSignature",
    qr: "showVerificationQr",
  };
  const shown = (layer: Layer) =>
    layer === "recipient" || Boolean(config[visibilityKeys[layer]!]);
  const removeSelectedLayer = () => {
    const visibilityKey = visibilityKeys[selectedLayer];
    if (visibilityKey) change(visibilityKey, false);
  };
  const moveLayer = (dx: number, dy: number) => {
    const size = stageSize.current;
    if (!size.width) return;
    const [xKey, yKey] = positionKeys[selectedLayer];
    change(
      xKey,
      Math.max(
        0,
        Math.min(100, Number(config[xKey]) + (dx / size.width) * 100),
      ),
    );
    change(
      yKey,
      Math.max(
        0,
        Math.min(100, Number(config[yKey]) + (dy / size.height) * 100),
      ),
    );
  };
  const pan = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => false,
        onMoveShouldSetPanResponder: () => source === "upload",
        onPanResponderRelease: (_, gesture) =>
          moveLayer(gesture.dx, gesture.dy),
      }),
    [source, selectedLayer, config],
  );
  const previewDocument = useMemo(
    () =>
      previewMarkup?.replace(
        "</head>",
        `<style>html { overflow: hidden; } body { width: 1123px !important; height: 794px !important; transform-origin: top left; }</style><script>function fitCertificate(){var scale=Math.min(window.innerWidth / 1123, window.innerHeight / 794);document.body.style.transform='scale('+scale+')';}window.addEventListener('resize',fitCertificate);window.addEventListener('load',fitCertificate);</script></head>`,
      ) ?? null,
    [previewMarkup],
  );
  const chooseImage = async (kind: "background" | "signature") => {
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
      Alert.alert(
        "Photo permission needed",
        "Allow photo access to choose a certificate or signature image.",
      );
      return;
    }
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ["images"],
      // Cropping/editing can create a downsampled copy on some devices.
      // Keep the source asset intact for the certificate upload.
      allowsEditing: false,
      quality: 1,
    });
    if (!result.canceled && result.assets[0]) {
      change(
        kind === "background" ? "backgroundImageUrl" : "signatureImageUrl",
        result.assets[0].uri,
      );
      if (kind === "background") setSource("upload");
    }
  };
  const selectPreset = (value: CertificateTemplate) => {
    setTemplate(value);
    setConfig((current) => ({
      ...getDefaultCertificateTemplateConfig(value),
      signatureImageUrl: current.signatureImageUrl,
    }));
  };
  const save = async () => {
    if (!event || !canEdit) return;
    try {
      setSaving(true);
      let backgroundImageUrl =
        source === "upload" ? config.backgroundImageUrl : undefined;
      let signatureImageUrl = config.signatureImageUrl;
      if (backgroundImageUrl && !backgroundImageUrl.startsWith("http")) {
        setUploading(true);
        backgroundImageUrl = await uploadCertificateBackgroundImage(
          event.id,
          backgroundImageUrl,
        );
      }
      if (signatureImageUrl && !signatureImageUrl.startsWith("http")) {
        setUploading(true);
        signatureImageUrl = await uploadCertificateSignatureImage(
          event.id,
          signatureImageUrl,
        );
      }
      const next = normalizeCertificateTemplateConfig(template, {
        ...config,
        backgroundImageUrl,
        signatureImageUrl,
      });
      await updateEventCertificateTemplateDesign(event.id, template, next);
      setConfig(next);
      Alert.alert(
        "Template saved",
        "Your certificate setup is ready for future recipients.",
      );
    } catch {
      Alert.alert("Could not save", "Please try saving the template again.");
    } finally {
      setUploading(false);
      setSaving(false);
    }
  };

  const sample = {
    name: "Juan Dela Cruz",
    title: event?.title ?? "Leadership Summit 2026",
    date: event ? format(event.startDate, "PPP") : "August 14, 2026",
    time: event ? format(event.startDate, "p") : "9:00 AM",
  };
  const styles = StyleSheet.create({
    root: { flex: 1, backgroundColor: "#101827" },
    header: {
      height: 68,
      flexDirection: "row",
      alignItems: "center",
      paddingHorizontal: spacing.md,
      borderBottomWidth: 1,
      borderColor: "#263244",
      gap: spacing.sm,
    },
    headerIcon: {
      width: 40,
      height: 40,
      borderRadius: 20,
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: "#1C2940",
    },
    headerTitle: { ...typography.bodyStrong, color: "#fff" },
    headerMeta: { ...typography.caption, color: "#9FB0C9", marginTop: 2 },
    save: { minHeight: 40, paddingHorizontal: spacing.md },
    workspace: { flex: 1, flexDirection: landscape ? "row" : "column" },
    stage: {
      flex: 1,
      minHeight: 0,
      padding: spacing.sm,
      justifyContent: "center",
      alignItems: "center",
    },
    stageLabel: {
      position: "absolute",
      top: spacing.md,
      left: spacing.lg,
      ...typography.caption,
      color: "#9FB0C9",
      fontWeight: "700",
      letterSpacing: 1,
    },
    canvasLayerAction: {
      position: "absolute",
      top: 52,
      right: spacing.lg,
      zIndex: 2,
      flexDirection: "row",
      alignItems: "center",
      gap: spacing.xs,
      paddingHorizontal: spacing.sm,
      paddingVertical: spacing.xs,
      borderRadius: radius.md,
      backgroundColor: "rgba(28,41,64,.96)",
    },
    canvasLayerActionText: {
      ...typography.caption,
      color: "#fff",
      fontWeight: "700",
    },
    canvasShadow: {
      width: "100%",
      maxWidth: 980,
      aspectRatio: RATIO,
      shadowColor: "#000",
      shadowOpacity: 0.35,
      shadowRadius: 24,
      elevation: 9,
    },
    canvas: {
      flex: 1,
      borderRadius: radius.lg,
      overflow: "hidden",
      borderWidth: 1,
      borderColor: config.borderColor,
      backgroundColor: "#fff",
    },
    designPage: {
      width: 1123,
      height: 794,
      backgroundColor: "#fff",
      overflow: "hidden",
      transformOrigin: "top left",
    },
    gridLineVertical: {
      position: "absolute",
      top: 0,
      bottom: 0,
      width: 1,
      backgroundColor: "rgba(30,58,138,.14)",
    },
    gridLineHorizontal: {
      position: "absolute",
      left: 0,
      right: 0,
      height: 1,
      backgroundColor: "rgba(30,58,138,.14)",
    },
    inspectorShell: {
      backgroundColor: colors.background,
      width: landscape ? Math.min(390, width * 0.4) : undefined,
      maxHeight: landscape ? undefined : height * 0.38,
      borderTopLeftRadius: landscape ? radius.xl : radius.xl,
      borderTopRightRadius: landscape ? 0 : radius.xl,
      overflow: "hidden",
    },
    rail: {
      flexDirection: "row",
      padding: spacing.sm,
      gap: spacing.xs,
      borderBottomWidth: 1,
      borderColor: colors.border,
    },
    railItem: {
      flex: 1,
      alignItems: "center",
      gap: 3,
      paddingVertical: spacing.xs,
      borderRadius: radius.md,
    },
    railItemOn: { backgroundColor: colors.primarySoft },
    railText: {
      ...typography.caption,
      color: colors.textMuted,
      fontWeight: "700",
    },
    railTextOn: { color: colors.primary },
    form: { padding: spacing.lg, paddingBottom: spacing["3xl"] },
    eyebrow: {
      ...typography.caption,
      color: colors.textMuted,
      textTransform: "uppercase",
      fontWeight: "700",
      letterSpacing: 1,
      marginTop: spacing.sm,
      marginBottom: spacing.sm,
    },
    sourceCard: { flexDirection: "row", gap: spacing.sm },
    sourceButton: {
      flex: 1,
      minHeight: 82,
      padding: spacing.md,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: radius.md,
      justifyContent: "space-between",
    },
    sourceButtonOn: {
      borderColor: colors.primary,
      backgroundColor: colors.primarySoft,
    },
    sourceTitle: { ...typography.bodyStrong, color: colors.text },
    sourceCopy: { ...typography.caption, color: colors.textMuted },
    preset: {
      width: 92,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: radius.md,
      padding: spacing.sm,
      gap: spacing.xs,
    },
    presetOn: {
      borderColor: colors.primary,
      backgroundColor: colors.primarySoft,
    },
    presetText: {
      ...typography.caption,
      color: colors.textMuted,
      fontWeight: "700",
    },
    layer: {
      flexDirection: "row",
      alignItems: "center",
      gap: spacing.sm,
      paddingVertical: spacing.sm,
      borderBottomWidth: 1,
      borderColor: colors.border,
    },
    layerIcon: {
      width: 34,
      height: 34,
      borderRadius: 17,
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: colors.surfaceMuted,
    },
    layerName: { ...typography.bodyStrong, color: colors.text, flex: 1 },
    layerState: {
      ...typography.caption,
      color: colors.primary,
      fontWeight: "700",
    },
    overlay: {
      position: "absolute",
      alignItems: "center",
      justifyContent: "center",
    },
    textOverlay: {
      width: 808,
      minHeight: 48,
      marginLeft: -404,
      marginTop: -24,
    },
    signatureOverlay: {
      width: 220,
      height: 76,
      marginLeft: -110,
      marginTop: -38,
    },
    qrOverlay: { width: 112, height: 112, marginLeft: -56, marginTop: -56 },
    overlayOn: {
      borderRadius: 6,
      borderWidth: 2,
      borderColor: colors.primary,
      backgroundColor: "rgba(255,255,255,.68)",
    },
    overlayText: {
      color: "#111827",
      lineHeight: 43,
      textAlign: "center",
      textShadowColor: "#fff",
      textShadowRadius: 2,
    },
    helper: {
      ...typography.caption,
      color: colors.textMuted,
      lineHeight: 18,
      marginTop: spacing.md,
    },
    qr: {
      width: 112,
      height: 112,
      borderRadius: 8,
      padding: 6,
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: "#fff",
    },
    printBackdrop: {
      flex: 1,
      backgroundColor: "#0B1220",
      paddingVertical: spacing.lg,
      paddingHorizontal: spacing.sm,
      justifyContent: "center",
    },
    printHeader: {
      flexDirection: "row",
      justifyContent: "space-between",
      alignItems: "center",
      marginBottom: spacing.md,
    },
    printTitle: { ...typography.sectionTitle, color: "#fff" },
    printMeta: { ...typography.caption, color: "#9FB0C9" },
    printPage: {
      width: 1123,
      height: 794,
      backgroundColor: "#fff",
      overflow: "hidden",
      borderRadius: radius.sm,
      borderWidth: 1,
      borderColor: "#fff",
    },
  });
  const fontFamily =
    config.fontFamily === "serif"
      ? "serif"
      : config.fontFamily === "mono"
        ? "monospace"
        : undefined;
  const renderOverlay = (
    layer: Layer,
    content: React.ReactNode,
    readOnly = false,
    contentScale = 1,
  ) => {
    if (!shown(layer)) return null;
    const [xKey, yKey] = positionKeys[layer];
    const overlayType =
      layer === "qr"
        ? styles.qrOverlay
        : layer === "signature"
          ? styles.signatureOverlay
          : styles.textOverlay;
    return (
      <TouchableOpacity
        key={layer}
        disabled={readOnly}
        style={[
          styles.overlay,
          overlayType,
          !readOnly && selectedLayer === layer && styles.overlayOn,
          { transform: [{ scale: contentScale }] },
          { left: `${Number(config[xKey])}%`, top: `${Number(config[yKey])}%` },
        ]}
        onPress={() => setSelectedLayer(layer)}
      >
        {content}
      </TouchableOpacity>
    );
  };
  const renderTextOverlay = (
    layer: "recipient" | "title" | "date" | "time",
    value: string,
    readOnly = false,
    contentScale = 1,
  ) =>
    renderOverlay(
      layer,
      <Text
        style={[
          styles.overlayText,
          {
            fontFamily,
            fontSize:
              layer === "recipient"
                ? config.recipientNameFontSize
                : config.eventInfoFontSize,
            fontWeight: layer === "recipient" ? "700" : "600",
          },
        ]}
      >
        {value}
      </Text>,
      readOnly,
      contentScale,
    );
  const renderStarter = () => (
    <>
      <View
        style={{
          position: "absolute",
          inset: 0,
          backgroundColor: config.backgroundEnd,
          opacity: 0.25,
        }}
      />
      <Text
        style={{
          color: config.accentColor,
          fontSize: 10,
          fontWeight: "800",
          letterSpacing: 2,
          textAlign: "center",
          marginTop: "7%",
        }}
      >
        VERITRACK CERTIFICATE
      </Text>
      <Text
        style={{
          color: "#0F172A",
          fontSize: 22,
          fontWeight: "800",
          textAlign: "center",
          marginTop: "4%",
        }}
      >
        {config.title}
      </Text>
      <Text
        style={{
          color: "#475569",
          fontSize: 10,
          textAlign: "center",
          marginTop: "3%",
          paddingHorizontal: 34,
        }}
      >
        {config.subtitle}
      </Text>
      <Text
        style={{
          color: "#64748B",
          fontSize: 9,
          textAlign: "center",
          marginTop: "8%",
        }}
      >
        PRESENTED TO
      </Text>
      <Text
        style={{
          color: "#0F172A",
          fontSize: 21,
          fontWeight: "800",
          textAlign: "center",
          marginTop: "2%",
        }}
      >
        {sample.name}
      </Text>
      <Text
        style={{
          color: "#334155",
          fontSize: 10,
          textAlign: "center",
          paddingHorizontal: 42,
          marginTop: "5%",
        }}
      >
        {applyCertificateTemplatePlaceholders(config.awardLine, {
          eventTitle: sample.title,
          eventDate: sample.date,
        })}
      </Text>
      <View style={{ position: "absolute", left: "8%", bottom: "9%" }}>
        <Text style={{ color: "#64748B", fontSize: 8 }}>
          {config.issuedByLabel}
        </Text>
        <Text style={{ color: "#0F172A", fontSize: 10, fontWeight: "700" }}>
          {config.issuedByName || event?.organizerName || "Event organizer"}
        </Text>
      </View>
      <View
        style={{
          position: "absolute",
          right: "8%",
          bottom: "8%",
          alignItems: "center",
        }}
      >
        <View style={styles.qr}>
          <MaterialCommunityIcons
            name="qrcode"
            size={34}
            color={config.accentColor}
          />
        </View>
        <Text style={{ color: "#64748B", fontSize: 7, marginTop: 3 }}>
          {config.verificationLabel}
        </Text>
      </View>
    </>
  );
  const designPanel = (
    <>
      <Text style={styles.eyebrow}>Start with</Text>
      <View style={styles.sourceCard}>
        <TouchableOpacity
          style={[
            styles.sourceButton,
            source === "starter" && styles.sourceButtonOn,
          ]}
          onPress={() => setSource("starter")}
        >
          <MaterialCommunityIcons
            name="palette-outline"
            size={22}
            color={colors.primary}
          />
          <Text style={styles.sourceTitle}>Starter design</Text>
          <Text style={styles.sourceCopy}>Use a ready-made layout</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[
            styles.sourceButton,
            source === "upload" && styles.sourceButtonOn,
          ]}
          onPress={() => setSource("upload")}
        >
          <MaterialCommunityIcons
            name="image-outline"
            size={22}
            color={colors.primary}
          />
          <Text style={styles.sourceTitle}>Your image</Text>
          <Text style={styles.sourceCopy}>Place fields on a template</Text>
        </TouchableOpacity>
      </View>
      {source === "starter" ? (
        <>
          <Text style={styles.eyebrow}>Choose a style</Text>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={{ gap: spacing.sm }}
          >
            {PRESETS.map((item) => (
              <TouchableOpacity
                key={item.value}
                style={[
                  styles.preset,
                  template === item.value && styles.presetOn,
                ]}
                onPress={() => selectPreset(item.value)}
              >
                <MaterialCommunityIcons
                  name={item.icon as any}
                  size={20}
                  color={
                    template === item.value ? colors.primary : colors.textMuted
                  }
                />
                <Text
                  style={[
                    styles.presetText,
                    template === item.value && { color: colors.primary },
                  ]}
                >
                  {item.label}
                </Text>
              </TouchableOpacity>
            ))}
          </ScrollView>
          <TextField
            label="Certificate heading"
            value={config.title}
            onChangeText={(value) => change("title", value)}
          />
          <TextField
            label="Recognition message"
            value={config.awardLine}
            hint="Use {eventTitle} and {eventDate}."
            onChangeText={(value) => change("awardLine", value)}
            multiline
          />
        </>
      ) : (
        <>
          <Text style={styles.eyebrow}>Background image</Text>
          <CustomButton
            title={
              config.backgroundImageUrl
                ? "Replace certificate image"
                : "Choose certificate image"
            }
            variant="secondary"
            onPress={() => void chooseImage("background")}
          />
          <Text style={styles.helper}>
            Use a landscape image. Select any visible field, then drag it
            directly over the matching blank area.
          </Text>
        </>
      )}
    </>
  );
  const layerPanel = (
    <>
      <Text style={styles.eyebrow}>Certificate layers</Text>
      {LAYERS.map((item) => (
        <TouchableOpacity
          key={item.key}
          style={styles.layer}
          onPress={() => setSelectedLayer(item.key)}
        >
          <View style={styles.layerIcon}>
            <MaterialCommunityIcons
              name={
                item.key === "qr"
                  ? "qrcode"
                  : item.key === "signature"
                    ? "draw-pen"
                    : "format-text"
              }
              size={17}
              color={
                selectedLayer === item.key ? colors.primary : colors.textMuted
              }
            />
          </View>
          <Text style={styles.layerName}>{item.title}</Text>
          {item.optional ? (
            <TouchableOpacity
              onPress={() =>
                change(visibilityKeys[item.key]!, !shown(item.key))
              }
            >
              <Text style={styles.layerState}>
                {shown(item.key) ? "Visible" : "Add"}
              </Text>
            </TouchableOpacity>
          ) : (
            <Text style={styles.layerState}>Required</Text>
          )}
        </TouchableOpacity>
      ))}
      <Text style={styles.helper}>
        For an image template, tap a text layer on the canvas to select it,
        then drag it into place. Optional layers can be removed and added back
        here.
      </Text>
    </>
  );
  const detailsPanel = (
    <>
      <Text style={styles.eyebrow}>Text appearance</Text>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={{ gap: spacing.sm }}
      >
        <TouchableOpacity
          style={[
            styles.preset,
            config.fontFamily === "sans" && styles.presetOn,
          ]}
          onPress={() => change("fontFamily", "sans")}
        >
          <Text
            style={[
              styles.presetText,
              config.fontFamily === "sans" && { color: colors.primary },
            ]}
          >
            Sans
          </Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[
            styles.preset,
            config.fontFamily === "serif" && styles.presetOn,
          ]}
          onPress={() => change("fontFamily", "serif")}
        >
          <Text
            style={[
              styles.presetText,
              { fontFamily: "serif" },
              config.fontFamily === "serif" && { color: colors.primary },
            ]}
          >
            Serif
          </Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[
            styles.preset,
            config.fontFamily === "mono" && styles.presetOn,
          ]}
          onPress={() => change("fontFamily", "mono")}
        >
          <Text
            style={[
              styles.presetText,
              { fontFamily: "monospace" },
              config.fontFamily === "mono" && { color: colors.primary },
            ]}
          >
            Mono
          </Text>
        </TouchableOpacity>
      </ScrollView>
      <TextField
                label="Recipient font size"
                hint="10 to 72"
                value={String(config.recipientNameFontSize)}
                keyboardType="number-pad"
                onChangeText={(value) =>
                  change("recipientNameFontSize", Number(value) || 10)
                }
      />
      <TextField
                label="Event information font size"
                hint="10 to 72"
                value={String(config.eventInfoFontSize)}
                keyboardType="number-pad"
                onChangeText={(value) =>
                  change("eventInfoFontSize", Number(value) || 10)
                }
      />
      <Text style={styles.helper}>
        Font choices apply to text fields on the image canvas. Sizes use the
        certificate's true 1123 × 794 design scale.
      </Text>
      <Text style={styles.eyebrow}>Signature</Text>
      <CustomButton
        title={
          config.signatureImageUrl
            ? "Replace signature image"
            : "Add signature image"
        }
        variant="secondary"
        onPress={() => void chooseImage("signature")}
      />
      <Text style={styles.eyebrow}>Signer and verification</Text>
      <TextField
        label="Signature label"
        value={config.issuedByLabel}
        onChangeText={(value) => change("issuedByLabel", value)}
      />
      <TextField
        label="Signer name"
        hint="For example: Maria Santos, Event Director"
        value={config.issuedByName}
        onChangeText={(value) => change("issuedByName", value)}
      />
      <TextField
        label="QR label"
        value={config.verificationLabel}
        onChangeText={(value) => change("verificationLabel", value)}
      />
      <TextField
        label="Accent color"
        value={config.accentColor}
        onChangeText={(value) => change("accentColor", value)}
        autoCapitalize="characters"
      />
      <Text style={styles.helper}>
        Every generated QR links to a public web verification page, so it works
        with a phone’s standard camera app.
      </Text>
    </>
  );
  if (!hasAccess) return null;
  if (loading)
    return (
      <View
        style={{
          flex: 1,
          backgroundColor: "#101827",
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <ActivityIndicator color="#fff" />
      </View>
    );
  if (!event)
    return (
      <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
        <Text>Event not found.</Text>
      </View>
    );
  const activePanel =
    inspector === "design"
      ? designPanel
      : inspector === "layers"
        ? layerPanel
        : detailsPanel;
  // 0% is a true "fit page" view: it accounts for the short height of a
  // landscape phone as well as the width of a portrait phone.
  const printViewportWidth = width - spacing.sm * 2;
  const printFitScale = Math.max(
    0.25,
    Math.min(0.98, ((height - 210) * RATIO) / printViewportWidth),
  );
  const printContentScale = 1 + (printZoom / 100) * 0.5;
  const printPageWidth = printViewportWidth * printFitScale;
  const uploadedCanvasContent = (readOnly = false, contentScale = 1) => (
    <>
      {config.backgroundImageUrl ? (
        <Image
          source={{ uri: config.backgroundImageUrl }}
          style={StyleSheet.absoluteFill}
          resizeMode="cover"
        />
      ) : null}
      {!readOnly &&
        Array.from({ length: 9 }, (_, index) => (
          <View
            key={`v-${index}`}
            pointerEvents="none"
            style={[styles.gridLineVertical, { left: `${(index + 1) * 10}%` }]}
          />
        ))}
      {!readOnly &&
        Array.from({ length: 9 }, (_, index) => (
          <View
            key={`h-${index}`}
            pointerEvents="none"
            style={[styles.gridLineHorizontal, { top: `${(index + 1) * 10}%` }]}
          />
        ))}
      {renderTextOverlay("recipient", sample.name, readOnly, contentScale)}
      {renderTextOverlay("title", sample.title, readOnly, contentScale)}
      {renderTextOverlay("date", sample.date, readOnly, contentScale)}
      {renderTextOverlay("time", sample.time, readOnly, contentScale)}
      {renderOverlay(
        "signature",
        config.signatureImageUrl ? (
          <Image
            source={{ uri: config.signatureImageUrl }}
            style={{ width: 220, height: 76 }}
            resizeMode="contain"
          />
        ) : (
          <Text style={{ color: "#475569", fontSize: 16, fontWeight: "700" }}>
            Signature
          </Text>
        ),
        readOnly,
        contentScale,
      )}
      {renderOverlay(
        "qr",
        <View style={styles.qr}>
          <MaterialCommunityIcons
            name="qrcode"
            size={92}
            color={config.accentColor}
          />
        </View>,
        readOnly,
        contentScale,
      )}
    </>
  );
  const renderPdfPreview = (interactive = false) =>
    previewDocument ? (
      React.createElement("iframe", {
        key: "certificate-preview",
        title: "Certificate preview",
        srcDoc: previewDocument,
        style: {
          width: "100%",
          height: "100%",
          border: "none",
          backgroundColor: "transparent",
          pointerEvents: interactive ? "auto" : "none",
        },
      })
    ) : (
      <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
        <ActivityIndicator color={colors.primary} />
      </View>
    );
  const printPageWidthAtZoom = printPageWidth * printContentScale;
  const printPage = (
    <View
      style={{
        width: printPageWidthAtZoom,
        height: printPageWidthAtZoom / RATIO,
        overflow: "hidden",
      }}
    >
      {source === "upload" ? (
        <View
          style={[
            styles.designPage,
            { transform: [{ scale: printPageWidthAtZoom / 1123 }] },
          ]}
        >
          {uploadedCanvasContent(true)}
        </View>
      ) : (
        renderPdfPreview(false)
      )}
    </View>
  );
  const canvasPage = renderPdfPreview(false);
  return (
    <SafeAreaView style={styles.root}>
      <View style={styles.header}>
        <TouchableOpacity
          style={styles.headerIcon}
          onPress={() => navigation.goBack()}
        >
          <MaterialCommunityIcons name="arrow-left" size={20} color="#fff" />
        </TouchableOpacity>
        <View style={{ flex: 1 }}>
          <Text style={styles.headerTitle}>Certificate studio</Text>
          <Text style={styles.headerMeta} numberOfLines={1}>
            {event.title}
          </Text>
        </View>
        <TouchableOpacity
          style={styles.headerIcon}
          onPress={() => setPrintPreviewOpen(true)}
        >
          <MaterialCommunityIcons name="printer-eye" size={20} color="#fff" />
        </TouchableOpacity>
        <CustomButton
          title="Save"
          onPress={save}
          loading={saving}
          disabled={!canEdit || uploading}
          style={styles.save}
        />
      </View>
      <View style={styles.workspace}>
        <View style={styles.stage}>
          <Text style={styles.stageLabel}>
            LIVE CANVAS ·{" "}
            {source === "upload" ? "1123 × 794 LANDSCAPE" : "STARTER DESIGN"}
          </Text>
          {source === "upload" && selectedLayer !== "recipient" && shown(selectedLayer) ? (
            <TouchableOpacity
              accessibilityLabel={`Remove ${selectedLayer} layer`}
              style={styles.canvasLayerAction}
              onPress={removeSelectedLayer}
            >
              <MaterialCommunityIcons
                name="trash-can-outline"
                size={16}
                color="#fff"
              />
              <Text style={styles.canvasLayerActionText}>Remove selected</Text>
            </TouchableOpacity>
          ) : null}
          <View style={styles.canvasShadow}>
            <View
              style={styles.canvas}
              {...(source === "upload" ? pan.panHandlers : {})}
              onLayout={(e) => {
                stageSize.current = e.nativeEvent.layout;
                setCanvasWidth(e.nativeEvent.layout.width);
              }}
            >
              {source === "upload" ? (
                <View
                  style={[
                    styles.designPage,
                    { transform: [{ scale: Math.max(canvasWidth / 1123, 0.01) }] },
                  ]}
                >
                  {uploadedCanvasContent(false)}
                </View>
              ) : canvasPage}
            </View>
          </View>
        </View>
        <View style={styles.inspectorShell}>
          <View style={styles.rail}>
            {(
              [
                { key: "design", icon: "palette-outline", label: "Design" },
                { key: "layers", icon: "layers-outline", label: "Layers" },
                { key: "details", icon: "tune-variant", label: "Details" },
              ] as Array<{ key: Inspector; icon: string; label: string }>
            ).map((item) => (
              <TouchableOpacity
                key={item.key}
                style={[
                  styles.railItem,
                  inspector === item.key && styles.railItemOn,
                ]}
                onPress={() => setInspector(item.key)}
              >
                <MaterialCommunityIcons
                  name={item.icon as any}
                  size={19}
                  color={
                    inspector === item.key ? colors.primary : colors.textMuted
                  }
                />
                <Text
                  style={[
                    styles.railText,
                    inspector === item.key && styles.railTextOn,
                  ]}
                >
                  {item.label}
                </Text>
              </TouchableOpacity>
            ))}
          </View>
          <ScrollView
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={styles.form}
          >
            {activePanel}
          </ScrollView>
        </View>
      </View>
      <Modal
        visible={printPreviewOpen}
        animationType="slide"
        onRequestClose={() => setPrintPreviewOpen(false)}
      >
        <SafeAreaView style={styles.printBackdrop}>
          <View style={styles.printHeader}>
            <View>
              <Text style={styles.printTitle}>Print preview</Text>
              <Text style={styles.printMeta}>
                A4 landscape · 1 page · 1123 × 794
              </Text>
            </View>
            <TouchableOpacity
              style={styles.headerIcon}
              onPress={() => setPrintPreviewOpen(false)}
            >
              <MaterialCommunityIcons name="close" size={20} color="#fff" />
            </TouchableOpacity>
          </View>
          <View
            style={{
              flexDirection: "row",
              alignItems: "center",
              justifyContent: "center",
              gap: spacing.md,
              marginBottom: spacing.md,
            }}
          >
            <TouchableOpacity
              style={styles.headerIcon}
              disabled={printZoom <= -150}
              onPress={() => setPrintZoom((value) => Math.max(-150, value - 10))}
            >
              <MaterialCommunityIcons name="minus" size={20} color="#fff" />
            </TouchableOpacity>
            <Text
              style={{
                color: "#fff",
                fontWeight: "700",
                minWidth: 48,
                textAlign: "center",
              }}
            >
              {printZoom}%
            </Text>
            <TouchableOpacity
              style={styles.headerIcon}
              disabled={printZoom >= 100}
              onPress={() => setPrintZoom((value) => Math.min(100, value + 10))}
            >
              <MaterialCommunityIcons name="plus" size={20} color="#fff" />
            </TouchableOpacity>
          </View>
          <View
            style={{ flex: 1, alignItems: "center", justifyContent: "center" }}
          >
            {printPage}
          </View>
          <Text style={styles.printMeta}>
            Use − to zoom out until the full certificate fits in the preview,
            or + to inspect details.
          </Text>
        </SafeAreaView>
      </Modal>
    </SafeAreaView>
  );
};

export default CertificateTemplateEditorScreen;
