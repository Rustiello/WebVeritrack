import React, { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { CameraView, useCameraPermissions, BarcodeScanningResult } from 'expo-camera';
import * as ImagePicker from 'expo-image-picker';
import jsQR from 'jsqr';
import { useNavigation, useRoute } from '@react-navigation/native';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';

import { useAuth } from '../../context/AuthContext';
import { useAppTheme } from '../../context/ThemeContext';
import { Attendance, Event } from '../../models/types';
import { addAttendance, hasAttended } from '../../services/attendanceService';
import { uploadAttendanceProofImage } from '../../services/attendanceProofService';
import { parseDynamicQrValue, isDynamicQrValueValid } from '../../services/dynamicQrService';
import { getEvent } from '../../services/eventService';
import { grantEvaluationAccess } from '../../services/evaluationAccessService';
import { runSafely } from '../../utils/errorHandling';
import {
  getCurrentPositionWithFallback,
  LOCATION_SERVICES_DISABLED_ERROR,
  LOCATION_TIMEOUT_ERROR,
} from '../../utils/location';

const toRad = (x: number) => (x * Math.PI) / 180;
const haversineDistance = (
  coords1: { latitude: number; longitude: number },
  coords2: { latitude: number; longitude: number }
) => {
  const earthRadius = 6371e3;
  const lat1 = toRad(coords1.latitude);
  const lat2 = toRad(coords2.latitude);
  const dLat = toRad(coords2.latitude - coords1.latitude);
  const dLng = toRad(coords2.longitude - coords1.longitude);

  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return earthRadius * c;
};

const getUserPositionWithTimeout = async () =>
  getCurrentPositionWithFallback();

const QRScannerScreen: React.FC = () => {
  const { colors, radius, spacing, typography, mode } = useAppTheme();
  const { userProfile } = useAuth();
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const {
    eventId,
    scanPurpose = 'attendance',
    evaluationTargetId,
  } = route.params;

  const [cameraPermission, requestCameraPermission] = useCameraPermissions();
  const [locationPermission, setLocationPermission] = useState<{ granted: boolean; canAskAgain: boolean } | null>(null);
  const [scanned, setScanned] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [event, setEvent] = useState<Event | null>(null);
  const scanInFlightRef = useRef(false);
  const [permissionsReady, setPermissionsReady] = useState(false);

  const styles = StyleSheet.create({
    container: { flex: 1, backgroundColor: '#000' },
    overlay: {
      flex: 1,
      backgroundColor: mode === 'dark' ? colors.overlay : 'rgba(15,23,42,0.38)',
      paddingHorizontal: spacing.lg,
      paddingVertical: spacing['3xl'],
      justifyContent: 'center',
    },
    topBar: {
      position: 'absolute',
      top: spacing['3xl'],
      left: spacing.lg,
      right: spacing.lg,
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
    },
    iconButton: {
      width: 44,
      height: 44,
      borderRadius: radius.md,
      backgroundColor: 'rgba(255,255,255,0.14)',
      alignItems: 'center',
      justifyContent: 'center',
    },
    centerContent: { alignItems: 'center', justifyContent: 'center', gap: spacing.md },
    title: { ...typography.title, color: '#fff', textAlign: 'center' },
    subtitle: { ...typography.body, color: 'rgba(255,255,255,0.84)', textAlign: 'center' },
    scanFrame: {
      width: 250,
      height: 250,
      borderRadius: radius.xl,
      borderWidth: 2,
      borderColor: '#fff',
      backgroundColor: 'rgba(255,255,255,0.06)',
      alignItems: 'center',
      justifyContent: 'center',
    },
    modeCard: {
      position: 'absolute',
      bottom: spacing['3xl'],
      left: spacing.lg,
      right: spacing.lg,
      backgroundColor: 'rgba(15,23,42,0.74)',
      borderRadius: radius.xl,
      padding: spacing.lg,
      gap: spacing.md,
    },
    switchRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.md },
    switchTitle: { ...typography.bodyStrong, color: '#fff' },
    switchText: { ...typography.caption, color: 'rgba(255,255,255,0.72)', flex: 1 },
    permissionState: {
      flex: 1,
      backgroundColor: colors.background,
      alignItems: 'center',
      justifyContent: 'center',
      paddingHorizontal: spacing.xl,
      gap: spacing.md,
    },
    permissionTitle: { ...typography.sectionTitle },
    permissionText: { ...typography.body, textAlign: 'center' },
    closeButton: {
      marginTop: spacing.sm,
      backgroundColor: colors.primary,
      borderRadius: radius.md,
      paddingHorizontal: spacing.xl,
      paddingVertical: spacing.md,
    },
    closeButtonText: { ...typography.label, color: '#fff' },
    secondaryButton: {
      marginTop: spacing.sm,
      backgroundColor: colors.surface,
      borderRadius: radius.md,
      paddingHorizontal: spacing.xl,
      paddingVertical: spacing.md,
      borderWidth: 1,
      borderColor: colors.border,
    },
    secondaryButtonText: { ...typography.label, color: colors.text },
  });

  useEffect(() => {
    const syncScannerData = async () => {
      setPermissionsReady(false);

      const liveEvent = await getEvent(eventId).catch(() => null);
      setEvent(liveEvent);
      setPermissionsReady(true);
    };

    void runSafely(syncScannerData, 'qr-scanner-prepare');
  }, [eventId]);

  const ensureScannerPermissions = async () => {
    const currentCameraPermission = cameraPermission ?? (await requestCameraPermission());
    let hasCameraPermission = currentCameraPermission.granted;

    if (!hasCameraPermission && currentCameraPermission.canAskAgain) {
      const updatedCameraPermission = await requestCameraPermission();
      hasCameraPermission = updatedCameraPermission.granted;
    }

    if (!hasCameraPermission) {
      setLocationPermission({ granted: false, canAskAgain: true });
      return;
    }

    try {
      await getCurrentPositionWithFallback(undefined, 8_000);
      setLocationPermission({ granted: true, canAskAgain: true });
    } catch {
      setLocationPermission({ granted: false, canAskAgain: true });
    }
  };

  useEffect(() => {
    if (!permissionsReady) {
      return;
    }

    void runSafely(ensureScannerPermissions, 'qr-scanner-permissions');
  }, [cameraPermission, permissionsReady]);

  const isSpeakerEvaluationScan = scanPurpose === 'speakerEvaluation';
  const evaluationLabel = event?.evaluationConfig?.evaluationForms?.find(
    (form) => form.id === evaluationTargetId
  )?.title;
  const scannerTitle = isSpeakerEvaluationScan
    ? `Scan ${evaluationLabel ?? 'evaluation'} QR code`
    : 'Scan attendance QR code';
  const scannerSubtitle = isSpeakerEvaluationScan
    ? `Scan the QR code for ${evaluationLabel ?? 'this evaluation'} to open its required form.`
    : 'Scan the seminar QR code while you are inside the venue geofence to record your attendance.';
  const permissionMessage = isSpeakerEvaluationScan
    ? 'Camera and location access are needed to validate the speaker evaluation QR code.'
    : 'Camera and location access are needed to validate seminar attendance.';

  const closeScanner = () => {
    if (navigation.canGoBack()) {
      navigation.goBack();
      return;
    }

    navigation.reset({ index: 0, routes: [{ name: 'AttendeeTabs' }] });
  };

  const handleUploadQrImage = async () => {
    try {
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        quality: 1,
      });

      if (result.canceled || !result.assets?.[0]?.uri) {
        return;
      }

      const image = new window.Image();
      image.crossOrigin = 'anonymous';
      await new Promise<void>((resolve, reject) => {
        image.onload = () => resolve();
        image.onerror = () => reject(new Error('Could not load the selected QR image.'));
        image.src = result.assets[0].uri;
      });

      const canvas = document.createElement('canvas');
      canvas.width = image.naturalWidth || image.width;
      canvas.height = image.naturalHeight || image.height;
      const context = canvas.getContext('2d');
      if (!context) {
        Alert.alert('Scan failed', 'Canvas decoding is unavailable in this browser.');
        return;
      }
      context.drawImage(image, 0, 0, canvas.width, canvas.height);
      const imageData = context.getImageData(0, 0, canvas.width, canvas.height);
      const decoded = jsQR(imageData.data, imageData.width, imageData.height);

      if (!decoded?.data) {
        Alert.alert('No QR found', 'We could not detect a QR code in that image.');
        return;
      }

      await handleBarCodeScanned({ data: decoded.data } as BarcodeScanningResult);
    } catch (error) {
      console.error('QR image scan failed:', error);
      Alert.alert('Scan failed', 'Could not read the QR code from that image.');
    }
  };

  const persistAttendance = async (
    records: Array<{ attendance: Omit<Attendance, 'id'>; photoUri?: string }>
  ) => {
    for (const record of records) {
      let photoProofUrl = record.attendance.photoProofUrl;
      if (record.photoUri) {
        photoProofUrl = await uploadAttendanceProofImage(
          record.attendance.eventId,
          record.attendance.userId,
          record.photoUri,
          record.attendance.checkpointId
        );
      }

      await addAttendance({
        ...record.attendance,
        photoProofUrl,
        syncStatus: 'synced',
      });
    }
  };

  const handleBarCodeScanned = async ({ data }: BarcodeScanningResult) => {
    if (scanInFlightRef.current) {
      return;
    }

    let handedOffToEvaluation = false;
    let scanValidationFailed = false;
    scanInFlightRef.current = true;
    setScanned(true);
    setSubmitting(true);

    const success = await runSafely(
      async () => {
        const latestEvent = (await getEvent(eventId).catch(() => null)) ?? event;
        if (!userProfile?.uid || !latestEvent) {
          throw new Error('Unable to load the event details for validation.');
        }

        setEvent(latestEvent);

        const parsedQr = parseDynamicQrValue(data);
        const evaluationScopePrefix = 'evaluation:';
        const scannedEvaluationTargetId = parsedQr?.checkpointId?.startsWith(evaluationScopePrefix)
          ? parsedQr.checkpointId.slice(evaluationScopePrefix.length)
          : null;
        const isEvaluationScan = scannedEvaluationTargetId !== null;
        const scannedEvaluation = scannedEvaluationTargetId
          ? latestEvent.evaluationConfig?.evaluationForms?.find((form) => form.id === scannedEvaluationTargetId) ?? null
          : null;

        if (isSpeakerEvaluationScan && !isEvaluationScan) {
          throw new Error(`Please scan the QR code for ${evaluationLabel ?? 'the selected evaluation'}, not an attendance QR code.`);
        }

        if (isSpeakerEvaluationScan && evaluationTargetId && evaluationTargetId !== scannedEvaluation?.id) {
          throw new Error(`This QR code belongs to a different evaluation. Please scan the QR code for ${evaluationLabel ?? 'the selected evaluation'}.`);
        }

        if (!isDynamicQrValueValid({
          eventId,
          checkpointId: isEvaluationScan ? parsedQr?.checkpointId : parsedQr?.checkpointId,
          makeUp: false,
          seed: latestEvent.qrCodeData,
          scannedValue: data,
        })) {
          throw new Error('This QR code is invalid for the selected event.');
        }

        if (latestEvent.status !== 'live') {
          throw new Error(
            isEvaluationScan
              ? 'This event must be live before this evaluation QR can be scanned.'
              : 'This event must be live before attendance can be scanned.'
          );
        }

        if (isEvaluationScan && !scannedEvaluation) {
          throw new Error('This evaluation QR is no longer available for this event.');
        }

        const now = new Date();

        if (
          scannedEvaluation
          && (latestEvent.evaluationConfig?.certificateEvaluationTiming === 'perSpeaker'
            || latestEvent.evaluationConfig?.certificateEvaluationTiming === 'both')
          && scannedEvaluation.qrActiveAt
          && new Date(scannedEvaluation.qrActiveAt) > now
        ) {
          throw new Error('This evaluation QR is not active yet. Please wait for the scheduled time.');
        }

        if (!isEvaluationScan) {
          const alreadyAttended = await hasAttended(userProfile.uid, eventId);
          if (alreadyAttended) {
            throw new Error('You have already checked in for this event.');
          }
        }

        if (
          !latestEvent.location
          || !Number.isFinite(latestEvent.location.latitude)
          || !Number.isFinite(latestEvent.location.longitude)
          || !Number.isFinite(latestEvent.allowedRadius)
          || latestEvent.allowedRadius <= 0
        ) {
          throw new Error('This event does not have a valid venue location configured for QR verification.');
        }

        const location = await getUserPositionWithTimeout();
        const distance = haversineDistance(
          { latitude: location.coords.latitude, longitude: location.coords.longitude },
          { latitude: latestEvent.location.latitude, longitude: latestEvent.location.longitude }
        );

        if (distance > latestEvent.allowedRadius) {
          if (!isEvaluationScan && latestEvent.remoteAttendanceForm?.enabled) {
            navigation.navigate('RemoteAttendance', {
              eventId,
              qrValue: data,
            });
            return true;
          }

          const roundedDistance = Math.round(distance);
          const roundedRadius = Math.round(latestEvent.allowedRadius);
          throw new Error(
            isEvaluationScan
              ? `You must be within ${roundedRadius}m of ${latestEvent.venueName} to scan this evaluation QR (currently ~${roundedDistance}m away).`
              : `You are not at the correct location for this scan (~${roundedDistance}m away; allowed radius is ${roundedRadius}m).`
          );
        }

        if (scannedEvaluation) {
          handedOffToEvaluation = true;
          await grantEvaluationAccess({
            eventId,
            userId: userProfile.uid,
            targetType: 'evaluation',
            targetId: scannedEvaluation.id,
          });
          navigation.replace('EventEvaluation', {
            eventId,
            targetType: 'evaluation',
            targetId: scannedEvaluation.id,
            targetName: scannedEvaluation.title,
            scanVerified: true,
          });
          return true;
        }

        const attendance: Omit<Attendance, 'id'> = {
          eventId,
          userId: userProfile.uid,
          userName: userProfile.displayName,
          userEmail: userProfile.email,
          type: 'on-site',
          scannedAt: now,
          userLocation: { latitude: location.coords.latitude, longitude: location.coords.longitude },
          reviewStatus: 'approved',
          reviewedAt: now,
          reviewedBy: latestEvent.organizerId,
          reviewedByName: latestEvent.organizerName,
          isAnomaly: false,
          recordedByUid: userProfile.uid,
          recordedByName: userProfile.displayName,
          attendanceSource: 'self-scan',
          syncStatus: 'synced',
          deviceTimestamp: now,
        };

        await persistAttendance([{ attendance }]);

        navigation.replace('EventDetails', { eventId });
        return true;
      },
      'qr-scan-submit',
      (error) => {
        const message =
          error instanceof Error && error.message === LOCATION_TIMEOUT_ERROR
            ? 'We could not get your location in time. Please make sure location services are on, then try scanning again.'
            : error instanceof Error && error.message === LOCATION_SERVICES_DISABLED_ERROR
              ? 'Location services are turned off on this device. Turn them on in Settings, then try scanning again.'
            : error instanceof Error
              ? error.message
              : 'Please try again in a moment.';

        // Keep the scanner open so the attendee can correct a wrong QR scan.
        // It stays paused until they explicitly choose to try again, which
        // prevents the same code from being detected repeatedly behind the alert.
        scanValidationFailed = true;
        Alert.alert('Scan failed', message, [
          {
            text: 'Try again',
            onPress: () => {
              setScanned(false);
              scanInFlightRef.current = false;
            },
          },
        ], { cancelable: false });
      }
    );
    if (!handedOffToEvaluation) {
      setSubmitting(false);
    }
    if (!success) {
      if (!scanValidationFailed) {
        setScanned(false);
        scanInFlightRef.current = false;
      }
      return;
    }
    if (!handedOffToEvaluation) {
      scanInFlightRef.current = false;
    }
  };

  if (!cameraPermission || !permissionsReady || locationPermission === null) {
    return (
      <View style={styles.permissionState}>
        <ActivityIndicator size="large" color={colors.primary} />
        <Text style={styles.permissionText}>Preparing scanner permissions...</Text>
      </View>
    );
  }

  if (!cameraPermission.granted || !locationPermission.granted) {
    return (
      <View style={styles.permissionState}>
        <Text style={styles.permissionTitle}>Permissions required</Text>
        <Text style={styles.permissionText}>{permissionMessage}</Text>
        <TouchableOpacity style={styles.closeButton} onPress={() => void ensureScannerPermissions()}>
          <Text style={styles.closeButtonText}>Allow / Retry Access</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.secondaryButton} onPress={() => void handleUploadQrImage()}>
          <Text style={styles.secondaryButtonText}>Upload QR Image Instead</Text>
        </TouchableOpacity>
        <Text style={styles.permissionText}>
          If your browser blocked camera or location access, enable them in your browser&apos;s site settings next to the address bar, then click Retry.
        </Text>
        <TouchableOpacity style={styles.secondaryButton} onPress={closeScanner}>
          <Text style={styles.secondaryButtonText}>Go Back</Text>
        </TouchableOpacity>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <CameraView
        onBarcodeScanned={scanned ? undefined : handleBarCodeScanned}
        barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
        style={StyleSheet.absoluteFill}
      />

      <View style={styles.overlay}>
        <View style={styles.topBar}>
          <TouchableOpacity style={styles.iconButton} onPress={closeScanner}>
            <MaterialCommunityIcons name="arrow-left" size={22} color="#fff" />
          </TouchableOpacity>
          <TouchableOpacity style={styles.iconButton} onPress={() => void handleUploadQrImage()} accessibilityLabel="Upload QR image">
            <MaterialCommunityIcons name="image-outline" size={22} color="#fff" />
          </TouchableOpacity>
        </View>

        <View style={styles.centerContent}>
          <Text style={styles.title}>{scannerTitle}</Text>
          <Text style={styles.subtitle}>{scannerSubtitle}</Text>
          <View style={styles.scanFrame}>
            {submitting ? (
              <ActivityIndicator size="large" color="#fff" />
            ) : null}
          </View>
        </View>
      </View>
    </View>
  );
};

export default QRScannerScreen;
