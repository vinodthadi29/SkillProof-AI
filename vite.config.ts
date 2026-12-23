import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// https://vitejs.dev/config/
export default defineConfig({
  plugins: [react()],
  // Expose only public-prefixed env vars to the browser. Secret Supabase keys
  // (SERVICE_ROLE_KEY, SECRET_KEY, JWT_SECRET, POSTGRES_*) stay server-side.
  envPrefix: ['VITE_', 'NEXT_PUBLIC_'],
  optimizeDeps: {
    exclude: ['lucide-react'],
  },
});
