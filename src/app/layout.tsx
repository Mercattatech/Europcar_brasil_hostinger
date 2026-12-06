import type { Metadata, Viewport } from "next";
import { Inter } from "next/font/google";
import { headers } from "next/headers";
import "./globals.css";
import { SITE_CANONICAL_URL } from "@/lib/seo/config";
import { buildOrganizationSchema, buildWebSiteSchema, serializeJsonLd } from "@/lib/seo/schema";

const inter = Inter({ subsets: ["latin"] });

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 5,
  viewportFit: "cover",
  themeColor: "#008d36",
};

export const metadata: Metadata = {
  metadataBase: new URL(SITE_CANONICAL_URL),
  title: {
    default: "Aluguel de Carros no Brasil e Exterior | Europcar",
    template: "%s | Europcar Brasil",
  },
  description:
    "Alugue seu carro no Brasil, Europa e outros destinos internacionais. Reserve pelo site oficial da Europcar Brasil e conheça as condições de pagamento.",
  openGraph: {
    type: "website",
    siteName: "Europcar Brasil",
    locale: "pt_BR",
    title: "Aluguel de Carros no Brasil e Exterior | Europcar",
    description:
      "Alugue seu carro no Brasil, Europa e outros destinos internacionais. Reserve pelo site oficial da Europcar Brasil.",
  },
  twitter: {
    card: "summary_large_image",
    title: "Aluguel de Carros no Brasil e Exterior | Europcar",
    description:
      "Alugue seu carro no Brasil, Europa e outros destinos internacionais pelo site oficial da Europcar Brasil.",
  },
  icons: {
    icon: [
      { url: "https://www.europcar.com/favicon.ico", sizes: "any" },
      { url: "https://www.europcar.com/favicon-32x32.png", sizes: "32x32", type: "image/png" },
    ],
    apple: "https://www.europcar.com/apple-touch-icon.png",
  },
  appleWebApp: {
    capable: true,
    statusBarStyle: "black-translucent",
    title: "Europcar Brasil",
  },
  formatDetection: {
    telephone: true,
  },
  other: {
    "mobile-web-app-capable": "yes",
  },
};

import AuthProvider from "@/components/auth/AuthProvider";
import Footer from "@/components/Footer";
import MaintenanceGuard from "@/components/MaintenanceGuard";
import GoogleTags from "@/components/GoogleTags";
import CookieBanner from "@/components/CookieBanner";
import GlobalTwoFactorInterceptor from "@/components/security/GlobalTwoFactorInterceptor";
import { LanguageProvider } from "@/lib/i18n/LanguageContext";
import { getOfficialGtmContainerId, shouldInjectSsrGtm } from "@/lib/tracking/config";

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const headerList = headers();
  const pathname = headerList.get("x-europcar-pathname");
  const gtmId = getOfficialGtmContainerId();
  const shouldRenderGtm = shouldInjectSsrGtm(pathname, gtmId);

  const consentDefaultScript = `(function(){window.dataLayer=window.dataLayer||[];function gtag(){window.dataLayer.push(arguments);}window.gtag=window.gtag||gtag;gtag('consent','default',{ad_storage:'denied',analytics_storage:'denied',ad_user_data:'denied',ad_personalization:'denied',functionality_storage:'granted',security_storage:'granted',wait_for_update:500});try{var m=document.cookie.match(/(?:^|; )europcar_consent_v2=([^;]*)/);if(m&&m[1]){var c=JSON.parse(decodeURIComponent(m[1]));if(c&&c.decided){gtag('consent','update',{ad_storage:c.marketing?'granted':'denied',analytics_storage:c.analytics?'granted':'denied',ad_user_data:c.marketing?'granted':'denied',ad_personalization:c.marketing?'granted':'denied'});}}else{var lm=document.cookie.match(/(?:^|; )europcar_cookie_consent=([^;]*)/);var lval=(lm&&lm[1])||localStorage.getItem('europcar_cookie_consent');if(lval==='accepted'){gtag('consent','update',{ad_storage:'granted',analytics_storage:'granted',ad_user_data:'granted',ad_personalization:'granted'});}else if(lval==='rejected'){gtag('consent','update',{ad_storage:'denied',analytics_storage:'denied',ad_user_data:'denied',ad_personalization:'denied'});}}}catch(e){}})();`;

  const gtmHeadScript = `(function(w,d,s,l,i){w[l]=w[l]||[];w[l].push({'gtm.start':new Date().getTime(),event:'gtm.js'});var f=d.getElementsByTagName(s)[0],j=d.createElement(s),dl=l!='dataLayer'?'&l='+l:'';j.async=true;j.src='https://www.googletagmanager.com/gtm.js?id='+i+dl;f.parentNode.insertBefore(j,f);})(window,document,'script','dataLayer','${gtmId}');`;

  return (
    <html lang="pt-BR">
      <head>
        {shouldRenderGtm && (
          <>
            <script
              data-europcar-consent-default="true"
              dangerouslySetInnerHTML={{ __html: consentDefaultScript }}
            />
            <script
              data-europcar-tag="true"
              data-gtm-id={gtmId}
              dangerouslySetInnerHTML={{ __html: gtmHeadScript }}
            />
            <script
              type="application/ld+json"
              dangerouslySetInnerHTML={{
                __html: serializeJsonLd([buildOrganizationSchema(), buildWebSiteSchema()]),
              }}
            />
          </>
        )}
      </head>
      <body className={`${inter.className} safe-top`}>
        {shouldRenderGtm && (
          <noscript>
            <iframe
              src={`https://www.googletagmanager.com/ns.html?id=${gtmId}`}
              height="0"
              width="0"
              style={{ display: "none", visibility: "hidden" }}
            />
          </noscript>
        )}
        <AuthProvider>
          <LanguageProvider>
            <GlobalTwoFactorInterceptor />
            <MaintenanceGuard />
            <GoogleTags />
            {children}
            <Footer />
            <CookieBanner />
          </LanguageProvider>
        </AuthProvider>
      </body>
    </html>
  );
}
