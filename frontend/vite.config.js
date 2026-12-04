import { defineConfig, loadEnv } from 'vite'
import vue from '@vitejs/plugin-vue'

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')
  const frontendHost = env.FRONTEND_HOST || '0.0.0.0'
  const frontendPort = env.FRONTEND_PORT ? parseInt(env.FRONTEND_PORT) : 3000
  const backendHost = env.BACKEND_HOST || 'localhost'
  const backendPort = env.BACKEND_PORT || 4000
  
  return {
    plugins: [vue()],
    base: '/',
    build: {
      outDir: 'dist',
      assetsDir: 'assets',
      sourcemap: false,
      rollupOptions: {
        // Dos páginas: el visor (/) y la app «Mi campo» (/campo/)
        input: { main: 'index.html', campo: 'campo/index.html' },
        output: {
          manualChunks: undefined,
        },
      },
    },
    server: {
      allowedHosts: ['.ngrok-free.dev', '.ngrok.app', 'localhost', '127.0.0.1'],
      port: frontendPort,
      host: frontendHost,
      watch: {
        usePolling: true
      },
      hmr: {
        overlay: true
      },
      proxy: {
        '/api': {
          target: `http://${backendHost}:${backendPort}`,
          changeOrigin: true,
          secure: false,
        }
      }
    },
    resolve: {
      alias: {
        '@': '/src'
      }
    }
  }
})
