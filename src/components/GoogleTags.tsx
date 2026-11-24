"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";

const GA_ID_RE = /^G-[A-Z0-9]{6,16}$/;
const GTM_ID_RE = /^GTM-[A-Z0-9]{5,12}$/;

/**
 * GoogleTags — Carrega exclusivamente GA4 e GTM com IDs estritamente validados por regex.
 * NUNCA executa HTML/JavaScript livre vindo do banco (proteção anti-skimmer em checkout/PIX)
 * e NUNCA roda em rotas administrativas (/painel) ou páginas de pagamento (/checkout, /pagar, /pix-retry).
 */
export default function GoogleTags() {
   const [loaded, setLoaded] = useState(false);
   const pathname = usePathname();
   const isProtectedRoute =
      pathname?.startsWith("/painel") ||
      pathname?.startsWith("/checkout") ||
      pathname?.startsWith("/pagar") ||
      pathname?.startsWith("/pix-retry");

   useEffect(() => {
      if (loaded || isProtectedRoute) return;

      const loadTags = async () => {
         try {
            const res = await fetch("/api/tags", { cache: "no-store" });
            const data = await res.json();

            // Google Analytics (GA4) — validação estrita por regex (impede injeção JS)
            const gaId = String(data.google_analytics_id || "").trim();
            if (GA_ID_RE.test(gaId)) {
               const gaScript = document.createElement("script");
               gaScript.src = `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(gaId)}`;
               gaScript.async = true;
               document.head.appendChild(gaScript);

               const gaConfig = document.createElement("script");
               gaConfig.textContent = `window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments);}gtag('js',new Date());gtag('config','${gaId}');`;
               document.head.appendChild(gaConfig);
            }

            // Google Tag Manager (GTM) — validação estrita por regex
            const gtmId = String(data.google_tag_manager_id || "").trim();
            if (GTM_ID_RE.test(gtmId)) {
               const gtmScript = document.createElement("script");
               gtmScript.textContent = `(function(w,d,s,l,i){w[l]=w[l]||[];w[l].push({'gtm.start':new Date().getTime(),event:'gtm.js'});var f=d.getElementsByTagName(s)[0],j=d.createElement(s),dl=l!='dataLayer'?'&l='+l:'';j.async=true;j.src='https://www.googletagmanager.com/gtm.js?id='+i+dl;f.parentNode.insertBefore(j,f);})(window,document,'script','dataLayer','${gtmId}');`;
               document.head.appendChild(gtmScript);
            }

            setLoaded(true);
         } catch (err) {
            console.error("Failed to load tracking tags:", err);
         }
      };

      loadTags();
   }, [loaded, isProtectedRoute]);

   return null;
}
