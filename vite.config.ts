import fs from 'fs';
import path from 'path';
import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';

function readPublicSupabaseFallback(): { url?: string; publishableKey?: string } {
  try {
    const cfgPath = path.resolve(process.cwd(), 'supabase-public-config.json');
    if (!fs.existsSync(cfgPath)) return {};
    const parsed = JSON.parse(fs.readFileSync(cfgPath, 'utf8'));
    return {
      url: typeof parsed?.url === 'string' ? parsed.url : '',
      publishableKey: typeof parsed?.publishableKey === 'string' ? parsed.publishableKey : '',
    };
  } catch {
    return {};
  }
}

function sanitizePublicSupabaseUrl(raw?: string): string {
  const value = (raw || '').trim();
  if (!value) return '';
  if (value.startsWith('sb_secret_') || value.includes('secret')) return '';
  try {
    const parsed = new URL(value);
    if (parsed.protocol === 'https:' && parsed.hostname.includes('.')) {
      return parsed.origin;
    }
  } catch {
    return '';
  }
  return '';
}

function sanitizePublicSupabaseKey(raw?: string): string {
  const value = (raw || '').trim();
  if (!value) return '';
  // Never expose Supabase Secret Keys or service_role keys into frontend bundle/APK
  if (value.startsWith('sb_secret_') || value.includes('service_role')) return '';
  return value;
}

// https://vitejs.dev/config/
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  const fallback = readPublicSupabaseFallback();
  const rawUrl =
    env.VITE_SUPABASE_URL ||
    env.SUPABASE_URL ||
    process.env.VITE_SUPABASE_URL ||
    process.env.SUPABASE_URL ||
    fallback.url ||
    '';
  const rawKey =
    env.VITE_SUPABASE_PUBLISHABLE_KEY ||
    env.SUPABASE_PUBLISHABLE_KEY ||
    env.VITE_SUPABASE_ANON_KEY ||
    env.SUPABASE_ANON_KEY ||
    process.env.VITE_SUPABASE_PUBLISHABLE_KEY ||
    process.env.SUPABASE_PUBLISHABLE_KEY ||
    fallback.publishableKey ||
    '';

  const safeUrl = sanitizePublicSupabaseUrl(rawUrl);
  const safeKey = sanitizePublicSupabaseKey(rawKey);
  const hasSecretUrlMistake = rawUrl.trim().startsWith('sb_secret_');

  return {
    plugins: [react()],
    define: {
      __LUMO_SUPABASE_URL__: JSON.stringify(safeUrl),
      __LUMO_SUPABASE_PUBLISHABLE_KEY__: JSON.stringify(safeKey),
      __LUMO_SUPABASE_SECRET_URL_MISCONFIGURED__: JSON.stringify(hasSecretUrlMistake),
    },
    server: {
      host: '0.0.0.0',
      port: 3000,
    },
    build: {
      target: ['es2018', 'chrome67'],
      cssTarget: 'chrome67',
      chunkSizeWarningLimit: 1000,
      rollupOptions: {
        output: {
          manualChunks: {
            vendor: ['react', 'react-dom'],
            mqtt: ['mqtt'],
            supabase: ['@supabase/supabase-js'],
          },
        },
      },
    },
  };
});

