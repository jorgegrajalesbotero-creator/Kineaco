/** @type {import('next').NextConfig} */

const isDev = process.env.NODE_ENV !== "production";

// Dirección del proyecto de Supabase (la única "otra página" con la que habla la app)
const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || "";
const supabaseHost = supabaseUrl.replace(/^https?:\/\//, "").replace(/\/$/, "");

// Política de contenido: el navegador solo carga scripts, imágenes y conexiones
// desde la propia app y desde Supabase (y consulta Open Food Facts). Bloquea código inyectado desde otros sitios.
//
// frame-src: la única página externa que se puede incrustar es el reproductor de
// YouTube "sin cookies", para ver el video del ejercicio dentro de la rutina
// (lib/youtube.js arma esa dirección a partir del identificador del video).
// frame-ancestors sigue en 'none': nadie puede incrustar la app en otro sitio.
//
// SEG-M6 (riesgo aceptado): se mantiene 'unsafe-inline' en script-src. Quitarlo
// exigiría nonces por petición (middleware), lo que forzaría render dinámico y
// perdería el prerender estático actual. Dado que no hay vector XSS en la app
// (sin dangerouslySetInnerHTML/innerHTML/eval; React escapa el contenido), el
// riesgo real es bajo. Revisar si en el futuro se añade HTML dinámico de usuario.
const contentSecurityPolicy = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline'",
  `img-src 'self' data: blob:${supabaseHost ? ` https://${supabaseHost}` : ""}`,
  "font-src 'self' data:",
  // Open Food Facts: buscador de productos de paquete y código de barras (Nutrición)
  `connect-src 'self'${supabaseHost ? ` https://${supabaseHost} wss://${supabaseHost}` : ""} https://world.openfoodfacts.org${isDev ? " ws: wss:" : ""}`,
  "media-src 'self' blob:",
  // Service worker de las notificaciones (public/sw.js) y manifest de la app instalable
  "worker-src 'self'",
  "manifest-src 'self'",
  "object-src 'none'",
  "frame-src https://www.youtube-nocookie.com",
  "frame-ancestors 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  ...(isDev ? [] : ["upgrade-insecure-requests"]),
].join("; ");

const securityHeaders = [
  { key: "Content-Security-Policy", value: contentSecurityPolicy },
  // Nadie puede meter la app dentro de otra página (evita trampas de "clickjacking")
  { key: "X-Frame-Options", value: "DENY" },
  // El navegador no adivina tipos de archivo
  { key: "X-Content-Type-Options", value: "nosniff" },
  // No se le cuenta a otros sitios desde qué página de la app se llegó
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  // La app solo puede usar la cámara/galería para fotos; nada de micrófono ni ubicación
  { key: "Permissions-Policy", value: "camera=(self), microphone=(), geolocation=(), payment=(), usb=()" },
  { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
  // Obliga a usar siempre https una vez publicada
  ...(isDev ? [] : [{ key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains; preload" }]),
];

const nextConfig = {
  // Actualización de seguridad asistida de Next.js (next upgrade --agent=security)
  experimental: { agentUpgrade: "security" },
  // Permite abrir la app en modo desarrollo desde otros dispositivos de la misma red Wi-Fi
  // (por ejemplo, el celular entrando a http://192.168.x.x:3000). No afecta la app publicada.
  allowedDevOrigins: ["192.168.*.*", "10.*.*.*", "172.*.*.*"],
  // Oculta el botón "N" de Next.js que aparece abajo a la izquierda mientras se programa.
  devIndicators: false,
  // No anunciar qué tecnología usa el servidor
  poweredByHeader: false,
  async headers() {
    return [
      { source: "/:path*", headers: securityHeaders },
      // El service worker se revisa siempre (sin caché) para que los cambios lleguen a todos los celulares
      {
        source: "/sw.js",
        headers: [
          { key: "Cache-Control", value: "no-cache, no-store, must-revalidate" },
          { key: "Service-Worker-Allowed", value: "/" },
        ],
      },
    ];
  },
};

export default nextConfig;
