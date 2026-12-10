"use client";

import { useSession, signOut } from "next-auth/react";
import { usePathname, useRouter } from "next/navigation";
import Link from "next/link";
import { useState, useEffect } from "react";
import AdminLoginForm from "@/components/auth/AdminLoginForm";
import SidebarNav, { type NavGroup, type NavItem } from "@/components/painel/SidebarNav";

const OWNER_EMAIL = "grupomercatta@gmail.com";

const menuGroups: NavGroup[] = [
   { id: "geral", label: "Visão Geral", icon: "📊", items: [
      { href: "/painel", label: "Dashboard", icon: "📊" },
      { href: "/painel/reservas", label: "Reservas", icon: "📋" },
      { href: "/painel/relatorios", label: "Relatórios", icon: "📑" },
      { href: "/painel/movimentacoes", label: "Base de Movimentações", icon: "📒" },
      { href: "/painel/jornada", label: "Jornada do Cliente", icon: "🗺️" },
      { href: "/painel/analytics", label: "Analytics & Insights", icon: "📈" },
   ] },
   { id: "comercial", label: "Comercial & Vendas", icon: "💼", items: [
      { href: "/painel/vendedores", label: "Vendedores", icon: "🧑‍💼" },
      { href: "/painel/vendedores/vendas", label: "Vendas & Comissões Vendedores", icon: "🧾" },
      { href: "/painel/comissoes", label: "Comissões", icon: "💰" },
      { href: "/painel/comissoes-xrs", label: "Comissões XRS (NET)", icon: "📊" },
      { href: "/painel/cupons", label: "Cupons & Parceiros", icon: "🎟️" },
      { href: "/painel/margem", label: "Margem ETO", icon: "💹" },
   ] },
   { id: "produtos", label: "Produtos & Frota", icon: "🚗", items: [
      { href: "/painel/promocoes", label: "Promoções", icon: "🏷️" },
      { href: "/painel/extras", label: "Extras & Proteções", icon: "🛡️" },
      { href: "/painel/frota", label: "Fotos da Frota", icon: "🚗" },
      { href: "/painel/fidelidade", label: "Programas Fidelidade", icon: "✈️" },
   ] },
   { id: "comunicacao", label: "Comunicação", icon: "💬", items: [
      { href: "/comunicado", label: "Central de Comunicados (CIO)", icon: "📢" },
      { href: "/painel/whatsapp", label: "WhatsApp Automático", icon: "📲" },
      { href: "/painel/config-email", label: "E-mails Automáticos", icon: "✉️" },
      { href: "/painel/resumo-email", label: "Resumo dos E-mails", icon: "📧" },
   ] },
   { id: "conteudo", label: "Conteúdo & Site", icon: "🌐", items: [
      { href: "/painel/seo", label: "SEO & GEO Engine", icon: "🔎" },
      { href: "/painel/conteudo-site", label: "Conteúdo do Site", icon: "🌐" },
      { href: "/painel/termos", label: "Termos e Condições", icon: "📜" },
      { href: "/painel/resumo-checkout", label: "Resumo do Checkout", icon: "🧾" },
      { href: "/painel/erros-reserva", label: "Erros de Reserva (CMS)", icon: "⚠️" },
   ] },
   { id: "sistema", label: "Sistema & Dev", icon: "⚙️", items: [
      { href: "/painel/usuarios", label: "Gestão de Usuários", icon: "👥" },
      { href: "/painel/config", label: "Config Pagamento", icon: "💳" },
      { href: "/painel/tags", label: "Tags & Rastreamento", icon: "🏁" },
      { href: "/painel/xrs-monitor", label: "Monitor XRS", icon: "🛰️" },
      { href: "/painel/mcp", label: "Central MCP (IA)", icon: "🔌" },
      { href: "/painel/logs-xrs", label: "XRS Debugger", icon: "🔍" },
      { href: "/painel/logs", label: "Logs Cielo", icon: "📄" },
      { href: "/painel/chamados", label: "Chamados Dev", icon: "🎫" },
      { href: "/painel/manutencao", label: "Modo Manutenção", icon: "🚧" },
   ] },
];


// Menu restrito do perfil Vendedor
const sellerLinks: NavItem[] = [
   { href: "/painel/vendedores/vendas", label: "Minhas Vendas", icon: "🧾" },
   { href: "/", label: "Fazer uma venda", icon: "🚗" },
];

// Quick access items for mobile bottom tab bar
const bottomTabItems = [
   { href: "/painel", label: "Home", icon: "📊" },
   { href: "/painel/reservas", label: "Reservas", icon: "📋" },
   { href: "/painel/relatorios", label: "Relatórios", icon: "📑" },
   { href: "/painel/jornada", label: "Jornada", icon: "🗺️" },
];

export default function PainelLayout({ children }: { children: React.ReactNode }) {
   const { data: session, status } = useSession();
   const pathname = usePathname();
   const router = useRouter();
   const [isSeller, setIsSeller] = useState(false);
   const [isSellerAdmin, setIsSellerAdmin] = useState(false);
   const [sidebarOpen, setSidebarOpen] = useState(true);
   const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
   const [showLoginModal, setShowLoginModal] = useState(false);
   const [authorized, setAuthorized] = useState(false);
   const [checking, setChecking] = useState(true);

   // Close mobile menu on route change
   useEffect(() => {
      setMobileMenuOpen(false);
   }, [pathname]);

   useEffect(() => {
      if (status === "loading") return;
      if (!session?.user?.email) {
         setChecking(false);
         return;
      }

      let cancelled = false;
      const applyRole = (roleRaw: string | undefined, userStatus?: string) => {
         if (cancelled) return;
         const email = (session.user?.email || "").trim().toLowerCase();
         const role = String(roleRaw || "").toUpperCase();
         const isOwnerFallback = email === OWNER_EMAIL;

         if (userStatus === "BLOCKED") {
            setIsSeller(false);
            setIsSellerAdmin(false);
            setAuthorized(false);
            setChecking(false);
            return;
         }

         if (isOwnerFallback || role === "ADMIN" || role === "VENDEDOR_ADMIN") {
            setIsSeller(false);
            setIsSellerAdmin(role === "VENDEDOR_ADMIN" || (isOwnerFallback && role === "VENDEDOR"));
            setAuthorized(true);
            setChecking(false);
            return;
         }

         if (role === "VENDEDOR") {
            setIsSeller(true);
            setIsSellerAdmin(false);
            setAuthorized(true);
            setChecking(false);
            return;
         }

         setIsSeller(false);
         setIsSellerAdmin(false);
         setAuthorized(false);
         setChecking(false);
      };

      // Consulta o papel atualizado direto no banco para refletir mudanças imediatas em /painel/usuarios
      fetch("/api/auth/me")
         .then((r) => (r.ok ? r.json() : null))
         .then((me) => {
            if (me && me.role) applyRole(me.role, me.status);
            else applyRole((session.user as any).role);
         })
         .catch(() => applyRole((session.user as any).role));

      return () => { cancelled = true; };
   }, [session, status]);

   // Apenas Vendedor só acessa o seu painel de comissão (/painel/vendedores/vendas)
   useEffect(() => {
      if (isSeller && pathname !== "/painel/vendedores/vendas") {
         router.replace("/painel/vendedores/vendas");
      }
   }, [isSeller, pathname, router]);

   const navGroups: NavGroup[] = isSeller ? [{ id: "vendedor", label: "Menu", icon: "🧾", items: sellerLinks }] : menuGroups;
   const tabItems = isSeller ? sellerLinks : bottomTabItems;

   if (status === "loading" || checking) {
      return (
         <div className="min-h-screen bg-gray-950 flex items-center justify-center">
            <div className="text-center">
               <div className="w-12 h-12 border-4 border-green-500 border-t-transparent rounded-full animate-spin mx-auto mb-4"></div>
               <p className="text-gray-400 font-medium">Verificando acesso...</p>
            </div>
         </div>
      );
   }

   if (!session?.user) {
      return <AdminLoginForm />;
   }

   if (!authorized) {
      return (
         <div className="min-h-screen bg-gray-950 flex items-center justify-center p-4">
            <div className="bg-gray-900 border border-red-900/50 rounded-2xl p-8 md:p-10 text-center max-w-md w-full shadow-2xl">
               <div className="w-16 h-16 bg-red-600/20 rounded-full flex items-center justify-center mx-auto mb-6">
                  <svg className="w-8 h-8 text-red-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                     <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M18.364 18.364A9 9 0 005.636 5.636m12.728 12.728A9 9 0 015.636 5.636m12.728 12.728L5.636 5.636"></path>
                  </svg>
               </div>
               <h1 className="text-xl md:text-2xl font-black text-white mb-2">Acesso Negado</h1>
               <p className="text-gray-400 text-sm mb-4">Sua conta ({session.user.email}) não possui permissão de administrador.</p>
               <button onClick={() => signOut({ callbackUrl: "/" })} className="w-full bg-gray-800 hover:bg-gray-700 text-white font-bold py-3 px-6 rounded-lg transition-colors">
                  Sair
               </button>
            </div>
         </div>
      );
   }

   return (
      <div className="flex h-[100dvh] bg-gray-950 overflow-hidden">
         {/* Desktop Sidebar */}
         <aside className={`hidden md:flex ${sidebarOpen ? 'w-64' : 'w-20'} bg-gray-900 border-r border-gray-800 flex-col transition-all duration-300 shrink-0`}>
            {/* Logo */}
            <div className="h-16 flex items-center justify-between px-4 border-b border-gray-800">
               {sidebarOpen && (
                  <Link href="/" className="flex items-center gap-2">
                     <div className="bg-green-600 px-2 py-1 rounded">
                        <img src="/logo.jpg" alt="Europcar" className="h-6 object-contain" />
                     </div>
                  </Link>
               )}
               <button onClick={() => setSidebarOpen(!sidebarOpen)} className="text-gray-400 hover:text-white p-1.5 rounded-lg hover:bg-gray-800 transition-colors">
                  <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                     <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d={sidebarOpen ? "M11 19l-7-7 7-7m8 14l-7-7 7-7" : "M13 5l7 7-7 7M5 5l7 7-7 7"}></path>
                  </svg>
               </button>
            </div>

            {/* Navigation */}
            <nav className="flex-1 py-4 px-3 space-y-1 overflow-y-auto">
               {sidebarOpen && isSeller && <p className="text-[10px] font-bold text-gray-500 uppercase tracking-wider px-3 mb-3">Menu Principal</p>}
                <SidebarNav groups={navGroups} pathname={pathname} collapsed={!sidebarOpen} flat={isSeller} />
            </nav>

            {/* User Info */}
            <div className="p-3 border-t border-gray-800">
               <div className={`flex items-center ${sidebarOpen ? 'gap-3' : 'justify-center'} px-2 py-2`}>
                  <div className="w-8 h-8 rounded-full bg-green-600 flex items-center justify-center text-white font-bold text-sm shrink-0">
                     {(session.user.name || session.user.email || "A")[0].toUpperCase()}
                  </div>
                  {sidebarOpen && (
                     <div className="flex-1 min-w-0">
                        <p className="text-sm font-bold text-white truncate">{session.user.name || "Admin"}</p>
                        <p className="text-[11px] text-gray-500 truncate">{session.user.email}</p>
                     </div>
                  )}
               </div>
               {sidebarOpen && (
                  <button onClick={() => signOut({ callbackUrl: "/" })} className="w-full mt-2 text-xs font-bold text-gray-500 hover:text-red-400 py-2 rounded-lg hover:bg-gray-800 transition-all">
                     Sair da conta
                  </button>
               )}
            </div>
         </aside>

         {/* Mobile Slide-out Menu */}
         {mobileMenuOpen && (
            <div className="fixed inset-0 z-50 md:hidden">
               <div className="backdrop-overlay" onClick={() => setMobileMenuOpen(false)} />
               <div className="fixed top-0 left-0 w-[280px] h-full bg-gray-900 z-50 shadow-2xl flex flex-col">
                  {/* Header */}
                  <div className="h-14 flex items-center justify-between px-4 border-b border-gray-800">
                     <Link href="/" className="flex items-center gap-2">
                        <div className="bg-green-600 px-2 py-1 rounded">
                           <img src="/logo.jpg" alt="Europcar" className="h-5 object-contain" />
                        </div>
                     </Link>
                     <button onClick={() => setMobileMenuOpen(false)} className="w-9 h-9 flex items-center justify-center rounded-lg hover:bg-gray-800 text-gray-400">
                        <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                           <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M6 18L18 6M6 6l12 12" />
                        </svg>
                     </button>
                  </div>

                  {/* Nav Links */}
                  <nav className="flex-1 py-3 px-2 space-y-0.5 overflow-y-auto">
                     <SidebarNav groups={navGroups} pathname={pathname} flat={isSeller} mobile />
                  </nav>

                  {/* User section */}
                  <div className="p-3 border-t border-gray-800">
                     <div className="flex items-center gap-3 px-2 py-2">
                        <div className="w-8 h-8 rounded-full bg-green-600 flex items-center justify-center text-white font-bold text-sm shrink-0">
                           {(session.user.name || session.user.email || "A")[0].toUpperCase()}
                        </div>
                        <div className="flex-1 min-w-0">
                           <p className="text-sm font-bold text-white truncate">{session.user.name || "Admin"}</p>
                           <p className="text-[11px] text-gray-500 truncate">{session.user.email}</p>
                        </div>
                     </div>
                     <button onClick={() => signOut({ callbackUrl: "/" })} className="w-full mt-2 text-xs font-bold text-gray-500 hover:text-red-400 py-2.5 rounded-lg hover:bg-gray-800 transition-all">
                        Sair da conta
                     </button>
                  </div>
               </div>
            </div>
         )}

         {/* Main Content */}
         <main className="flex-1 flex flex-col overflow-hidden">
            {/* Top Bar */}
            <header className="h-14 md:h-16 bg-gray-900/50 backdrop-blur-xl border-b border-gray-800 flex items-center justify-between px-4 md:px-6 shrink-0">
               <div className="flex items-center gap-3">
                  {/* Mobile hamburger */}
                  <button
                     onClick={() => setMobileMenuOpen(true)}
                     className="md:hidden w-9 h-9 flex items-center justify-center rounded-lg hover:bg-gray-800 text-gray-400"
                  >
                     <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M4 6h16M4 12h16M4 18h16" />
                     </svg>
                  </button>
                  <h1 className="text-white font-bold text-base md:text-lg">{isSeller ? "Painel de Comissões" : "Painel Administrativo"}</h1>
                  <span className={`text-[10px] px-2 py-0.5 rounded-full font-bold uppercase hidden sm:inline ${isSellerAdmin ? "bg-amber-500/20 text-amber-400" : "bg-green-600/20 text-green-400"}`}>
                     {isSeller ? "Vendedor" : isSellerAdmin ? "Vendedor + Admin" : "Admin"}
                  </span>
               </div>
               <div className="flex items-center gap-4">
                  <Link href="/" className="text-xs md:text-sm text-gray-400 hover:text-white transition-colors font-medium" target="_blank">
                     Ver site →
                  </Link>
               </div>
            </header>

            {/* Page Content - with bottom padding for mobile bottom tab */}
            <div className="flex-1 overflow-y-auto p-4 md:p-6 bg-gray-950 pb-20 md:pb-6">
               {isSeller && pathname !== "/painel/vendedores/vendas" ? (
                  <div className="py-16 text-center text-gray-400 text-sm">Redirecionando para o seu painel de comissões...</div>
               ) : (
                  children
               )}
            </div>
         </main>

         {/* Mobile Bottom Tab Bar */}
         <div className="fixed bottom-0 left-0 right-0 md:hidden bg-gray-900/95 backdrop-blur-xl border-t border-gray-800 z-40 safe-bottom">
            <div className="flex items-center justify-around h-14">
               {tabItems.map(item => {
                  const isActive = pathname === item.href;
                  return (
                     <Link
                        key={item.href}
                        href={item.href}
                        className={`flex flex-col items-center justify-center flex-1 h-full transition-colors ${
                           isActive ? "text-green-400" : "text-gray-500"
                        }`}
                     >
                        <span className="text-lg mb-0.5">{item.icon}</span>
                        <span className="text-[10px] font-bold">{item.label}</span>
                     </Link>
                  );
               })}
               {/* More button */}
               <button
                  onClick={() => setMobileMenuOpen(true)}
                  className="flex flex-col items-center justify-center flex-1 h-full text-gray-500"
               >
                  <span className="text-lg mb-0.5">☰</span>
                  <span className="text-[10px] font-bold">Mais</span>
               </button>
            </div>
         </div>
      </div>
   );
}
