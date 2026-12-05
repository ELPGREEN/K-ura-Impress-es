/**
 * Kōura Impressões — banners de páginas (React + Tailwind)
 * ---------------------------------------------------------
 * Uso:
 *   import { BannerHero, BannerCurriculo, BannerServicos, BannerTransicao } from "./koura_banners";
 *   <BannerHero catalogHref="#catalogo" />
 *
 * Fontes: garanta Urbanist (display) e Inter (corpo) carregadas no app.
 * Cores oficiais usadas: #0a3d35, #145342, #1e6b5a, #53c0a8, #e5a542, #0d7a41.
 * Nenhum preço ou dado inventado — apenas os serviços oficiais.
 */

import {
  ArrowRight,
  BookOpen,
  Check,
  Clock,
  CreditCard,
  FileText,
  Fish,
  Key,
  Printer,
  Receipt,
  Send,
  ShieldCheck,
  Sparkles,
  User,
} from "lucide-react";
import type { CSSProperties } from "react";

/* ------------------------------------------------------------------ */
/* Dados oficiais                                                      */
/* ------------------------------------------------------------------ */

export const KOURA_WHATSAPP = "5511995425863";
export const KOURA_WHATSAPP_DISPLAY = "+55 11 99542-5863";
export const KOURA_HOURS = "09:00 às 13:00";
export const KOURA_HOURS_NOTE = "Atendimento exclusivo via WhatsApp";

export function kouraWhatsApp(message: string): string {
  return `https://wa.me/${KOURA_WHATSAPP}?text=${encodeURIComponent(message)}`;
}

export const KOURA_WA_LINKS = {
  hero: kouraWhatsApp("Olá! Vim pelo site da Kōura Impressões e gostaria de atendimento."),
  curriculo: kouraWhatsApp("Olá! Quero solicitar a elaboração de um currículo objetivo."),
  servicos: kouraWhatsApp("Olá! Preciso de ajuda com serviços públicos, documentos ou 2ª via."),
  transicao: kouraWhatsApp(
    "Olá! Sou cliente da antiga R&B Copiadora e gostaria de atendimento na Kōura Impressões.",
  ),
} as const;

/* ------------------------------------------------------------------ */
/* Estilos base                                                        */
/* ------------------------------------------------------------------ */

const displayFont: CSSProperties = {
  fontFamily: 'Urbanist, "Segoe UI", system-ui, sans-serif',
};

const bodyFont: CSSProperties = {
  fontFamily: 'Inter, "Segoe UI", system-ui, sans-serif',
};

const highlightAqua: CSSProperties = {
  backgroundImage: "linear-gradient(transparent 63%, rgba(229,165,66,0.38) 63%)",
  boxDecorationBreak: "clone",
  WebkitBoxDecorationBreak: "clone",
};

const highlightGreen: CSSProperties = {
  backgroundImage: "linear-gradient(transparent 63%, rgba(229,165,66,0.34) 63%)",
  boxDecorationBreak: "clone",
  WebkitBoxDecorationBreak: "clone",
};

const heroBackground: CSSProperties = {
  backgroundImage:
    "radial-gradient(110% 120% at 92% 0%, #1e6b5a 0%, rgba(30,107,90,0) 58%), radial-gradient(90% 90% at 0% 100%, #0f4a3f 0%, rgba(15,74,63,0) 62%), linear-gradient(150deg, #0a3d35 0%, #0c453a 48%, #145342 100%)",
};

const heroGridPattern: CSSProperties = {
  backgroundImage:
    "linear-gradient(rgba(255,255,255,0.045) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,0.045) 1px, transparent 1px)",
  backgroundSize: "54px 54px",
  WebkitMaskImage: "radial-gradient(72% 78% at 78% 16%, #000 0%, transparent 78%)",
  maskImage: "radial-gradient(72% 78% at 78% 16%, #000 0%, transparent 78%)",
};

const serviceCardBackground: CSSProperties = {
  backgroundImage:
    "linear-gradient(160deg, rgba(255,255,255,0.14) 0%, rgba(255,255,255,0.05) 100%)",
};

const resumeBackground: CSSProperties = {
  backgroundImage:
    "radial-gradient(880px 460px at 92% 4%, #fdf1da 0%, rgba(253,241,218,0) 62%), radial-gradient(720px 420px at 0% 100%, #e9f6f1 0%, rgba(233,246,241,0) 62%)",
};

const resumeStageBackground: CSSProperties = {
  backgroundImage:
    "radial-gradient(120% 100% at 18% 0%, #1e6b5a 0%, rgba(30,107,90,0) 58%), linear-gradient(155deg, #145342 0%, #0a3d35 100%)",
};

const servicesBackground: CSSProperties = {
  backgroundImage:
    "radial-gradient(760px 380px at 8% 0%, #eaf6f1 0%, rgba(234,246,241,0) 60%)",
};

const servicesCtaBackground: CSSProperties = {
  backgroundImage:
    "radial-gradient(90% 140% at 100% 0%, #1e6b5a 0%, rgba(30,107,90,0) 60%), linear-gradient(135deg, #0f4a3f 0%, #0a3d35 72%)",
};

const transitionBackground: CSSProperties = {
  backgroundImage:
    "radial-gradient(760px 460px at 10% 18%, #1e6b5a 0%, rgba(30,107,90,0) 55%), radial-gradient(700px 400px at 96% 90%, #145342 0%, rgba(20,83,66,0) 60%), linear-gradient(130deg, #0a3d35 0%, #0c453a 58%, #124f40 100%)",
};

const transitionGridPattern: CSSProperties = {
  backgroundImage:
    "linear-gradient(rgba(255,255,255,0.04) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,0.04) 1px, transparent 1px)",
  backgroundSize: "58px 58px",
  WebkitMaskImage: "radial-gradient(80% 90% at 18% 20%, #000 0%, transparent 80%)",
  maskImage: "radial-gradient(80% 90% at 18% 20%, #000 0%, transparent 80%)",
};

const btnBase =
  "inline-flex max-w-full items-center justify-center gap-2.5 rounded-full border px-5 py-3.5 text-center text-[0.94rem] font-bold leading-tight no-underline transition duration-200 focus-visible:outline focus-visible:outline-[3px] focus-visible:outline-offset-[3px] focus-visible:outline-[#e5a542]";

const btnWa = `${btnBase} border-transparent bg-[#0d7a41] text-white shadow-[0_14px_30px_-14px_rgba(13,122,65,0.85)] hover:-translate-y-0.5 hover:bg-[#0a5f32]`;

const btnGhost = `${btnBase} border-white/40 bg-transparent text-white hover:-translate-y-0.5 hover:bg-white/10`;

const btnGold = `${btnBase} border-transparent bg-[#e5a542] text-[#2a1f0f] shadow-[0_14px_30px_-16px_rgba(229,165,66,0.8)] hover:-translate-y-0.5 hover:bg-[#f0b558]`;

const btnOutline = `${btnBase} border-[#dde8e3] bg-white text-[#145342] hover:-translate-y-0.5 hover:border-[#53c0a8] hover:bg-[#f6fbf9]`;

const container =
  "relative z-[1] mx-auto w-full max-w-[1180px] px-5 sm:px-8 lg:px-10";

/* ------------------------------------------------------------------ */
/* Ícone WhatsApp (lucide não possui)                                  */
/* ------------------------------------------------------------------ */

export function WhatsAppIcon({ className = "h-5 w-5" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="currentColor" aria-hidden="true">
      <path d="M17.47 14.38c-.3-.15-1.76-.87-2.03-.97-.27-.1-.47-.15-.67.15-.2.3-.77.97-.94 1.16-.17.2-.35.22-.64.08-.3-.15-1.26-.47-2.39-1.48-.88-.79-1.48-1.76-1.65-2.06-.17-.3-.02-.46.13-.6.13-.14.3-.35.45-.52.15-.18.2-.3.3-.5.1-.2.05-.37-.03-.52-.07-.15-.67-1.61-.92-2.21-.24-.58-.49-.5-.67-.51h-.57c-.2 0-.52.07-.79.37-.27.3-1.04 1.02-1.04 2.48s1.06 2.88 1.21 3.07c.15.2 2.1 3.2 5.08 4.49.71.3 1.26.49 1.69.62.71.23 1.36.2 1.87.12.57-.09 1.76-.72 2-1.42.25-.69.25-1.29.17-1.41-.07-.12-.27-.2-.57-.35M12.05 21.8h-.01a9.87 9.87 0 0 1-5.03-1.38l-.36-.21-3.74.98 1-3.65-.24-.37a9.86 9.86 0 0 1-1.51-5.26c0-5.45 4.44-9.88 9.89-9.88 2.64 0 5.12 1.03 6.99 2.9a9.83 9.83 0 0 1 2.89 6.99c0 5.45-4.44 9.88-9.88 9.88M20.52 3.45A11.82 11.82 0 0 0 12.05 0C5.46 0 .1 5.36.1 11.94c0 2.1.55 4.14 1.59 5.95L.06 24l6.3-1.65a11.88 11.88 0 0 0 5.69 1.45h.01c6.58 0 11.94-5.36 11.94-11.94 0-3.19-1.22-6.19-3.48-8.41z" />
    </svg>
  );
}

/* ------------------------------------------------------------------ */
/* Banner 1 — Hero Home / Loja                                         */
/* ------------------------------------------------------------------ */

type BannerHeroProps = {
  catalogHref?: string;
  className?: string;
};

export function BannerHero({ catalogHref = "#catalogo", className = "" }: BannerHeroProps) {
  return (
    <section
      id="banner-hero"
      aria-labelledby="koura-hero-title"
      className={`relative isolate overflow-hidden text-white ${className}`}
      style={{ ...bodyFont, ...heroBackground }}
    >
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 z-0" style={heroGridPattern} />
      <div aria-hidden="true" className="pointer-events-none absolute -right-32 -top-48 z-0 h-[440px] w-[440px] rounded-full border border-[rgba(229,165,66,0.16)]" />
      <div aria-hidden="true" className="pointer-events-none absolute -bottom-[420px] -left-[280px] z-0 h-[660px] w-[660px] rounded-full border border-[rgba(83,192,168,0.14)]" />
      <div aria-hidden="true" className="pointer-events-none absolute -bottom-10 right-[14%] z-0 hidden h-[260px] w-[260px] rounded-full border border-white/10 sm:block" />

      <div className={`${container} grid grid-cols-1 items-center gap-10 py-12 sm:py-16 lg:grid-cols-[minmax(0,1.06fr)_minmax(0,0.94fr)] lg:gap-16 lg:py-[72px]`}>
        <div className="min-w-0">
          <p className="mb-5 inline-flex max-w-full flex-wrap items-center gap-2 rounded-full border border-[rgba(229,165,66,0.4)] bg-[rgba(229,165,66,0.1)] px-3.5 py-2 text-[0.78rem] leading-snug text-white/80">
            <span aria-hidden="true" className="h-[7px] w-[7px] shrink-0 rounded-full bg-[#e5a542] ring-4 ring-[rgba(229,165,66,0.15)]" />
            <span>
              A antiga R&amp;B Copiadora agora é{" "}
              <strong className="font-semibold text-[#ffe7ba]">Kōura Impressões</strong>
            </span>
          </p>

          <h1
            id="koura-hero-title"
            className="max-w-[20ch] text-[clamp(2.05rem,5.4vw,3.55rem)] font-extrabold leading-[1.03] tracking-[-0.035em] text-white"
            style={displayFont}
          >
            Sua burocracia resolvida,{" "}
            <span className="text-[#7fe0c8]" style={highlightAqua}>
              do documento ao digital
            </span>
            .
          </h1>

          <p className="mt-5 max-w-[56ch] text-[clamp(0.98rem,1.35vw,1.08rem)] leading-[1.65] text-white/80">
            Currículo objetivo, serviços Gov.br, documentos e impressões. Atendimento humano e
            exclusivo pelo WhatsApp, das <strong className="font-semibold text-white">09:00 às 13:00</strong>.
          </p>

          <ul className="mt-6 flex list-none flex-wrap gap-2.5 p-0" aria-label="Destaques da Kōura Impressões">
            <li className="inline-flex max-w-full items-center gap-2.5 rounded-xl border border-white/20 bg-white/[0.07] px-3.5 py-2.5 text-[0.81rem] font-semibold leading-tight text-white backdrop-blur-sm">
              <FileText className="h-[18px] w-[18px] shrink-0 text-[#7fe0c8]" aria-hidden="true" />
              Currículo Objetivo
            </li>
            <li className="inline-flex max-w-full items-center gap-2.5 rounded-xl border border-white/20 bg-white/[0.07] px-3.5 py-2.5 text-[0.81rem] font-semibold leading-tight text-white backdrop-blur-sm">
              <ShieldCheck className="h-[18px] w-[18px] shrink-0 text-[#7fe0c8]" aria-hidden="true" />
              Gov.br &amp; Documentos
            </li>
            <li className="inline-flex max-w-full items-center gap-2.5 rounded-xl border border-white/20 bg-white/[0.07] px-3.5 py-2.5 text-[0.81rem] font-semibold leading-tight text-white backdrop-blur-sm">
              <Printer className="h-[18px] w-[18px] shrink-0 text-[#7fe0c8]" aria-hidden="true" />
              2ª via &amp; Impressões
            </li>
          </ul>

          <div className="mt-6 flex flex-col items-stretch gap-3 sm:flex-row sm:flex-wrap sm:items-center">
            <a
              className={`${btnWa} w-full sm:w-auto`}
              href={KOURA_WA_LINKS.hero}
              target="_blank"
              rel="noopener noreferrer"
              aria-label={`Falar no WhatsApp: ${KOURA_WHATSAPP_DISPLAY}`}
            >
              <WhatsAppIcon />
              Falar no WhatsApp
            </a>
            <a className={`${btnGhost} w-full sm:w-auto`} href={catalogHref}>
              Ver catálogo
              <ArrowRight className="h-5 w-5" aria-hidden="true" />
            </a>
          </div>

          <p className="mt-5 flex flex-wrap items-center gap-x-2.5 gap-y-1.5 text-[0.78rem] leading-relaxed text-white/70">
            <Clock className="h-4 w-4 shrink-0 text-[#ffe7ba]" aria-hidden="true" />
            <strong className="font-semibold text-white">{KOURA_HOURS}</strong>
            <span aria-hidden="true">·</span>
            <span>{KOURA_HOURS_NOTE}</span>
            <span aria-hidden="true">·</span>
            <span>{KOURA_WHATSAPP_DISPLAY}</span>
          </p>
        </div>

        <div className="min-w-0">
          <div
            className="relative w-full rounded-[22px] border border-white/20 p-4 shadow-[0_34px_70px_-34px_rgba(0,0,0,0.7)] backdrop-blur-md sm:mx-auto sm:max-w-[520px] sm:p-5 lg:mx-0 lg:max-w-none"
            style={serviceCardBackground}
          >
            <span aria-hidden="true" className="absolute left-6 right-6 top-0 h-px bg-gradient-to-r from-transparent via-[rgba(229,165,66,0.7)] to-transparent" />

            <div className="flex min-w-0 items-center gap-3">
              <span
                aria-hidden="true"
                className="grid h-[46px] w-[46px] shrink-0 place-items-center rounded-[14px] bg-gradient-to-br from-[#f0b558] via-[#e5a542] to-[#d49b3d] text-[1.35rem] font-extrabold text-[#2a1f0f] shadow-[0_10px_22px_-10px_rgba(229,165,66,0.9)]"
                style={displayFont}
              >
                K
              </span>
              <div className="min-w-0">
                <strong className="block text-base font-extrabold leading-tight text-white" style={displayFont}>
                  Kōura Impressões
                </strong>
                <span className="mt-0.5 block text-[0.71rem] leading-snug text-white/60">
                  Atendimento direto pelo WhatsApp
                </span>
              </div>
              <span className="ml-auto hidden shrink-0 rounded-full border border-[rgba(127,224,200,0.4)] bg-[rgba(83,192,168,0.14)] px-2.5 py-1 text-[0.64rem] font-bold whitespace-nowrap text-[#7fe0c8] sm:inline-flex">
                09h–13h
              </span>
            </div>

            <ul className="my-4 grid list-none gap-2.5 p-0" aria-label="Serviços em destaque">
              <li className="flex min-w-0 items-center gap-2.5 rounded-[13px] border border-white/10 bg-[rgba(10,61,53,0.36)] p-2.5 sm:gap-3 sm:p-3">
                <FileText className="h-[19px] w-[19px] shrink-0 text-[#7fe0c8]" aria-hidden="true" />
                <div className="min-w-0 flex-1">
                  <strong className="block text-[0.84rem] font-bold leading-tight text-white">Currículo Objetivo</strong>
                  <span className="mt-px block text-[0.7rem] leading-snug text-white/60">Estruturado e pronto para enviar</span>
                </div>
                <span className="ml-auto shrink-0 rounded-full border border-[rgba(229,165,66,0.42)] bg-[rgba(229,165,66,0.16)] px-2 py-1 text-[0.58rem] font-bold whitespace-nowrap text-[#ffe7ba]">
                  Destaque
                </span>
              </li>
              <li className="flex min-w-0 items-center gap-2.5 rounded-[13px] border border-white/10 bg-[rgba(10,61,53,0.36)] p-2.5 sm:gap-3 sm:p-3">
                <ShieldCheck className="h-[19px] w-[19px] shrink-0 text-[#7fe0c8]" aria-hidden="true" />
                <div className="min-w-0 flex-1">
                  <strong className="block text-[0.84rem] font-bold leading-tight text-white">Gov.br &amp; Documentos</strong>
                  <span className="mt-px block text-[0.7rem] leading-snug text-white/60">Senhas, passaporte e documentos</span>
                </div>
              </li>
              <li className="flex min-w-0 items-center gap-2.5 rounded-[13px] border border-white/10 bg-[rgba(10,61,53,0.36)] p-2.5 sm:gap-3 sm:p-3">
                <Printer className="h-[19px] w-[19px] shrink-0 text-[#7fe0c8]" aria-hidden="true" />
                <div className="min-w-0 flex-1">
                  <strong className="block text-[0.84rem] font-bold leading-tight text-white">2ª via &amp; Impressões</strong>
                  <span className="mt-px block text-[0.7rem] leading-snug text-white/60">Boletos, contas e cópias</span>
                </div>
              </li>
            </ul>

            <div className="flex items-center gap-2.5 border-t border-white/10 pt-3.5 text-[0.75rem] leading-snug text-white/80">
              <Send className="h-[17px] w-[17px] shrink-0 text-[#ffe7ba]" aria-hidden="true" />
              <span>
                Envie seus documentos e <strong className="font-semibold text-white">fale com a gente</strong>.
              </span>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ */
/* Banner 2 — Currículo Objetivo                                       */
/* ------------------------------------------------------------------ */

type BannerCurriculoProps = {
  catalogHref?: string;
  className?: string;
};

const resumeChecks = [
  "Estrutura clara, objetiva e fácil de ler",
  "Foco nas suas competências e experiências",
  "Versão impressa e digital (PDF) para enviar",
];

export function BannerCurriculo({ catalogHref = "#catalogo", className = "" }: BannerCurriculoProps) {
  return (
    <section
      id="banner-curriculo"
      aria-labelledby="koura-curriculo-title"
      className={`relative isolate overflow-hidden border-t border-[#dde8e3] bg-white ${className}`}
      style={{ ...bodyFont, ...resumeBackground }}
    >
      <div className={`${container} grid grid-cols-1 items-center gap-10 py-12 sm:py-16 lg:grid-cols-[minmax(0,1.02fr)_minmax(0,0.98fr)] lg:gap-16 lg:py-20`}>
        <div className="min-w-0">
          <span className="inline-flex max-w-full items-center gap-2 rounded-full border border-[rgba(229,165,66,0.45)] bg-[rgba(229,165,66,0.14)] px-3 py-2 text-[0.7rem] font-extrabold uppercase leading-tight tracking-[0.07em] text-[#7a5410]">
            <Sparkles className="h-[15px] w-[15px] shrink-0" aria-hidden="true" />
            Destaque · Currículo Objetivo
          </span>

          <h2
            id="koura-curriculo-title"
            className="mt-4 text-[clamp(1.85rem,4.4vw,2.95rem)] font-extrabold leading-[1.07] tracking-[-0.035em] text-[#0a3d35]"
            style={displayFont}
          >
            Um currículo objetivo{" "}
            <span className="text-[#298473]" style={highlightGreen}>
              abre portas
            </span>
            .
          </h2>

          <p className="mt-5 max-w-[56ch] text-[clamp(0.98rem,1.35vw,1.08rem)] leading-[1.65] text-[#51645f]">
            Clareza, estrutura e foco no que o recrutador procura. Preparamos seu currículo com
            linguagem profissional, pronto para{" "}
            <strong className="font-semibold text-[#145342]">imprimir ou enviar em PDF</strong>.
          </p>

          <ul className="mt-6 grid list-none gap-3 p-0">
            {resumeChecks.map((item) => (
              <li key={item} className="flex items-start gap-3 text-[0.93rem] font-medium leading-relaxed text-[#33443f]">
                <span
                  aria-hidden="true"
                  className="mt-0.5 grid h-6 w-6 shrink-0 place-items-center rounded-full border border-[rgba(83,192,168,0.38)] bg-[rgba(83,192,168,0.15)] text-[#1e6b5a]"
                >
                  <Check className="h-3.5 w-3.5" />
                </span>
                {item}
              </li>
            ))}
          </ul>

          <div className="mt-6 flex flex-col items-stretch gap-3 sm:flex-row sm:flex-wrap sm:items-center">
            <a
              className={`${btnWa} w-full sm:w-auto`}
              href={KOURA_WA_LINKS.curriculo}
              target="_blank"
              rel="noopener noreferrer"
              aria-label={`Solicitar currículo no WhatsApp: ${KOURA_WHATSAPP_DISPLAY}`}
            >
              <WhatsAppIcon />
              Solicitar currículo no WhatsApp
            </a>
            <a className={`${btnOutline} w-full sm:w-auto`} href={catalogHref}>
              Ver todos os serviços
              <ArrowRight className="h-5 w-5" aria-hidden="true" />
            </a>
          </div>

          <p className="mt-5 flex flex-wrap items-center gap-x-2.5 gap-y-1.5 text-[0.78rem] leading-relaxed text-[#5b6b80]">
            <Clock className="h-4 w-4 shrink-0 text-[#298473]" aria-hidden="true" />
            <strong className="font-semibold text-[#145342]">{KOURA_HOURS}</strong>
            <span aria-hidden="true">·</span>
            <span>{KOURA_WHATSAPP_DISPLAY}</span>
            <span aria-hidden="true">·</span>
            <span>{KOURA_HOURS_NOTE}</span>
          </p>
        </div>

        <div className="flex min-w-0 justify-center">
          <div
            className="relative w-full max-w-[440px] overflow-hidden rounded-[26px] p-4 shadow-[0_34px_64px_-34px_rgba(10,61,53,0.55)] sm:p-7"
            style={resumeStageBackground}
          >
            <span aria-hidden="true" className="pointer-events-none absolute -right-24 -top-36 h-[280px] w-[280px] rounded-full border border-[rgba(229,165,66,0.22)]" />
            <span aria-hidden="true" className="pointer-events-none absolute -bottom-60 -left-40 h-[360px] w-[360px] rounded-full border border-[rgba(127,224,200,0.16)]" />

            <div className="relative z-[1] mb-3 flex items-center justify-between gap-2.5 text-[0.7rem] font-semibold uppercase tracking-[0.08em] text-white/75">
              <span className="text-white">Currículo profissional</span>
              <span className="shrink-0 rounded-full border border-[rgba(229,165,66,0.42)] bg-[rgba(229,165,66,0.16)] px-2.5 py-1 text-[0.6rem] font-bold tracking-[0.06em] text-[#ffe7ba]">
                PDF
              </span>
            </div>

            <div className="relative z-[1] rounded-[14px] bg-white p-4 shadow-[0_26px_44px_-24px_rgba(0,0,0,0.5)] sm:-rotate-1 sm:p-5">
              <div className="flex min-w-0 flex-wrap items-center gap-2.5">
                <span
                  aria-hidden="true"
                  className="grid h-[42px] w-[42px] shrink-0 place-items-center rounded-full bg-gradient-to-br from-[#dff4ee] to-[#bfe9dd] text-[#145342]"
                >
                  <User className="h-[22px] w-[22px]" />
                </span>
                <div className="min-w-0 flex-1">
                  <strong className="block text-[0.98rem] font-extrabold leading-tight text-[#0a3d35]" style={displayFont}>
                    Seu Nome
                  </strong>
                  <span className="mt-0.5 block text-[0.68rem] leading-snug text-[#6b7d78]">Cargo desejado · Cidade</span>
                </div>
                <span className="shrink-0 rounded-full bg-[rgba(229,165,66,0.16)] px-2 py-1 text-[0.58rem] font-extrabold uppercase tracking-[0.04em] text-[#7a5410]">
                  Objetivo
                </span>
              </div>

              <div className="my-3 h-px bg-[#e8efec]" />

              <div>
                {["Objetivo", "Experiência", "Formação"].map((label) => (
                  <div key={label} className="mt-3 first:mt-0">
                    <span className="mb-1.5 block text-[0.57rem] font-extrabold uppercase tracking-[0.12em] text-[#1e6b5a]">
                      {label}
                    </span>
                    <span className="mt-1 block h-[5px] w-full rounded-[3px] bg-[#e4ece9]" />
                    <span className="mt-1 block h-[5px] w-3/4 rounded-[3px] bg-[#e4ece9]" />
                  </div>
                ))}
              </div>

              <div className="mt-3">
                <span className="mb-1.5 block text-[0.57rem] font-extrabold uppercase tracking-[0.12em] text-[#1e6b5a]">
                  Competências
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {["Organização", "Comunicação", "Proatividade"].map((skill) => (
                    <span
                      key={skill}
                      className="rounded-full border border-[#d9e8e2] bg-[#f2f8f6] px-2 py-1 text-[0.55rem] font-bold text-[#3f5a53]"
                    >
                      {skill}
                    </span>
                  ))}
                </div>
              </div>

              <div className="mt-3 flex items-center gap-1.5 border-t border-[#eef4f1] pt-2.5 text-[0.62rem] font-bold text-[#1e6b5a]">
                <Check className="h-3.5 w-3.5" aria-hidden="true" />
                Pronto para imprimir ou enviar em PDF
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ */
/* Banner 3 — Serviços públicos, documentos e conveniência             */
/* ------------------------------------------------------------------ */

type BannerServicosProps = {
  className?: string;
};

const publicServices = [
  { icon: Key, title: "Senha Gov.br", description: "Recuperação e acesso à conta" },
  { icon: BookOpen, title: "Passaporte", description: "Solicitação e orientação" },
  { icon: Fish, title: "Licença de pescador amador", description: "Emissão e regularização" },
  { icon: CreditCard, title: "Carteira de visitante", description: "Documento para acesso" },
  { icon: Receipt, title: "Boletos e 2ª via", description: "Contas de consumo e comprovantes" },
  { icon: Printer, title: "Impressões", description: "Cópias, digitalização e apoio administrativo" },
];

export function BannerServicos({ className = "" }: BannerServicosProps) {
  return (
    <section
      id="banner-servicos"
      aria-labelledby="koura-servicos-title"
      className={`relative isolate overflow-hidden border-t border-[#e2ece8] bg-[#f4f8f6] ${className}`}
      style={{ ...bodyFont, ...servicesBackground }}
    >
      <div className={`${container} py-12 sm:py-16 lg:py-20`}>
        <div className="mx-auto max-w-[760px] text-left sm:text-center">
          <span className="inline-flex max-w-full items-center gap-2 rounded-full border border-[rgba(229,165,66,0.45)] bg-[rgba(229,165,66,0.14)] px-3 py-2 text-[0.7rem] font-extrabold uppercase leading-tight tracking-[0.07em] text-[#7a5410]">
            <Sparkles className="h-[15px] w-[15px] shrink-0" aria-hidden="true" />
            Serviços públicos &amp; conveniência
          </span>

          <h2
            id="koura-servicos-title"
            className="mt-4 text-[clamp(1.85rem,4.4vw,2.95rem)] font-extrabold leading-[1.07] tracking-[-0.035em] text-[#0a3d35]"
            style={displayFont}
          >
            Resolvemos o que{" "}
            <span className="text-[#298473]" style={highlightGreen}>
              parece complicado
            </span>
            .
          </h2>

          <p className="mt-5 max-w-[62ch] text-[clamp(0.98rem,1.35vw,1.08rem)] leading-[1.65] text-[#51645f] sm:mx-auto">
            Recuperação de senha Gov.br, passaporte, licença de pescador amador, carteira de
            visitante, boletos e 2ª via de contas — e impressões com qualidade.
          </p>
        </div>

        <ul className="mt-7 grid list-none grid-cols-1 gap-3.5 p-0 sm:mt-9 sm:grid-cols-2 lg:grid-cols-3" aria-label="Serviços públicos e documentos">
          {publicServices.map(({ icon: Icon, title, description }) => (
            <li
              key={title}
              className="flex min-w-0 items-start gap-3 rounded-2xl border border-[#e0e9e5] bg-white p-4 shadow-[0_12px_26px_-22px_rgba(10,61,53,0.4)] transition duration-200 hover:-translate-y-0.5 hover:border-[rgba(83,192,168,0.6)]"
            >
              <span
                aria-hidden="true"
                className="grid h-11 w-11 shrink-0 place-items-center rounded-xl border border-[rgba(83,192,168,0.32)] bg-gradient-to-br from-[#e9f7f2] to-[#d8efe8] text-[#1e6b5a]"
              >
                <Icon className="h-[21px] w-[21px]" />
              </span>
              <div className="min-w-0">
                <strong className="mb-0.5 block text-[0.98rem] font-extrabold leading-tight text-[#0a3d35]" style={displayFont}>
                  {title}
                </strong>
                <span className="block text-[0.79rem] leading-snug text-[#5b6b80]">{description}</span>
              </div>
            </li>
          ))}
        </ul>

        <div
          className="relative mt-6 flex flex-col items-stretch justify-between gap-4 overflow-hidden rounded-[20px] p-5 shadow-[0_26px_52px_-32px_rgba(10,61,53,0.7)] sm:mt-8 sm:flex-row sm:flex-wrap sm:items-center sm:p-7"
          style={servicesCtaBackground}
        >
          <span aria-hidden="true" className="pointer-events-none absolute -right-20 -top-44 h-[300px] w-[300px] rounded-full border border-[rgba(229,165,66,0.22)]" />
          <div className="relative z-[1] min-w-0 flex-1 basis-[260px]">
            <strong className="block text-[clamp(1.05rem,2vw,1.25rem)] font-extrabold leading-tight text-white" style={displayFont}>
              Não encontrou o que precisa?
            </strong>
            <span className="mt-1 block text-[0.84rem] leading-snug text-white/75">
              Envie os documentos pelo WhatsApp: orientamos o serviço e o documento necessário.
            </span>
          </div>
          <a
            className={`${btnGold} relative z-[1] w-full shrink-0 sm:w-auto`}
            href={KOURA_WA_LINKS.servicos}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={`Atendimento rápido no WhatsApp: ${KOURA_WHATSAPP_DISPLAY}`}
          >
            <WhatsAppIcon />
            Atendimento rápido no WhatsApp
          </a>
        </div>

        <p className="mt-5 flex flex-wrap items-center justify-center gap-x-2.5 gap-y-1.5 text-center text-[0.78rem] leading-relaxed text-[#5b6b80]">
          <Clock className="h-4 w-4 shrink-0 text-[#298473]" aria-hidden="true" />
          <strong className="font-semibold text-[#145342]">{KOURA_HOURS}</strong>
          <span aria-hidden="true">·</span>
          <span>{KOURA_WHATSAPP_DISPLAY}</span>
          <span aria-hidden="true">·</span>
          <span>{KOURA_HOURS_NOTE}</span>
        </p>
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ */
/* Banner 4 — Transição e confiança                                    */
/* ------------------------------------------------------------------ */

type BannerTransicaoProps = {
  className?: string;
};

const trustItems = [
  "Mesmo atendimento de confiança",
  "Praticidade de sempre",
  "Atendimento direto via WhatsApp",
  "Horário das 09:00 às 13:00",
];

export function BannerTransicao({ className = "" }: BannerTransicaoProps) {
  return (
    <section
      id="banner-transicao"
      aria-labelledby="koura-transicao-title"
      className={`relative isolate overflow-hidden text-white ${className}`}
      style={{ ...bodyFont, ...transitionBackground }}
    >
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 z-0" style={transitionGridPattern} />
      <div aria-hidden="true" className="pointer-events-none absolute -right-32 -top-44 z-0 h-[440px] w-[440px] rounded-full border border-[rgba(229,165,66,0.16)]" />
      <div aria-hidden="true" className="pointer-events-none absolute -bottom-[420px] -left-[280px] z-0 h-[660px] w-[660px] rounded-full border border-[rgba(83,192,168,0.14)]" />

      <div className={`${container} grid grid-cols-1 items-center gap-10 py-12 sm:py-16 lg:grid-cols-[minmax(0,0.86fr)_minmax(0,1.14fr)] lg:gap-16 lg:py-20`}>
        <div className="min-w-0">
          <div className="relative rounded-[22px] border border-white/20 bg-white/5 p-5 shadow-[0_30px_60px_-34px_rgba(0,0,0,0.6)] backdrop-blur-sm sm:mx-auto sm:max-w-[460px] sm:p-6 lg:mx-0 lg:max-w-none">
            <div className="flex items-center gap-2.5 sm:gap-3" role="img" aria-label="A antiga R&B Copiadora agora é Kōura Impressões">
              <span
                className="min-w-0 flex-1 rounded-[14px] border border-dashed border-white/25 bg-white/5 px-1.5 py-3 text-center text-[clamp(0.98rem,2.6vw,1.18rem)] font-extrabold leading-none tracking-[-0.01em] text-white/60"
                style={displayFont}
              >
                R&amp;B
                <small className="mt-1.5 block text-[0.57rem] font-bold uppercase tracking-[0.14em] text-white/40">
                  Copiadora
                </small>
              </span>
              <span aria-hidden="true" className="grid h-[30px] w-[30px] shrink-0 place-items-center rounded-full bg-[#e5a542] text-[#2a1f0f] shadow-[0_8px_18px_-8px_rgba(229,165,66,0.9)] sm:h-[34px] sm:w-[34px]">
                <ArrowRight className="h-[17px] w-[17px]" />
              </span>
              <span
                className="min-w-0 flex-1 rounded-[14px] border border-[rgba(229,165,66,0.55)] bg-gradient-to-br from-[rgba(229,165,66,0.2)] to-[rgba(229,165,66,0.07)] px-1.5 py-3 text-center text-[clamp(0.98rem,2.6vw,1.18rem)] font-extrabold leading-none tracking-[-0.01em] text-white"
                style={displayFont}
              >
                Kōura
                <small className="mt-1.5 block text-[0.57rem] font-bold uppercase tracking-[0.14em] text-[#ffe7ba]">
                  Impressões
                </small>
              </span>
            </div>
            <p className="mt-4 text-center text-[0.66rem] font-bold uppercase leading-snug tracking-[0.14em] text-white/55">
              Nova fase, mesma confiança
            </p>
          </div>
        </div>

        <div className="min-w-0">
          <span className="inline-flex max-w-full items-center gap-2 rounded-full border border-[rgba(229,165,66,0.42)] bg-[rgba(229,165,66,0.12)] px-3 py-2 text-[0.7rem] font-extrabold uppercase leading-tight tracking-[0.07em] text-[#ffe7ba]">
            <Sparkles className="h-[15px] w-[15px] shrink-0" aria-hidden="true" />
            Aviso de transição
          </span>

          <h2
            id="koura-transicao-title"
            className="mt-4 text-[clamp(1.85rem,4.4vw,2.95rem)] font-extrabold leading-[1.07] tracking-[-0.035em] text-white"
            style={displayFont}
          >
            A R&amp;B Copiadora agora é{" "}
            <span className="text-[#7fe0c8]" style={highlightAqua}>
              Kōura Impressões
            </span>
            .
          </h2>

          <p className="mt-5 max-w-[56ch] text-[clamp(0.98rem,1.35vw,1.08rem)] leading-[1.65] text-white/80">
            O nome mudou, o cuidado continua o mesmo. Você mantém a confiança e a praticidade de
            sempre, agora com uma identidade nova e atendimento direto pelo WhatsApp.
          </p>

          <ul className="mt-5 grid list-none grid-cols-1 gap-x-4 gap-y-2.5 p-0 sm:grid-cols-2">
            {trustItems.map((item) => (
              <li key={item} className="flex items-start gap-2.5 text-[0.84rem] font-semibold leading-snug text-white/90">
                <Check className="mt-px h-[18px] w-[18px] shrink-0 text-[#7fe0c8]" aria-hidden="true" />
                {item}
              </li>
            ))}
          </ul>

          <div className="mt-6 flex flex-col items-stretch gap-3 sm:flex-row sm:flex-wrap sm:items-center">
            <a
              className={`${btnWa} w-full sm:w-auto`}
              href={KOURA_WA_LINKS.transicao}
              target="_blank"
              rel="noopener noreferrer"
              aria-label={`Falar com a Kōura no WhatsApp: ${KOURA_WHATSAPP_DISPLAY}`}
            >
              <WhatsAppIcon />
              Falar com a Kōura no WhatsApp
            </a>

            <span className="inline-flex w-full max-w-full items-center gap-2.5 rounded-[14px] border border-white/20 bg-white/5 px-4 py-2.5 text-white sm:w-auto sm:rounded-full">
              <Clock className="h-[19px] w-[19px] shrink-0 text-[#ffe7ba]" aria-hidden="true" />
              <span className="min-w-0">
                <strong className="block whitespace-nowrap text-[0.82rem] font-bold leading-tight">{KOURA_HOURS}</strong>
                <span className="mt-px block text-[0.66rem] leading-tight text-white/60">
                  Exclusivo via WhatsApp · {KOURA_WHATSAPP_DISPLAY}
                </span>
              </span>
            </span>
          </div>
        </div>
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ */
/* Export padrão                                                       */
/* ------------------------------------------------------------------ */

const KouraBanners = {
  BannerHero,
  BannerCurriculo,
  BannerServicos,
  BannerTransicao,
};

export default KouraBanners;
