/// <reference types="vite/client" />

declare const __LUMO_SUPABASE_URL__: string;
declare const __LUMO_SUPABASE_PUBLISHABLE_KEY__: string;
declare const __LUMO_SUPABASE_SECRET_URL_MISCONFIGURED__: boolean;

interface ImportMetaEnv {
  readonly VITE_SUPABASE_URL?: string;
  readonly VITE_SUPABASE_PUBLISHABLE_KEY?: string;
  readonly VITE_SUPABASE_ANON_KEY?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
