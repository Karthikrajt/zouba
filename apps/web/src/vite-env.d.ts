/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** "1" in the static design-preview build, which runs without a backend. */
  readonly VITE_PREVIEW?: string;
}
