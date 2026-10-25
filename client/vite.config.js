import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// Di dalam Docker, proxy harus menunjuk ke service `api`, bukan localhost.
// Nilai default tetap localhost supaya `npm run dev` di luar Docker tidak berubah.
const API_TARGET = process.env.VITE_API_TARGET || "http://localhost:5170";
const PORT = Number(process.env.VITE_PORT) || 5173;
const HMR_CLIENT_PORT = process.env.VITE_HMR_CLIENT_PORT
    ? Number(process.env.VITE_HMR_CLIENT_PORT)
    : undefined;

export default defineConfig({
    plugins: [react()],
    build: {
        rollupOptions: {
            output: {
                entryFileNames: `assets/[name]-[hash]-${Date.now()}.js`,
                chunkFileNames: `assets/[name]-[hash]-${Date.now()}.js`,
                assetFileNames: `assets/[name]-[hash]-${Date.now()}.[ext]`
            }
        }
    },
    server: {
        host: "0.0.0.0",
        strictPort: true,
        allowedHosts: ['workspace.nyalanesia.id', 'localhost', '127.0.0.1'],
        port: PORT,
        // Bind mount dari Windows tidak selalu mengirim fs event,
        // jadi polling dipakai supaya HMR tetap jalan.
        watch: { usePolling: true, interval: 300 },
        ...(HMR_CLIENT_PORT ? { hmr: { clientPort: HMR_CLIENT_PORT } } : {}),
        proxy: {
            "/api": {
                target: API_TARGET,
                changeOrigin: true,
            },
        }
    }
});