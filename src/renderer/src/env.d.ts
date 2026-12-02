/// <reference types="vite/client" />
import type { MindmapApi } from '@shared/types';

declare global {
  interface Window {
    api: MindmapApi;
  }
}
