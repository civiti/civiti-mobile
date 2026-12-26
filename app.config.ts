import type { ExpoConfig, ConfigContext } from 'expo/config';

const EAS_PROJECT_ID = '62c02d1b-690a-4814-8315-9d874583e3d6';

const CAMERA_PERMISSION =
  'Civiti are nevoie de acces la cameră pentru a fotografia problemele comunitare.';

export default ({ config }: ConfigContext): ExpoConfig => ({
  ...config,
  name: 'Civiti',
  slug: 'civiti',
  // Also the update runtime version: raise it whenever native code or config changes.
  version: '1.1.0',
  runtimeVersion: { policy: 'appVersion' },
  updates: {
    url: `https://u.expo.dev/${EAS_PROJECT_ID}`,
  },
  orientation: 'portrait',
  icon: './assets/images/icon.png',
  scheme: 'civitimobile',
  userInterfaceStyle: 'automatic',
  ios: {
    supportsTablet: true,
    bundleIdentifier: 'com.sorvas.civiti',
    associatedDomains: ['applinks:civiti.ro'],
    infoPlist: {
      ITSAppUsesNonExemptEncryption: false,
      // The app exists only in Romanian. This also puts the system's own
      // buttons, such as the photo picker's, in Romanian.
      CFBundleDevelopmentRegion: 'ro',
      CFBundleLocalizations: ['ro'],
      // utils/gallery-photos.ts only adds photos. Without this text iOS closes the app when it asks.
      NSPhotoLibraryAddUsageDescription:
        'Civiti salvează în galerie fotografiile unei probleme, ca să le poți atașa la emailul către autorități.',
      // Mail apps utils/compose-email.ts looks for
      LSApplicationQueriesSchemes: [
        'mailto',
        'googlegmail',
        'ms-outlook',
        'ymail',
        'readdle-spark',
        'airmail',
        'superhuman',
        'fastmail',
      ],
    },
  },
  android: {
    adaptiveIcon: {
      // Matches android-icon-background.png. Only shows through where the
      // background image does not, but leaving it the Expo scaffold blue meant
      // a stray pale tint behind a navy brand mark.
      backgroundColor: '#14213D',
      foregroundImage: './assets/images/android-icon-foreground.png',
      backgroundImage: './assets/images/android-icon-background.png',
      monochromeImage: './assets/images/android-icon-monochrome.png',
    },
    predictiveBackGestureEnabled: false,
    package: 'com.sorvas.civiti',
    // expo-media-library declares it, and Android never saves to the gallery: it attaches
    // the photos of a petition in any mail app.
    blockedPermissions: ['android.permission.READ_MEDIA_VISUAL_USER_SELECTED'],
    intentFilters: [
      {
        action: 'VIEW',
        autoVerify: true,
        data: [
          { scheme: 'https', host: 'civiti.ro', pathPrefix: '/issue/' },
          // Links in petitions sent by app version 1.0.1.
          { scheme: 'https', host: 'civiti.ro', pathPrefix: '/issues/' },
        ],
        category: ['BROWSABLE', 'DEFAULT'],
      },
    ],
    config: {
      googleMaps: {
        apiKey: process.env.EXPO_PUBLIC_GOOGLE_MAPS_API_KEY ?? '',
      },
    },
  },
  web: {
    output: 'static' as const,
    favicon: './assets/images/favicon.png',
  },
  plugins: [
    'expo-router',
    [
      'expo-splash-screen',
      {
        image: './assets/images/splash-icon.png',
        imageWidth: 200,
        resizeMode: 'contain',
        // Navy in both schemes, because splash-icon.png is the reversed mark:
        // its cone and handle are pure white, so on the previous #ffffff
        // background the splash would have shown two floating orange arcs and
        // nothing else.
        backgroundColor: '#14213D',
        dark: {
          backgroundColor: '#14213D',
        },
      },
    ],
    ['expo-secure-store', { faceIDPermission: false }],
    [
      'expo-image-picker',
      {
        cameraPermission: CAMERA_PERMISSION,
        photosPermission:
          'Civiti are nevoie de acces la galerie pentru a selecta fotografii.',
        microphonePermission: false,
      },
    ],
    [
      'expo-camera',
      {
        cameraPermission: CAMERA_PERMISSION,
        microphonePermission: false,
        recordAudioAndroid: false,
        barcodeScannerEnabled: false,
      },
    ],
    [
      'expo-location',
      {
        locationWhenInUsePermission:
          'Civiti folosește locația ta pentru a completa adresa problemei pe care o raportezi.',
        locationAlwaysAndWhenInUsePermission: false,
        locationAlwaysPermission: false,
        locationFullAccuracyPermission: false,
        motionUsagePermission: false,
        isAndroidBackgroundLocationEnabled: false,
        isAndroidForegroundServiceEnabled: false,
      },
    ],
    ['expo-notifications', { color: '#FCA311', sounds: [] }],
  ],
  experiments: {
    typedRoutes: true,
    reactCompiler: true,
  },
  extra: {
    router: {},
    eas: {
      projectId: EAS_PROJECT_ID,
    },
  },
  owner: 'civiti',
});
