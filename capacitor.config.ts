import type { CapacitorConfig } from '@capacitor/cli';

/** 모바일 앱 빌드 (GDD M5). `npm run app:build` 후 `npx cap open ios|android` */
const config: CapacitorConfig = {
  appId: 'com.cydev.flyingchicken',
  appName: 'Flying Chicken',
  webDir: 'dist',
  backgroundColor: '#FFF4E0',
  ios: {
    contentInset: 'never',
  },
};

export default config;
