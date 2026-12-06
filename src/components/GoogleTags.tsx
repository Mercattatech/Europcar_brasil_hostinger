"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { isProtectedCheckoutRoute } from "@/lib/tracking/config";
import {
   applyGoogleConsentModeDefault,
   applyGoogleConsentModeUpdate,
   captureBrowserAttribution,
   readBrowserConsent,
} from "@/lib/tracking/browser";

const GA_ID_RE = /^G-[A-Z0-9]{6,16}$/;
const GTM_ID_RE = /^GTM-[A-Z0-9]{5,12}$/;

/**
 * GoogleTags — Carrega exclusivamente GA4 e GTM com IDs estritamente validados por regex.
 * NUNCA executa HTML/JavaScript livre vindo do banco (proteção anti-skimmer em checkout/PIX)
 * e NUNCA roda em rotas administrativas (/painel) ou páginas de pagamento (/checkout, /pagar, /pix-retry).
 *
 * Isolamento SPA: se o usuário navegar via Next.js Router de uma página pública (com GTM/GA4/fbq
 * já carregados em memória) para uma rota protegida, força reload limpo da página para garantir
 * contexto JavaScript 100% livre de scripts de terceiros no checkout/pagamento.
 */
export default function GoogleTags() {
   const [loaded, setLoaded] = useState(false);
   const pathname = usePathname();
   const isProtectedRoute = isProtectedCheckoutRoute(pathname);

   useEffect(() => {
      if (isProtectedRoute) {
         // Isolamento anti-skimmer em navegação client-side (SPA)
         try {
            const w = window as any;
            const hasInjectedTag =
               loaded ||
               Boolean(document.querySelector('script[data-europcar-tag="true"]')) ||
               typeof w.google_tag_manager !== "undefined" ||
               typeof w.fbq === "function";
            if (hasInjectedTag) {
               window.location.replace(window.location.href);
            }
         } catch {
            // fallback silencioso — nunca bloqueia checkout
         }
         return;
      }

      const consent = readBrowserConsent();
      captureBrowserAttribution(consent);

      if (loaded) return;

      const loadTags = async () => {
         try {
            // Consent Mode v2 padrão restritivo ANTES do carregamento de GTM / GA4
            applyGoogleConsentModeDefault(consent);
            if (consent.decided) {
               applyGoogleConsentModeUpdate(consent);
            }

            const res = await fetch("/api/tags", { cache: "no-store" });
            const data = await res.json();

            // Google Analytics (GA4) — validação estrita por regex e deduplicação
            const gaId = String(data.google_analytics_id || "").trim();
            const gaAlreadyLoaded = Boolean(
               gaId && document.querySelector(`script[data-ga-id="${gaId}"]`)
            );
            if (GA_ID_RE.test(gaId) && !gaAlreadyLoaded) {
               const gaScript = document.createElement("script");
               gaScript.src = `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(gaId)}`;
               gaScript.async = true;
               gaScript.setAttribute("data-europcar-tag", "true");
               gaScript.setAttribute("data-ga-id", gaId);
               document.head.appendChild(gaScript);

               const gaConfig = document.createElement("script");
               gaConfig.setAttribute("data-europcar-tag", "true");
               gaConfig.textContent = `window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments);}gtag('js',new Date());gtag('config','${gaId}');`;
               document.head.appendChild(gaConfig);
            }

            // Google Tag Manager (GTM) — validação estrita por regex e zero duplicidade com o snippet SSR
            const gtmId = String(data.google_tag_manager_id || "").trim();
            const gtmAlreadyLoaded = Boolean(
               gtmId &&
               (document.querySelector(`script[data-gtm-id="${gtmId}"]`) ||
                (window as any).google_tag_manager?.[gtmId])
            );
            if (GTM_ID_RE.test(gtmId) && !gtmAlreadyLoaded) {
               const gtmScript = document.createElement("script");
               gtmScript.setAttribute("data-europcar-tag", "true");
               gtmScript.setAttribute("data-gtm-id", gtmId);
               gtmScript.textContent = `(function(w,d,s,l,i){w[l]=w[l]||[];w[l].push({'gtm.start':new Date().getTime(),event:'gtm.js'});var f=d.getElementsByTagName(s)[0],j=d.createElement(s),dl=l!='dataLayer'?'&l='+l:'';j.async=true;j.src='https://www.googletagmanager.com/gtm.js?id='+i+dl;f.parentNode.insertBefore(j,f);})(window,document,'script','dataLayer','${gtmId}');`;
               document.head.appendChild(gtmScript);
            }

            setLoaded(true);
         } catch (err) {
            console.error("Failed to load tracking tags:", err);
         }
      };

      loadTags();
   }, [loaded, isProtectedRoute, pathname]);

   return null;
}
