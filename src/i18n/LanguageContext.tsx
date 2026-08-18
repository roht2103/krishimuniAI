import React, { createContext, PropsWithChildren, useContext, useMemo, useState } from 'react';
import { useCallback, useEffect } from 'react';
import RNFS from 'react-native-fs';

export type Language = 'en' | 'mr';

const english = {
  appSubtitle: 'AI Powered Crop Disease Detection',
  diseaseDetection: 'Disease Detection',
  diseaseDescription: 'Capture or upload a leaf image, then choose the crop to detect diseases.',
  startDetection: 'Start Detection',
  liveEBullDetection: 'Live E-Bull Detection',
  liveDescription: 'Real-time disease and severity detection while mounted on the E-Bull. Choose the crop first.',
  startLiveDetection: 'Start Live Detection',
  version: 'Version 1.0',
  poweredBy: 'Powered by KrishimuniAI',
  selectCropTitle: 'Select crop',
  selectCropMessage: 'Which crop do you want to perform disease detection on?',
  tomato: 'Tomato',
  banana: 'Banana',
  cancel: 'Cancel',
  selectedCrop: 'Selected crop',
  language: 'Language',
  english: 'English',
  marathi: 'मराठी',
  camera: 'Camera',
  aiModel: 'AI Model',
  fps: 'FPS',
  ready: 'Ready',
  notReady: 'Not Ready',
  running: 'Running',
  loading: 'Loading',
  stopDetection: 'Stop Detection',
  loadingModel: 'Loading Model...',
  leftRow: 'LEFT ROW',
  rightRow: 'RIGHT ROW',
  disease: 'Disease:',
  confidence: 'Confidence:',
  severity: 'Severity:',
  dosage: 'Dosage:',
  healthy: 'Healthy',
  infected: 'Infected',
  na: 'N/A',
  detectionResult: 'Detection Result',
  noDetectionPerformed: 'No detection performed',
  detectedDiseases: 'Detected Diseases',
  healthyNoDisease: 'Healthy / No Disease',
  inferenceTime: 'Inference Time',
  totalDetections: 'Total Detections',
  noImageSelected: 'No image selected',
  captureImage: 'Capture Image',
  uploadImage: 'Upload Image',
  detectDisease: 'Detect Disease',
  runningAiModel: 'Running AI model...',
  cameraPermissionRequired: 'Camera Permission Required',
  cameraPermissionMessage: 'KrishigatiAI needs access to your camera for live disease detection.',
  grantPermission: 'Grant Permission',
  noCameraDevice: 'No Camera Device Found',
  failedInitializeModel: 'Failed to initialize AI model.',
  inferenceFailed: 'Inference failed.',
  error: 'Error',
  permissionDenied: 'Permission Denied',
  screenshotCaptured: 'Screenshot Captured',
  screenshotSaved: 'Screenshot saved at:',
  failedScreenshot: 'Failed to capture screenshot',
  moveCloser: 'Move closer to a leaf',
  moreLight: 'More light is needed',
  reduceGlare: 'Reduce glare or direct light',
  eBullDisconnected: 'E-Bull: Disconnected',
  eBullConnected: 'E-Bull: Connected',
  connectEbull: 'Connect E-Bull',
  eBullStatus: 'E-Bull status',
  connected: 'Connected',
  disconnected: 'Disconnected',
  connecting: 'Connecting...',
  deviceName: 'Device name',
  connectionStatus: 'Connection status',
  notConnected: 'Not connected',
  scanForEbull: 'Scan for E-Bull',
  scanning: 'Scanning...',
  disconnectEbull: 'Disconnect E-Bull',
  availableEbullDevices: 'Available E-Bull devices',
  nearby: 'Nearby',
  connect: 'Connect',
  eBullConnectedSuccessfully: 'E-Bull connected successfully',
  connectionFailed: 'Connection failed',
  unableToConnect: 'Unable to connect to E-Bull. Please make sure it is powered on and nearby.',
  bluetoothTurnedOff: 'Bluetooth is turned off',
  turnOnBluetoothMessage: 'Turn on Bluetooth to find the E-Bull.',
  turnOnBluetooth: 'Turn On Bluetooth',
  connectionLost: 'E-Bull connection lost',
  connectionTest: 'Connection test',
  connectionGood: 'Connection: Good',
  connectionTestFailed: 'Connection test failed',
  testConnection: 'Test connection',
  testing: 'Testing...',
  changeEbull: 'Change E-Bull',
  eBullReconnected: 'E-Bull reconnected',
  bluetoothPermissionRequired: 'Bluetooth permission is needed to use the E-Bull.',
  bluetoothUnavailable: 'Bluetooth is not available right now.',
  unableToOpenBluetoothSettings: 'Unable to open Bluetooth settings.',
  unableToSearch: 'Unable to search for the E-Bull.',
  eBullNotFound: 'E-Bull not found. Make sure it is powered on and nearby.',
} as const;

type TranslationKey = keyof typeof english;

const marathi: Record<TranslationKey, string> = {
  appSubtitle: 'एआयवर आधारित पीक रोग निदान',
  diseaseDetection: 'रोग निदान',
  diseaseDescription: 'पानाचा फोटो काढा किंवा अपलोड करा, नंतर पीक निवडून रोग ओळखा.',
  startDetection: 'निदान सुरू करा',
  liveEBullDetection: 'लाइव्ह ई-बुल निदान',
  liveDescription: 'ई-बुलवर असताना रोग आणि तीव्रतेचे रिअल-टाइम निदान. आधी पीक निवडा.',
  startLiveDetection: 'लाइव्ह निदान सुरू करा',
  version: 'आवृत्ती १.०',
  poweredBy: 'KrishimuniAI द्वारे समर्थित',
  selectCropTitle: 'पीक निवडा',
  selectCropMessage: 'रोग निदान कोणत्या पिकावर करायचे आहे?',
  tomato: 'टोमॅटो',
  banana: 'केळी',
  cancel: 'रद्द करा',
  selectedCrop: 'निवडलेले पीक',
  language: 'भाषा',
  english: 'English',
  marathi: 'मराठी',
  camera: 'कॅमेरा',
  aiModel: 'एआय मॉडेल',
  fps: 'एफपीएस',
  ready: 'तयार',
  notReady: 'तयार नाही',
  running: 'चालू',
  loading: 'लोड होत आहे',
  stopDetection: 'निदान थांबवा',
  loadingModel: 'मॉडेल लोड होत आहे...',
  leftRow: 'डावी रांग',
  rightRow: 'उजवी रांग',
  disease: 'रोग:',
  confidence: 'विश्वास:',
  severity: 'तीव्रता:',
  dosage: 'डोस:',
  healthy: 'निरोगी',
  infected: 'बाधित',
  scanning: 'तपासणी सुरू...',
  na: 'लागू नाही',
  detectionResult: 'निदानाचा निकाल',
  noDetectionPerformed: 'निदान केलेले नाही',
  detectedDiseases: 'आढळलेले रोग',
  healthyNoDisease: 'निरोगी / रोग नाही',
  inferenceTime: 'निदान वेळ',
  totalDetections: 'एकूण निदाने',
  noImageSelected: 'प्रतिमा निवडलेली नाही',
  captureImage: 'फोटो काढा',
  uploadImage: 'प्रतिमा अपलोड करा',
  detectDisease: 'रोग ओळखा',
  runningAiModel: 'एआय मॉडेल चालू आहे...',
  cameraPermissionRequired: 'कॅमेरा परवानगी आवश्यक',
  cameraPermissionMessage: 'लाइव्ह रोग निदानासाठी KrishigatiAI ला कॅमेऱ्याची परवानगी आवश्यक आहे.',
  grantPermission: 'परवानगी द्या',
  noCameraDevice: 'कॅमेरा उपलब्ध नाही',
  failedInitializeModel: 'एआय मॉडेल सुरू करता आले नाही.',
  inferenceFailed: 'निदान अयशस्वी झाले.',
  error: 'त्रुटी',
  permissionDenied: 'परवानगी नाकारली',
  screenshotCaptured: 'स्क्रीनशॉट घेतला',
  screenshotSaved: 'स्क्रीनशॉट येथे जतन केला:',
  failedScreenshot: 'स्क्रीनशॉट घेता आला नाही',
  moveCloser: 'पानाजवळ जा',
  moreLight: 'अधिक प्रकाश आवश्यक आहे',
  reduceGlare: 'प्रखर प्रकाश किंवा परावर्तने कमी करा',
  eBullDisconnected: 'ई-बुल: कनेक्ट केलेले नाही',
  eBullConnected: 'ई-बुल: कनेक्ट केलेले',
  connectEbull: 'ई-बुल कनेक्ट करा',
  eBullStatus: 'ई-बुल स्थिती',
  connected: 'कनेक्ट केलेले',
  disconnected: 'कनेक्ट केलेले नाही',
  connecting: 'कनेक्ट होत आहे...',
  deviceName: 'उपकरणाचे नाव',
  connectionStatus: 'कनेक्शन स्थिती',
  notConnected: 'कनेक्ट केलेले नाही',
  scanForEbull: 'ई-बुल शोधा',
  disconnectEbull: 'ई-बुल डिस्कनेक्ट करा',
  availableEbullDevices: 'उपलब्ध ई-बुल उपकरणे',
  nearby: 'जवळपास',
  connect: 'कनेक्ट करा',
  eBullConnectedSuccessfully: 'ई-बुल यशस्वीरीत्या कनेक्ट झाले',
  connectionFailed: 'कनेक्शन अयशस्वी',
  unableToConnect: 'ई-बुल कनेक्ट झाले नाही. ते सुरू असून जवळ आहे याची खात्री करा.',
  bluetoothTurnedOff: 'ब्लूटूथ बंद आहे',
  turnOnBluetoothMessage: 'ई-बुल शोधण्यासाठी ब्लूटूथ सुरू करा.',
  turnOnBluetooth: 'ब्लूटूथ सुरू करा',
  connectionLost: 'ई-बुल कनेक्शन तुटले',
  connectionTest: 'कनेक्शन चाचणी',
  connectionGood: 'कनेक्शन: चांगले',
  connectionTestFailed: 'कनेक्शन चाचणी अयशस्वी',
  testConnection: 'कनेक्शन तपासा',
  testing: 'तपासत आहे...',
  changeEbull: 'ई-बुल बदला',
  eBullReconnected: 'ई-बुल पुन्हा कनेक्ट झाले',
  bluetoothPermissionRequired: 'ई-बुल वापरण्यासाठी ब्लूटूथ परवानगी आवश्यक आहे.',
  bluetoothUnavailable: 'ब्लूटूथ सध्या उपलब्ध नाही.',
  unableToOpenBluetoothSettings: 'ब्लूटूथ सेटिंग्ज उघडता आल्या नाहीत.',
  unableToSearch: 'ई-बुल शोधता आले नाही.',
  eBullNotFound: 'ई-बुल सापडला नाही. तो सुरू असून जवळ आहे याची खात्री करा.',
};

const diseaseNames: Record<string, string> = {
  Healthy: 'निरोगी',
  healthy: 'निरोगी',
  'Early Blight': 'लवकर करपा',
  'Late Blight': 'उशिरा करपा',
  'Leaf Miner': 'पान पोखरणारी कीड',
  'Leaf Mold': 'पानावरील बुरशी',
  'Mosaic Virus': 'मोझेक विषाणू',
  Septoria: 'सेप्टोरिया',
  'Spider Mites': 'कोळी कीड',
  'Yellow Leaf Curl Virus': 'पिवळा पान गुंडाळी विषाणू',
  cordana: 'कॉर्डाना',
  pestalotiopsis: 'पेस्टालोटिओप्सिस',
  sigatoka: 'सिगाटोका',
};

interface LanguageContextValue {
  language: Language;
  setLanguage: (language: Language) => void;
  toggleLanguage: () => void;
  t: (key: TranslationKey) => string;
  diseaseName: (name: string) => string;
}

const LanguageContext = createContext<LanguageContextValue | undefined>(undefined);
const LANGUAGE_FILE = `${RNFS.DocumentDirectoryPath}/krishimuni-language.txt`;

export const LanguageProvider: React.FC<PropsWithChildren> = ({ children }) => {
  const [language, setLanguageState] = useState<Language>('en');

  useEffect(() => {
    RNFS.readFile(LANGUAGE_FILE, 'utf8')
      .then(savedLanguage => {
        if (savedLanguage === 'en' || savedLanguage === 'mr') {
          setLanguageState(savedLanguage);
        }
      })
      .catch(() => {
        // The first launch has no saved language yet.
      });
  }, []);

  const setLanguage = useCallback((nextLanguage: Language) => {
    setLanguageState(nextLanguage);
    RNFS.writeFile(LANGUAGE_FILE, nextLanguage, 'utf8').catch(() => {
      // Language selection still works if local storage is unavailable.
    });
  }, []);

  const toggleLanguage = useCallback(() => {
    setLanguage(language === 'en' ? 'mr' : 'en');
  }, [language, setLanguage]);

  const value = useMemo<LanguageContextValue>(() => ({
    language,
    setLanguage,
    toggleLanguage,
    t: (key: TranslationKey) => language === 'mr' ? marathi[key] : english[key],
    diseaseName: (name: string) => language === 'mr' ? diseaseNames[name] ?? name : name,
  }), [language, setLanguage, toggleLanguage]);

  return <LanguageContext.Provider value={value}>{children}</LanguageContext.Provider>;
};

export const useLanguage = (): LanguageContextValue => {
  const context = useContext(LanguageContext);
  if (context == null) {
    throw new Error('useLanguage must be used inside LanguageProvider');
  }
  return context;
};

export type { TranslationKey };
