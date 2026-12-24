import type { Metadata, Viewport } from "next";
import { Fraunces, Onest } from "next/font/google";
import "./globals.css";

const onest = Onest({
  subsets: ["latin"],
  variable: "--font-onest",
  display: "swap",
});

const fraunces = Fraunces({
  subsets: ["latin"],
  variable: "--font-fraunces",
  display: "swap",
});

export const metadata: Metadata = {
  title: {
    default: "ModoVos — respondé como vos",
    template: "%s · ModoVos",
  },
  description:
    "Subí una captura, elegí el tono y recibí tres respuestas escritas con tu estilo.",
  applicationName: "ModoVos",
};

export const viewport: Viewport = {
  colorScheme: "light",
  themeColor: "#f4eedf",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="es" className={`${onest.variable} ${fraunces.variable}`}>
      <body>
        <a className="skip-link" href="#main-content">
          Saltar al contenido
        </a>
        {children}
      </body>
    </html>
  );
}
