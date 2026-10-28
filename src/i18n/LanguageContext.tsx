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
  device: 'Device',
  manualPumpControl: 'Manual Pump Control',
  manualPumpControlDescription: 'Connect to E-Bull and apply a pump level manually.',
  openManualControl: 'Open Manual Control',
  connectEdgeDevice: 'Connect Edge Device',
  disconnectEdgeDevice: 'Disconnect Edge Device',
  controlMode: 'Pump Control Mode',
  potentiometerControl: 'Potentiometer Control',
  appControl: 'App Control',
  connectionRequiredForMode: 'Connect to the edge device before changing the pump control mode.',
  edgeDeviceConnected: 'Edge device connected',
  edgeDeviceNotConnected: 'Edge device not connected',
  appControlRequiredTitle: 'App Control Required',
  appControlRequiredMessage: 'Potentiometer Control is active. Switch to App Control to use this feature?',
  switchToAppControl: 'Switch to App Control',
  appControlNotActive: 'App-based pump commands are blocked until App Control is active.',
  modeChangeFailed: 'Could not change pump control mode.',
  notConnected: 'Not connected',
  connectToEbullWifi: 'Connect to the E-Bull Wi-Fi network to control spraying.',
  wifiIsOff: 'Wi-Fi is off',
  turnOnWifiThenConnect: 'Turn on Wi-Fi, then connect to E-Bull.',
  wifiPermissionNeeded: 'Wi-Fi permission needed',
  allowNearbyWifiAccess: 'Allow nearby Wi-Fi access to connect to E-Bull.',
  connectPhoneToEbullWifi: 'Connect phone to E-Bull Wi-Fi',
  chooseEbullControlInWifi: 'Choose E-Bull-Control in Wi-Fi settings, then tap Connect to E-Bull.',
  waitingForWifiConfirmation: 'Waiting for Wi-Fi confirmation',
  networkHasNoInternet: 'This network has no internet. Choose Stay connected if your phone asks.',
  checkingEbull: 'Checking E-Bull...',
  connectingToMachine: 'Connecting to the machine. Please wait.',
  connectedToEbull: 'Connected to E-Bull',
  severityValuesBeingSent: 'Latest left and right severity values are being sent.',
  unableToCommunicateWithEbull: 'Unable to communicate with E-Bull',
  checkMachinePoweredOn: 'Check that the machine is powered on and try again.',
  connectionLost: 'Connection lost',
  reconnectToEbullBeforeSpraying: 'Reconnect to E-Bull before spraying.',
  reconnecting: 'Reconnecting...',
  tryingToReachEbull: 'Trying to reach E-Bull with the latest severity values.',
  leftSideSeverity: 'Left-side severity',
  rightSideSeverity: 'Right-side severity',
  lastUpdate: 'Last update:',
  pending: 'Pending',
  sentAt: 'Sent at',
  disconnect: 'Disconnect',
  connectToEbull: 'Connect to E-Bull',
  openWifiSettings: 'Open Wi-Fi settings',
  level: 'Level',
  connectedToEbullReady: 'Connected to E-Bull. Manual control is ready.',
  ebullNotVerified: 'E-Bull not verified',
  manualPumpLevel: 'Manual pump level',
  moveSliderToChooseLevel: 'Move the slider to choose a level. It does not start the pump.',
  verifyConnectionBeforeSelecting: 'Verify the E-Bull connection before selecting a pump level.',
  applyPressure: 'Apply Pressure',
  stopPump: 'Stop Pump',
  noConfirmedPumpCommand: 'No confirmed pump command yet.',
  confirmedAt: 'Confirmed at',
  controllerOutputOn: 'Controller output is ON; physical pressure is not sensor-verified.',
  pumpOff: 'Pump OFF',
  pumpOnCommanded: 'Pump ON (commanded)',
  updatingPumpState: 'Updating pump state',
  pumpStateUnknown: 'Pump state unknown',
  off: 'OFF',
  max: 'MAX',
  deviceLabel: 'DEVICE',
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
  scanning: 'Scanning...',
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
  device: 'डिव्हाइस',
  manualPumpControl: 'मॅन्युअल पंप कंट्रोल',
  manualPumpControlDescription: 'E-Bull शी जुळवा आणि पंप स्तर मॅन्युअल पद्धतीने लागू करा.',
  openManualControl: 'मॅन्युअल कंट्रोल उघडा',
  connectEdgeDevice: 'एज डिव्हाइस जोडा',
  disconnectEdgeDevice: 'एज डिव्हाइस डिस्कनेक्ट करा',
  controlMode: 'पंप नियंत्रण मोड',
  potentiometerControl: 'पोटेंशियोमीटर नियंत्रण',
  appControl: 'अॅप नियंत्रण',
  connectionRequiredForMode: 'पंप नियंत्रण मोड बदलण्यापूर्वी एज डिव्हाइसशी जोडा.',
  edgeDeviceConnected: 'एज डिव्हाइस जोडलेले आहे',
  edgeDeviceNotConnected: 'एज डिव्हाइस जोडलेले नाही',
  appControlRequiredTitle: 'अॅप नियंत्रण आवश्यक',
  appControlRequiredMessage: 'पोटेंशियोमीटर नियंत्रण सुरू आहे. हे वैशिष्ट्य वापरण्यासाठी अॅप नियंत्रणावर स्विच करायचे?',
  switchToAppControl: 'अॅप नियंत्रणावर स्विच करा',
  appControlNotActive: 'अॅप नियंत्रण सुरू होईपर्यंत अॅपद्वारे पंप आदेश बंद आहेत.',
  modeChangeFailed: 'पंप नियंत्रण मोड बदलता आला नाही.',
  notConnected: 'जोडलेले नाही',
  connectToEbullWifi: 'स्प्रेअर नियंत्रित करण्यासाठी E-Bull Wi‑Fi नेटवर्कशी जुळवा.',
  wifiIsOff: 'Wi‑Fi बंद आहे',
  turnOnWifiThenConnect: 'Wi‑Fi सुरू करा, नंतर E-Bull शी जुळवा.',
  wifiPermissionNeeded: 'Wi‑Fi परवानगी आवश्यक',
  allowNearbyWifiAccess: 'E-Bull शी जुळण्यासाठी जवळच्या Wi‑Fi प्रवेशाची परवानगी द्या.',
  connectPhoneToEbullWifi: 'फोन E-Bull Wi‑Fi शी जुळवा',
  chooseEbullControlInWifi: 'Wi‑Fi सेटिंग्जमध्ये E-Bull-Control निवडा, मग Connect to E-Bull वर टॅप करा.',
  waitingForWifiConfirmation: 'Wi‑Fi पुष्टीची वाट पाहत आहे',
  networkHasNoInternet: 'या नेटवर्कमध्ये इंटरनेट नाही. फोनने विचारले तर Stay connected निवडा.',
  checkingEbull: 'E-Bull तपासत आहे...',
  connectingToMachine: 'मशीनशी जुळत आहे. कृपया थांबा.',
  connectedToEbull: 'E-Bull शी जोडलेले',
  severityValuesBeingSent: 'शेवटचे डावे आणि उजवे तीव्रता मूल्ये पाठवले जात आहेत.',
  unableToCommunicateWithEbull: 'E-Bull शी संवाद साधता आले नाही',
  checkMachinePoweredOn: 'मशीन चालू आहे का तपासा आणि पुन्हा प्रयत्न करा.',
  connectionLost: 'जोड तोडले',
  reconnectToEbullBeforeSpraying: 'स्प्रे करण्यापूर्वी E-Bull शी पुन्हा जुळवा.',
  reconnecting: 'पुन्हा जुळत आहे...',
  tryingToReachEbull: 'नवीनतम तीव्रता मूल्यांसह E-Bull पर्यंत पोहोचण्याचा प्रयत्न.',
  leftSideSeverity: 'डाव्या बाजूची तीव्रता',
  rightSideSeverity: 'उजव्या बाजूची तीव्रता',
  lastUpdate: 'शेवटचे अपडेट:',
  pending: 'प्रतीक्षा सूची',
  sentAt: 'या वेळी पाठवले',
  disconnect: 'जोड तोडणे',
  connectToEbull: 'E-Bull शी जुळवा',
  openWifiSettings: 'Wi‑Fi सेटिंग्ज उघडा',
  level: 'लेव्हल',
  connectedToEbullReady: 'E-Bull शी जोडलेले. मॅन्युअल कंट्रोल तयार आहे.',
  ebullNotVerified: 'E-Bull तपासले गेले नाही',
  manualPumpLevel: 'मॅन्युअल पंप स्तर',
  moveSliderToChooseLevel: 'स्लायडर हलवा आणि पातळी निवडा. हे पंप सुरू करत नाही.',
  verifyConnectionBeforeSelecting: 'पंप स्तर निवडण्यापूर्वी E-Bull जोड तपासा.',
  applyPressure: 'प्रेशर लागू करा',
  stopPump: 'पंप थांबवा',
  noConfirmedPumpCommand: 'अद्याप पुष्टी झालेला पंप आज्ञा नाही.',
  confirmedAt: 'यावेळी पुष्टी झाली',
  controllerOutputOn: 'कंट्रोलर आउटपुट चालू आहे; फिजिकल प्रेशर सत्यापित केलेले नाही.',
  pumpOff: 'पंप बंद',
  pumpOnCommanded: 'पंप चालू (आदेश दिलेला)',
  updatingPumpState: 'पंप स्थिती अपडेट होत आहे',
  pumpStateUnknown: 'पंप स्थिती अज्ञात',
  off: 'बंद',
  max: 'कमाल',
  deviceLabel: 'डिव्हाइस',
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
