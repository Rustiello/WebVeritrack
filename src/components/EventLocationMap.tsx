import React, { useMemo, useRef, useState } from 'react';
import {
  Image,
  LayoutChangeEvent,
  Platform,
  Pressable,
  StyleProp,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  ViewStyle,
} from 'react-native';

type Region = {
  latitude: number;
  longitude: number;
  latitudeDelta: number;
  longitudeDelta: number;
};

type WebMapProps = {
  style?: StyleProp<ViewStyle>;
  region?: Region;
  initialRegion?: Region;
  mapType?: 'standard' | 'satellite' | 'hybrid' | 'terrain';
  onPress?: (event: { nativeEvent: { coordinate: { latitude: number; longitude: number } } }) => void;
  onRegionChangeComplete?: (region: Region) => void;
};

const TILE_SIZE = 256;
const DEFAULT_ZOOM = 16;
const MIN_ZOOM = 11;
const MAX_ZOOM = 18;
const DEFAULT_LATITUDE = 14.5995;
const DEFAULT_LONGITUDE = 120.9842;

const clampLatitude = (latitude: number) => Math.min(85.05112878, Math.max(-85.05112878, latitude));
const clampLongitude = (longitude: number) => {
  if (!Number.isFinite(longitude)) {
    return DEFAULT_LONGITUDE;
  }
  return ((((longitude + 180) % 360) + 360) % 360) - 180;
};
const longitudeToTileX = (longitude: number, zoom: number) => ((clampLongitude(longitude) + 180) / 360) * (2 ** zoom);
const latitudeToTileY = (latitude: number, zoom: number) => {
  const radians = (clampLatitude(latitude) * Math.PI) / 180;
  return ((1 - Math.asinh(Math.tan(radians)) / Math.PI) / 2) * (2 ** zoom);
};
const tileXToLongitude = (tileX: number, zoom: number) => clampLongitude((tileX / (2 ** zoom)) * 360 - 180);
const tileYToLatitude = (tileY: number, zoom: number) => {
  const maxTileY = 2 ** zoom;
  const clampedTileY = Math.min(maxTileY - 0.0001, Math.max(0.0001, tileY));
  const radians = Math.atan(Math.sinh(Math.PI * (1 - (2 * clampedTileY) / maxTileY)));
  return clampLatitude((radians * 180) / Math.PI);
};

const getTileUrls = (
  x: number,
  y: number,
  zoom: number,
  mapType: WebMapProps['mapType']
): { primary: string; fallback: string } => {
  if (mapType === 'satellite' || mapType === 'hybrid') {
    return {
      primary: `https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/${zoom}/${y}/${x}`,
      fallback: `https://a.basemaps.cartocdn.com/rastertiles/voyager/${zoom}/${x}/${y}.png`,
    };
  }

  return {
    primary: `https://tile.openstreetmap.org/${zoom}/${x}/${y}.png`,
    fallback: `https://a.basemaps.cartocdn.com/rastertiles/voyager/${zoom}/${x}/${y}.png`,
  };
};

// react-native-maps has no browser implementation. This adapter preserves the
// event form's map interface and supports hover inspection, drag-pan, zoom,
// and click-to-place coordinates in Standard & Satellite views.
const WebMapView: React.FC<WebMapProps> = ({
  style,
  region,
  initialRegion,
  mapType = 'standard',
  onPress,
  onRegionChangeComplete,
}) => {
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [zoom, setZoom] = useState(DEFAULT_ZOOM);
  const [fallbackTileKeys, setFallbackTileKeys] = useState<Record<string, boolean>>({});
  const [hoverInfo, setHoverInfo] = useState<{
    x: number;
    y: number;
    latitude: number;
    longitude: number;
  } | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const dragStateRef = useRef<{
    active: boolean;
    moved: boolean;
    startClientX: number;
    startClientY: number;
    startCenterTileX: number;
    startCenterTileY: number;
  } | null>(null);

  const rawRegion = region ?? initialRegion;
  const safeLatitude = Number.isFinite(rawRegion?.latitude) ? (rawRegion?.latitude as number) : DEFAULT_LATITUDE;
  const safeLongitude = Number.isFinite(rawRegion?.longitude) ? (rawRegion?.longitude as number) : DEFAULT_LONGITUDE;
  const safeLatDelta = Number.isFinite(rawRegion?.latitudeDelta) ? (rawRegion?.latitudeDelta as number) : 0.01;
  const safeLngDelta = Number.isFinite(rawRegion?.longitudeDelta) ? (rawRegion?.longitudeDelta as number) : 0.01;
  const tilesPerAxis = 2 ** zoom;

  const center = useMemo(
    () => ({
      x: longitudeToTileX(safeLongitude, zoom),
      y: latitudeToTileY(safeLatitude, zoom),
    }),
    [safeLatitude, safeLongitude, zoom]
  );

  const viewWidth = size.width || 320;
  const viewHeight = size.height || 320;

  const tiles = useMemo(() => {
    const centerTileX = Math.floor(center.x);
    const centerTileY = Math.floor(center.y);
    const xRadius = Math.max(2, Math.ceil((size.width || 560) / TILE_SIZE / 2) + 1);
    const yRadius = Math.max(2, Math.ceil((size.height || 320) / TILE_SIZE / 2) + 1);
    const result: { key: string; x: number; y: number; rawX: number; rawY: number }[] = [];

    for (let yOffset = -yRadius; yOffset <= yRadius; yOffset += 1) {
      for (let xOffset = -xRadius; xOffset <= xRadius; xOffset += 1) {
        const rawY = centerTileY + yOffset;
        if (rawY < 0 || rawY >= tilesPerAxis) {
          continue;
        }
        const x = ((centerTileX + xOffset) % tilesPerAxis + tilesPerAxis) % tilesPerAxis;
        result.push({
          key: `${mapType}-${zoom}-${x}-${rawY}`,
          x,
          y: rawY,
          rawX: centerTileX + xOffset,
          rawY,
        });
      }
    }

    return result;
  }, [center.x, center.y, mapType, size.height, size.width, tilesPerAxis, zoom]);

  const handleLayout = (event: LayoutChangeEvent) => setSize(event.nativeEvent.layout);

  const pixelToCoordinate = (localX: number, localY: number, width: number, height: number) => {
    const tileX = center.x + (localX - width / 2) / TILE_SIZE;
    const tileY = center.y + (localY - height / 2) / TILE_SIZE;
    const latitude = tileYToLatitude(tileY, zoom);
    const longitude = tileXToLongitude(tileX, zoom);
    return Number.isFinite(latitude) && Number.isFinite(longitude) ? { latitude, longitude } : null;
  };

  const emitCoordinate = (latitude: number, longitude: number) => {
    if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) {
      return;
    }

    if (onPress) {
      onPress({ nativeEvent: { coordinate: { latitude, longitude } } });
    } else if (onRegionChangeComplete) {
      onRegionChangeComplete({
        latitude,
        longitude,
        latitudeDelta: safeLatDelta,
        longitudeDelta: safeLngDelta,
      });
    }
  };

  const handleNativePress = (event: any) => {
    if (!onPress || !size.width || !size.height) {
      return;
    }

    const nativeEvent = event?.nativeEvent ?? {};
    const localX = nativeEvent.locationX;
    const localY = nativeEvent.locationY;
    if (!Number.isFinite(localX) || !Number.isFinite(localY)) {
      return;
    }

    const coord = pixelToCoordinate(localX, localY, size.width, size.height);
    if (coord) {
      emitCoordinate(coord.latitude, coord.longitude);
    }
  };

  const isSatellite = mapType === 'satellite' || mapType === 'hybrid';

  const tileElements = tiles.map((tile) => {
    const urls = getTileUrls(tile.x, tile.y, zoom, mapType);
    const tileUri = fallbackTileKeys[tile.key] ? urls.fallback : urls.primary;
    const left = viewWidth / 2 + (tile.rawX - center.x) * TILE_SIZE;
    const top = viewHeight / 2 + (tile.rawY - center.y) * TILE_SIZE;

    if (Platform.OS === 'web') {
      return React.createElement('img', {
        key: tile.key,
        src: tileUri,
        alt: '',
        draggable: false,
        onError: () => {
          setFallbackTileKeys((current) =>
            current[tile.key] ? current : { ...current, [tile.key]: true }
          );
        },
        style: {
          position: 'absolute',
          left,
          top,
          width: TILE_SIZE,
          height: TILE_SIZE,
          objectFit: 'cover',
          userSelect: 'none',
          pointerEvents: 'none',
          display: 'block',
        },
      });
    }

    return (
      <Image
        key={tile.key}
        source={{ uri: tileUri }}
        resizeMode="cover"
        onError={() => {
          setFallbackTileKeys((current) =>
            current[tile.key] ? current : { ...current, [tile.key]: true }
          );
        }}
        style={[styles.tile, { left, top }]}
      />
    );
  });

  const interactiveSurface =
    Platform.OS === 'web'
      ? React.createElement(
          'div',
          {
            role: 'application',
            'aria-label': 'Interactive map',
            style: {
              position: 'absolute',
              inset: 0,
              cursor: isDragging ? 'grabbing' : 'crosshair',
              userSelect: 'none',
              touchAction: 'none',
            },
            onMouseDown: (event: any) => {
              if (event.button !== 0) {
                return;
              }
              dragStateRef.current = {
                active: true,
                moved: false,
                startClientX: event.clientX,
                startClientY: event.clientY,
                startCenterTileX: center.x,
                startCenterTileY: center.y,
              };
              setIsDragging(true);
            },
            onMouseMove: (event: any) => {
              const rect = event.currentTarget.getBoundingClientRect();
              if (!rect || !rect.width || !rect.height) {
                return;
              }

              const localX = event.clientX - rect.left;
              const localY = event.clientY - rect.top;
              const drag = dragStateRef.current;

              if (drag?.active) {
                const dx = event.clientX - drag.startClientX;
                const dy = event.clientY - drag.startClientY;
                if (Math.hypot(dx, dy) > 4) {
                  drag.moved = true;
                  const nextCenterLat = tileYToLatitude(drag.startCenterTileY - dy / TILE_SIZE, zoom);
                  const nextCenterLng = tileXToLongitude(drag.startCenterTileX - dx / TILE_SIZE, zoom);
                  if (onRegionChangeComplete) {
                    onRegionChangeComplete({
                      latitude: nextCenterLat,
                      longitude: nextCenterLng,
                      latitudeDelta: safeLatDelta,
                      longitudeDelta: safeLngDelta,
                    });
                  } else if (onPress) {
                    onPress({ nativeEvent: { coordinate: { latitude: nextCenterLat, longitude: nextCenterLng } } });
                  }
                }
              }

              const coord = pixelToCoordinate(localX, localY, rect.width, rect.height);
              if (coord) {
                setHoverInfo({
                  x: localX,
                  y: localY,
                  latitude: coord.latitude,
                  longitude: coord.longitude,
                });
              }
            },
            onMouseUp: (event: any) => {
              const drag = dragStateRef.current;
              dragStateRef.current = null;
              setIsDragging(false);

              if (drag?.moved) {
                return;
              }

              const rect = event.currentTarget.getBoundingClientRect();
              if (!rect || !rect.width || !rect.height) {
                return;
              }

              const localX = event.clientX - rect.left;
              const localY = event.clientY - rect.top;
              const coord = pixelToCoordinate(localX, localY, rect.width, rect.height);
              if (coord) {
                emitCoordinate(coord.latitude, coord.longitude);
              }
            },
            onMouseLeave: () => {
              dragStateRef.current = null;
              setIsDragging(false);
              setHoverInfo(null);
            },
            onWheel: (event: any) => {
              event.preventDefault();
              setZoom((current) => {
                const delta = event.deltaY < 0 ? 1 : -1;
                return Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, current + delta));
              });
            },
          },
          tileElements,
          hoverInfo && !isDragging
            ? React.createElement('div', {
                style: {
                  position: 'absolute',
                  left: hoverInfo.x - 10,
                  top: hoverInfo.y - 10,
                  width: 20,
                  height: 20,
                  borderRadius: 999,
                  border: '2px solid #2563eb',
                  backgroundColor: 'rgba(37, 99, 235, 0.2)',
                  pointerEvents: 'none',
                  boxShadow: '0 0 0 2px rgba(255,255,255,0.85)',
                },
              })
            : null
        )
      : (
        <Pressable style={styles.tileLayer} onPress={handleNativePress} accessibilityLabel="Interactive map">
          <View pointerEvents="none" style={styles.tileLayer}>
            {tileElements}
          </View>
        </Pressable>
      );

  return (
    <View
      style={[styles.map, isSatellite && styles.mapSatellite, style]}
      onLayout={handleLayout}
    >
      {interactiveSurface}

      <View pointerEvents="none" style={styles.marker}>
        <View style={styles.markerDot} />
      </View>

      {hoverInfo ? (
        <View pointerEvents="none" style={styles.hoverBadge}>
          <Text style={styles.hoverBadgeText}>
            Hover: {hoverInfo.latitude.toFixed(5)}, {hoverInfo.longitude.toFixed(5)} · Click to set
          </Text>
        </View>
      ) : null}

      <View style={styles.zoomControls}>
        <TouchableOpacity
          style={[styles.zoomButton, zoom >= MAX_ZOOM && styles.zoomButtonDisabled]}
          onPress={() => setZoom((current) => Math.min(MAX_ZOOM, current + 1))}
          disabled={zoom >= MAX_ZOOM}
          accessibilityRole="button"
          accessibilityLabel="Zoom in map"
        >
          <Text style={styles.zoomButtonText}>+</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.zoomButton, zoom <= MIN_ZOOM && styles.zoomButtonDisabled]}
          onPress={() => setZoom((current) => Math.max(MIN_ZOOM, current - 1))}
          disabled={zoom <= MIN_ZOOM}
          accessibilityRole="button"
          accessibilityLabel="Zoom out map"
        >
          <Text style={styles.zoomButtonText}>−</Text>
        </TouchableOpacity>
      </View>

      <Text pointerEvents="none" style={styles.attribution}>
        {isSatellite ? '© Esri, Maxar, Earthstar Geographics' : '© OpenStreetMap contributors'}
      </Text>
    </View>
  );
};

// The parent renders a marker child; the web adapter draws its own center pin.
const WebMarker: React.FC = () => null;

const styles = StyleSheet.create({
  map: {
    position: 'relative',
    overflow: 'hidden',
    backgroundColor: '#dbeafe',
  },
  mapSatellite: {
    backgroundColor: '#0f172a',
  },
  tileLayer: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
  },
  tile: {
    position: 'absolute',
    width: TILE_SIZE,
    height: TILE_SIZE,
  },
  marker: {
    position: 'absolute',
    left: '50%',
    top: '50%',
    width: 24,
    height: 24,
    marginLeft: -12,
    marginTop: -24,
    borderRadius: 12,
    backgroundColor: '#dc2626',
    borderWidth: 3,
    borderColor: '#fff',
    alignItems: 'center',
    justifyContent: 'center',
  },
  markerDot: {
    width: 5,
    height: 5,
    borderRadius: 3,
    backgroundColor: '#fff',
  },
  hoverBadge: {
    position: 'absolute',
    left: 10,
    top: 10,
    backgroundColor: 'rgba(15, 23, 42, 0.82)',
    borderRadius: 8,
    paddingHorizontal: 8,
    paddingVertical: 5,
    maxWidth: '78%',
  },
  hoverBadgeText: {
    color: '#fff',
    fontSize: 11,
    fontWeight: '600',
  },
  zoomControls: {
    position: 'absolute',
    right: 10,
    top: 10,
    gap: 6,
    zIndex: 10,
  },
  zoomButton: {
    width: 34,
    height: 34,
    borderRadius: 8,
    backgroundColor: 'rgba(255,255,255,0.92)',
    borderWidth: 1,
    borderColor: 'rgba(15,23,42,0.18)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  zoomButtonDisabled: {
    opacity: 0.45,
  },
  zoomButtonText: {
    fontSize: 18,
    fontWeight: '700',
    color: '#0f172a',
    lineHeight: 20,
  },
  attribution: {
    position: 'absolute',
    right: 6,
    bottom: 4,
    color: '#1f2937',
    backgroundColor: 'rgba(255,255,255,0.84)',
    fontSize: 10,
    paddingHorizontal: 4,
    paddingVertical: 1,
    borderRadius: 4,
  },
});

export const MapViewComponent: React.ComponentType<any> | null = WebMapView;
export const MarkerComponent: React.ComponentType<any> | null = WebMarker;
export const GoogleMapProvider: string | undefined = undefined;
