interface ImportMetaEnv {
  readonly VITE_API_BASE_URL?: string;
  readonly VITE_ATTACHMENTS_ENABLED?: string;
  readonly VITE_ATTACHMENTS_IMAGE?: string;
  readonly VITE_ATTACHMENTS_VIDEO?: string;
  readonly VITE_ATTACHMENTS_TEXT?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
