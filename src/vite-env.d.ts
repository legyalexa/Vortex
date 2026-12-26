/// <reference types="vite/client" />

export interface DesktopSource {
  id: string;
  name: string;
  isScreen: boolean;
  thumbnail: string;
}

export interface VortexDesktopBridge {
  isElectron: boolean;
  platform: string;
  getDesktopSources?: () => Promise<DesktopSource[]>;
}

declare global {
  interface Window {
    vortexDesktop?: VortexDesktopBridge;
  }
}
