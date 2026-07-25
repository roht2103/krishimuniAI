import React, { useState } from 'react';
import { View, Text, StyleSheet, Image, LayoutChangeEvent } from 'react-native';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import Svg, { Rect, Text as SvgText } from 'react-native-svg';
import { colors } from '../theme/colors';
import { Detection } from '../models/Detection';
import { useLanguage } from '../i18n/LanguageContext';

interface ImagePreviewCardProps {
  imageUri: string | null;
  detections?: Detection[];
}

// Generate distinct colors for bounding boxes based on class ID
const getBoxColor = (classId: number) => {
  const hues = [0, 120, 240, 60, 300, 180, 30, 210, 330];
  return `hsl(${hues[classId % hues.length]}, 70%, 50%)`;
};

export const ImagePreviewCard: React.FC<ImagePreviewCardProps> = ({ imageUri, detections = [] }) => {
  const { diseaseName, t } = useLanguage();
  const [layout, setLayout] = useState({ width: 0, height: 0 });

  const onLayout = (event: LayoutChangeEvent) => {
    setLayout({
      width: event.nativeEvent.layout.width,
      height: event.nativeEvent.layout.height,
    });
  };

  return (
    <View style={styles.card} onLayout={onLayout}>
      {imageUri ? (
        <>
          {/* We use stretch so the SVG coordinates perfectly map to the image edges */}
          <Image source={{ uri: imageUri }} style={styles.image} resizeMode="stretch" />
          
          {layout.width > 0 && detections.length > 0 && (
            <Svg height="100%" width="100%" style={StyleSheet.absoluteFill}>
              {detections.map((det, index) => {
                // Scale from 640x640 to the view dimensions
                const scaleX = layout.width / 640;
                const scaleY = layout.height / 640;
                
                const rectX = det.x * scaleX;
                const rectY = det.y * scaleY;
                const rectW = det.width * scaleX;
                const rectH = det.height * scaleY;
                const color = getBoxColor(det.classId);

                return (
                  <React.Fragment key={`bbox-${index}`}>
                    <Rect
                      x={rectX}
                      y={rectY}
                      width={rectW}
                      height={rectH}
                      fill="none"
                      stroke={color}
                      strokeWidth="3"
                    />
                    <SvgText
                      x={rectX}
                      y={Math.max(15, rectY - 5)} // Prevent text clipping at top
                      fill={color}
                      fontSize="14"
                      fontWeight="bold"
                    >
                      {`${diseaseName(det.className)} ${(det.confidence * 100).toFixed(1)}%`}
                    </SvgText>
                  </React.Fragment>
                );
              })}
            </Svg>
          )}
        </>
      ) : (
        <View style={styles.placeholderContainer}>
          <Icon name="leaf" size={60} color={colors.subText} />
          <Text style={styles.placeholderText}>{t('noImageSelected')}</Text>
        </View>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.background,
    borderRadius: 16,
    height: 300,
    width: '100%',
    overflow: 'hidden',
    justifyContent: 'center',
    alignItems: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.1,
    shadowRadius: 6,
    elevation: 4,
    marginBottom: 20,
  },
  image: {
    width: '100%',
    height: '100%',
  },
  placeholderContainer: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  placeholderText: {
    marginTop: 12,
    fontSize: 16,
    color: colors.subText,
  },
});
