import type { CapacitorConfig } from '@capacitor/cli';

/** 모바일 앱 빌드 (GDD M5). `npm run app:build` 후 `npx cap open ios|android` */
const config: CapacitorConfig = {
  appId: 'app.mhgames.flyingchicken',
  appName: 'Flying Chicken',
  webDir: 'dist',
  backgroundColor: '#FFF4E0',
  ios: {
    contentInset: 'never',
  },
  // Firebase 플러그인의 SwiftPM 패키지 이름 충돌 방지 (플러그인 README)
  experimental: {
    ios: { spm: { packageOptions: { '@capacitor-firebase/analytics': { symlink: true } } } },
  },
};

export default config;
