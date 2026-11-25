"use client";

import { useState, useEffect } from "react";

const ROLE_META: Record<string, { label: string; badgeClass: string; desc: string }> = {
   USER: {
      label: "Usuário Comum",
      badgeClass: "bg-gray-700 text-gray-300",
      desc: "Cliente comum do site (sem acesso ao painel administrativo; pode gerar link de pagamento sem comissão).",
   },
   VENDEDOR: {
      label: "Apenas Vendedor",
      badgeClass: "bg-emerald-500/20 text-emerald-400",
      desc: "Atua como vendedor com comissão e tem acesso EXCLUSIVO ao seu painel de comissão (Minhas Vendas).",
   },
   VENDEDOR_ADMIN: {
      label: "Vendedor + Admin",
      badgeClass: "bg-amber-500/20 text-amber-400",
      desc: "Atua como vendedor com comissão nas vendas e possui acesso TOTAL a todas as áreas do Painel Administrativo.",
   },
   ADMIN: {
      label: "Administrador",
      badgeClass: "bg-purple-500/20 text-purple-400",
      desc: "Acesso total ao Painel Administrativo, sem vínculo de vendedor e sem geração de comissões.",
   },
};

export default function PainelUsuarios() {
   const [users, setUsers] = useState<any[]>([]);
   const [loading, setLoading] = useState(true);
   const [search, setSearch] = useState("");
   const [filterRole, setFilterRole] = useState("ALL");
   const [filterStatus, setFilterStatus] = useState("ALL");
   const [editingUser, setEditingUser] = useState<any>(null);
   const [newPassword, setNewPassword] = useState("");
   const [newName, setNewName] = useState("");
   const [newEmail, setNewEmail] = useState("");
   const [editRole, setEditRole] = useState("USER");
   const [editCommissionType, setEditCommissionType] = useState("PERCENTAGE");
   const [editCommissionValue, setEditCommissionValue] = useState("5");
   const [editPixKey, setEditPixKey] = useState("");
   const [syncReservations, setSyncReservations] = useState(true);
   const [saving, setSaving] = useState(false);
   
   // Create User
   const [showCreateModal, setShowCreateModal] = useState(false);
   const [createName, setCreateName] = useState("");
   const [createEmail, setCreateEmail] = useState("");
   const [createPassword, setCreatePassword] = useState("");
   const [createRole, setCreateRole] = useState("USER");
   const [createCommissionType, setCreateCommissionType] = useState("PERCENTAGE");
   const [createCommissionValue, setCreateCommissionValue] = useState("5");
   const [createPixKey, setCreatePixKey] = useState("");

   const [toast, setToast] = useState<{ message: string; type: "success" | "error" } | null>(null);
   const [historyUser, setHistoryUser] = useState<any>(null);
   const [historyData, setHistoryData] = useState<any[]>([]);
   const [historyLoading, setHistoryLoading] = useState(false);

   const showToast = (message: string, type: "success" | "error" = "success") => {
      setToast({ message, type });
      setTimeout(() => setToast(null), 3000);
   };

   const openEditModal = (u: any) => {
      setEditingUser(u);
      setNewName(u.name || "");
      setNewEmail(u.email || "");
      setEditRole(u.role || "USER");
      setEditCommissionType(u.commissionType || "PERCENTAGE");
      setEditCommissionValue(String(u.commissionValue ?? 5));
      setEditPixKey(u.pixKey || "");
      setNewPassword("");
      setSyncReservations(true);
   };

   const closeEditModal = () => {
      setEditingUser(null);
      setNewPassword("");
      setNewName("");
      setNewEmail("");
      setEditRole("USER");
      setEditCommissionType("PERCENTAGE");
      setEditCommissionValue("5");
      setEditPixKey("");
      setSyncReservations(true);
   };

   const fetchUsers = async () => {
      try {
         const res = await fetch("/api/admin/users");
         const data = await res.json();
         setUsers(Array.isArray(data) ? data : []);
      } catch (e) {
         console.error(e);
      } finally {
         setLoading(false);
      }
   };

   useEffect(() => { fetchUsers(); }, []);

   const filteredUsers = users.filter(u => {
      const matchSearch = !search || 
         (u.name || "").toLowerCase().includes(search.toLowerCase()) ||
         (u.email || "").toLowerCase().includes(search.toLowerCase());
      const matchRole = filterRole === "ALL" || u.role === filterRole;
      const matchStatus = filterStatus === "ALL" || (u.status || "ACTIVE") === filterStatus;
      return matchSearch && matchRole && matchStatus;
   });

   const handleUpdateUser = async (userId: string, updates: any) => {
      setSaving(true);
      try {
         const res = await fetch(`/api/admin/users/${userId}`, {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(updates),
         });
         const data = await res.json().catch(() => ({}));
         if (res.ok) {
            let msg = "Usuário atualizado com sucesso!";
            if (data.emailChanged && typeof data.syncedReservationsCount === 'number' && data.syncedReservationsCount > 0) {
               msg += ` (${data.syncedReservationsCount} reserva(s) atualizada(s) para o novo e-mail)`;
            }
            showToast(msg);
            fetchUsers();
            closeEditModal();
         } else {
            showToast(data.error || "Erro ao atualizar", "error");
         }
      } catch (e) {
         showToast("Erro de conexão", "error");
      } finally {
         setSaving(false);
      }
   };

   const handleCreateUser = async (e: React.FormEvent) => {
      e.preventDefault();
      setSaving(true);
      try {
         const isSeller = createRole === "VENDEDOR" || createRole === "VENDEDOR_ADMIN";
         const payload: any = {
            name: createName,
            email: createEmail,
            password: createPassword,
            role: createRole,
            ...(isSeller ? {
               commissionType: createCommissionType,
               commissionValue: Number(String(createCommissionValue).replace(",", ".")) || 0,
               pixKey: createPixKey || null,
            } : {}),
         };
         const res = await fetch("/api/admin/users", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(payload),
         });
         if (res.ok) {
            showToast("Usuário criado com sucesso!");
            fetchUsers();
            setShowCreateModal(false);
            setCreateName("");
            setCreateEmail("");
            setCreatePassword("");
            setCreateRole("USER");
            setCreateCommissionType("PERCENTAGE");
            setCreateCommissionValue("5");
            setCreatePixKey("");
         } else {
            const data = await res.json();
            showToast(data.error || "Erro ao criar", "error");
         }
      } catch (e) {
         showToast("Erro de conexão", "error");
      } finally {
         setSaving(false);
      }
   };

   const handleDeleteUser = async (userId: string, email: string) => {
      if (!confirm(`Tem certeza que deseja EXCLUIR permanentemente o usuário ${email}? Esta ação não pode ser desfeita.`)) return;
      
      try {
         const res = await fetch(`/api/admin/users/${userId}`, { method: "DELETE" });
         if (res.ok) {
            showToast("Usuário excluído com sucesso!");
            fetchUsers();
         } else {
            showToast("Erro ao excluir", "error");
         }
      } catch (e) {
         showToast("Erro de conexão", "error");
      }
   };

   const handleToggleBlock = async (user: any) => {
      const newStatus = (user.status || "ACTIVE") === "ACTIVE" ? "BLOCKED" : "ACTIVE";
      const action = newStatus === "BLOCKED" ? "BLOQUEAR" : "DESBLOQUEAR";
      if (!confirm(`Deseja ${action} o usuário ${user.email}?`)) return;
      await handleUpdateUser(user.id, { status: newStatus });
   };

   const handleShowHistory = async (user: any) => {
      setHistoryUser(user);
      setHistoryData([]);
      setHistoryLoading(true);
      try {
         const res = await fetch(`/api/admin/reservations?search=${encodeURIComponent(user.email)}&status=ALL&limit=100`);
         const data = await res.json();
         setHistoryData(data.reservations || data || []);
      } catch (e) {
         console.error(e);
      } finally {
         setHistoryLoading(false);
      }
   };

   return (
      <div className="space-y-6">
         {/* Toast */}
         {toast && (
            <div className={`fixed top-4 right-4 z-50 px-5 py-3 rounded-lg shadow-2xl font-bold text-sm animate-pulse ${
               toast.type === "success" ? "bg-green-600 text-white" : "bg-red-600 text-white"
            }`}>
               {toast.message}
            </div>
         )}

         {/* Header */}
         <div className="flex items-center justify-between">
            <div>
               <h1 className="text-2xl font-black text-white">Gestão de Usuários</h1>
               <p className="text-gray-400 text-sm mt-1">Gerencie todos os usuários da plataforma</p>
            </div>
            <div className="flex items-center gap-3">
               <span className="bg-gray-800 text-gray-300 px-3 py-1.5 rounded-lg text-xs font-bold">{filteredUsers.length} usuários</span>
               <button 
                 type="button"
                 onClick={async () => {
                   try {
                     const res = await fetch("/api/admin/users/export");
                     if (!res.ok) {
                       const err = await res.json().catch(() => ({}));
                       showToast(err.error || "Exportação não realizada.", "error");
                       return;
                     }
                     const blob = await res.blob();
                     const url = window.URL.createObjectURL(blob);
                     const a = document.createElement("a");
                     a.href = url;
                     a.download = `usuarios_reservas_${new Date().toISOString().split("T")[0]}.csv`;
                     document.body.appendChild(a);
                     a.click();
                     a.remove();
                     window.URL.revokeObjectURL(url);
                   } catch {
                     showToast("Erro ao exportar CSV.", "error");
                   }
                 }}
                 className="bg-blue-600 hover:bg-blue-500 text-white px-4 py-2 rounded-lg text-sm font-bold flex items-center gap-2 transition-colors"
               >
                 <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 10v6m0 0l-3-3m3 3l3-3m2 8H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z"></path></svg>
                 Exportar CSV
               </button>
               <button 
                 onClick={() => setShowCreateModal(true)}
                 className="bg-green-600 hover:bg-green-500 text-white px-4 py-2 rounded-lg text-sm font-bold flex items-center gap-2 transition-colors"
               >
                 <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 4v16m8-8H4"></path></svg>
                 Criar Usuário
               </button>
            </div>
         </div>

         {/* Filters */}
         <div className="bg-gray-900 border border-gray-800 rounded-xl p-4">
            <div className="flex flex-wrap items-center gap-4">
               {/* Search */}
               <div className="flex-1 min-w-[200px]">
                  <div className="relative">
                     <svg className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-gray-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z"></path>
                     </svg>
                     <input
                        type="text"
                        placeholder="Buscar por nome ou email..."
                        value={search}
                        onChange={e => setSearch(e.target.value)}
                        className="w-full bg-gray-800 border border-gray-700 rounded-lg pl-10 pr-4 py-2.5 text-sm text-white placeholder-gray-500 outline-none focus:border-green-600 transition-colors"
                     />
                  </div>
               </div>
               {/* Role Filter */}
               <select value={filterRole} onChange={e => setFilterRole(e.target.value)} className="bg-gray-800 border border-gray-700 rounded-lg px-3 py-2.5 text-sm text-white outline-none focus:border-green-600">
                  <option value="ALL">Todos os papéis</option>
                  <option value="USER">Usuário Comum</option>
                  <option value="VENDEDOR">Apenas Vendedor</option>
                  <option value="VENDEDOR_ADMIN">Vendedor + Admin</option>
                  <option value="ADMIN">Administrador</option>
               </select>
               {/* Status Filter */}
               <select value={filterStatus} onChange={e => setFilterStatus(e.target.value)} className="bg-gray-800 border border-gray-700 rounded-lg px-3 py-2.5 text-sm text-white outline-none focus:border-green-600">
                  <option value="ALL">Todos os status</option>
                  <option value="ACTIVE">Ativos</option>
                  <option value="BLOCKED">Bloqueados</option>
               </select>
            </div>
         </div>

         {/* Users Table */}
         <div className="bg-gray-900 border border-gray-800 rounded-xl overflow-hidden">
            <div className="overflow-x-auto">
               <table className="w-full text-sm text-left">
                  <thead className="bg-gray-800/50 border-b border-gray-700">
                     <tr>
                        <th className="px-5 py-4 text-[10px] font-bold text-gray-400 uppercase tracking-wider">Usuário</th>
                        <th className="px-5 py-4 text-[10px] font-bold text-gray-400 uppercase tracking-wider">Papel</th>
                        <th className="px-5 py-4 text-[10px] font-bold text-gray-400 uppercase tracking-wider">Status</th>
                        <th className="px-5 py-4 text-[10px] font-bold text-gray-400 uppercase tracking-wider">Cadastro</th>
                        <th className="px-5 py-4 text-[10px] font-bold text-gray-400 uppercase tracking-wider text-right">Ações</th>
                     </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-800/50">
                     {loading && (
                        <tr><td colSpan={5} className="text-center py-10">
                           <div className="w-8 h-8 border-4 border-green-500 border-t-transparent rounded-full animate-spin mx-auto"></div>
                        </td></tr>
                     )}
                     {!loading && filteredUsers.length === 0 && (
                        <tr><td colSpan={5} className="text-center py-10 text-gray-500">Nenhum usuário encontrado.</td></tr>
                     )}
                     {!loading && filteredUsers.map(u => (
                        <tr key={u.id} className="hover:bg-gray-800/30 transition-colors">
                           <td className="px-5 py-4">
                              <div className="flex items-center gap-3">
                                 <div className={`w-9 h-9 rounded-full flex items-center justify-center font-bold text-sm shrink-0 ${
                                    (u.status || "ACTIVE") === "BLOCKED" ? "bg-red-900/50 text-red-400" : "bg-green-900/50 text-green-400"
                                 }`}>
                                    {(u.name || u.email || "?")[0].toUpperCase()}
                                 </div>
                                 <div>
                                    <p className="font-bold text-white">{u.name || "Sem nome"}</p>
                                    <p className="text-xs text-gray-500">{u.email}</p>
                                 </div>
                              </div>
                           </td>
                           <td className="px-5 py-4">
                              <span className={`text-[10px] font-bold uppercase px-2 py-1 rounded ${(ROLE_META[u.role || "USER"] || ROLE_META.USER).badgeClass}`}>
                                 {(ROLE_META[u.role || "USER"] || ROLE_META.USER).label}
                              </span>
                              {(u.role === "VENDEDOR" || u.role === "VENDEDOR_ADMIN") && (
                                 <p className="text-[10px] text-gray-500 mt-1">
                                    Comissão: {u.commissionType === "FIXED" ? `R$ ${Number(u.commissionValue || 0).toFixed(2).replace(".", ",")}` : `${u.commissionValue ?? 0}%`}
                                 </p>
                              )}
                           </td>
                           <td className="px-5 py-4">
                              <span className={`text-[10px] font-bold uppercase px-2 py-1 rounded flex items-center gap-1 w-fit ${
                                 (u.status || "ACTIVE") === "ACTIVE"
                                    ? "bg-green-500/20 text-green-400"
                                    : "bg-red-500/20 text-red-400"
                              }`}>
                                 <span className={`w-1.5 h-1.5 rounded-full ${(u.status || "ACTIVE") === "ACTIVE" ? "bg-green-500" : "bg-red-500"}`}></span>
                                 {(u.status || "ACTIVE") === "ACTIVE" ? "Ativo" : "Bloqueado"}
                              </span>
                           </td>
                           <td className="px-5 py-4 text-xs text-gray-500">
                              {u.createdAt ? new Date(u.createdAt).toLocaleDateString("pt-BR") : "—"}
                           </td>
                           <td className="px-5 py-4">
                              <div className="flex items-center gap-2 justify-end">
                                 {/* History */}
                                 <button onClick={() => handleShowHistory(u)} className="p-1.5 rounded-lg bg-gray-800 hover:bg-blue-900/50 text-gray-400 hover:text-blue-400 transition-colors" title="Histórico de Compras">
                                    <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2" /></svg>
                                 </button>
                                 {/* Edit / Link Seller */}
                                 <button onClick={() => openEditModal(u)} className="p-1.5 rounded-lg bg-gray-800 hover:bg-gray-700 text-gray-400 hover:text-white transition-colors" title="Editar / Vincular como Vendedor">
                                    <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M15.232 5.232l3.536 3.536m-2.036-5.036a2.5 2.5 0 113.536 3.536L6.5 21.036H3v-3.572L16.732 3.732z"></path></svg>
                                 </button>
                                 {/* Toggle Block */}
                                 <button onClick={() => handleToggleBlock(u)} className={`p-1.5 rounded-lg transition-colors ${(u.status || "ACTIVE") === "BLOCKED" ? "bg-yellow-900/50 hover:bg-yellow-800/50 text-yellow-400" : "bg-gray-800 hover:bg-gray-700 text-gray-400 hover:text-yellow-400"}`} title={(u.status || "ACTIVE") === "BLOCKED" ? "Desbloquear" : "Bloquear"}>
                                    <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d={(u.status || "ACTIVE") === "BLOCKED" ? "M8 11V7a4 4 0 118 0m-4 8v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2z" : "M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z"}></path></svg>
                                 </button>
                                 {/* Delete */}
                                 <button onClick={() => handleDeleteUser(u.id, u.email)} className="p-1.5 rounded-lg bg-gray-800 hover:bg-red-900/50 text-gray-400 hover:text-red-400 transition-colors" title="Excluir">
                                    <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16"></path></svg>
                                 </button>
                              </div>
                           </td>
                        </tr>
                     ))}
                  </tbody>
               </table>
            </div>
         </div>

         {/* Create User Modal */}
         {showCreateModal && (
            <div className="fixed inset-0 bg-black/70 backdrop-blur-sm z-50 flex items-center justify-center p-4">
               <div className="bg-gray-900 border border-gray-700 rounded-2xl w-full max-w-lg max-h-[92vh] overflow-y-auto shadow-2xl">
                  <div className="flex items-center justify-between px-6 py-4 border-b border-gray-800">
                     <h2 className="text-lg font-black text-white">Criar Novo Usuário</h2>
                     <button onClick={() => setShowCreateModal(false)} className="text-gray-500 hover:text-white transition-colors">
                        <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M6 18L18 6M6 6l12 12"></path></svg>
                     </button>
                  </div>
                  <form onSubmit={handleCreateUser}>
                    <div className="p-6 space-y-4">
                       <div>
                          <label className="block text-xs font-bold text-gray-400 uppercase mb-2">Nome Completo</label>
                          <input type="text" required value={createName} onChange={e => setCreateName(e.target.value)} className="w-full bg-gray-800 border border-gray-700 rounded-lg px-4 py-3 text-sm text-white placeholder-gray-500 outline-none focus:border-green-600" placeholder="Nome do usuário" />
                       </div>
                       <div>
                          <label className="block text-xs font-bold text-gray-400 uppercase mb-2">E-mail</label>
                          <input type="email" required value={createEmail} onChange={e => setCreateEmail(e.target.value)} className="w-full bg-gray-800 border border-gray-700 rounded-lg px-4 py-3 text-sm text-white placeholder-gray-500 outline-none focus:border-green-600" placeholder="usuario@email.com" />
                       </div>
                       <div>
                          <label className="block text-xs font-bold text-gray-400 uppercase mb-2">Senha</label>
                          <input type="password" required minLength={6} value={createPassword} onChange={e => setCreatePassword(e.target.value)} className="w-full bg-gray-800 border border-gray-700 rounded-lg px-4 py-3 text-sm text-white placeholder-gray-500 outline-none focus:border-green-600" placeholder="Mínimo 6 caracteres" />
                       </div>
                       <div>
                          <label className="block text-xs font-bold text-gray-400 uppercase mb-2">Papel (Role)</label>
                          <select value={createRole} onChange={e => setCreateRole(e.target.value)} className="w-full bg-gray-800 border border-gray-700 rounded-lg px-4 py-3 text-sm text-white outline-none focus:border-green-600">
                             <option value="USER">Usuário Comum</option>
                             <option value="VENDEDOR">Apenas Vendedor</option>
                             <option value="VENDEDOR_ADMIN">Vendedor + Administrador</option>
                             <option value="ADMIN">Administrador</option>
                          </select>
                          <p className="text-[10px] text-gray-500 mt-1">{(ROLE_META[createRole] || ROLE_META.USER).desc}</p>
                       </div>
                       {(createRole === "VENDEDOR" || createRole === "VENDEDOR_ADMIN") && (
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3 rounded-lg bg-emerald-950/30 border border-emerald-800/50">
                             <div>
                                <label className="block text-[10px] font-bold text-gray-400 uppercase mb-1">Tipo de comissão</label>
                                <select value={createCommissionType} onChange={e => setCreateCommissionType(e.target.value)} className="w-full bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 text-sm text-white outline-none">
                                   <option value="PERCENTAGE">% sobre a venda</option>
                                   <option value="FIXED">Valor fixo (R$)</option>
                                </select>
                             </div>
                             <div>
                                <label className="block text-[10px] font-bold text-gray-400 uppercase mb-1">{createCommissionType === "FIXED" ? "Valor (R$)" : "Percentual (%)"}</label>
                                <input inputMode="decimal" value={createCommissionValue} onChange={e => setCreateCommissionValue(e.target.value)} className="w-full bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 text-sm text-white outline-none" />
                             </div>
                             <div className="sm:col-span-2">
                                <label className="block text-[10px] font-bold text-gray-400 uppercase mb-1">Chave PIX (comissão)</label>
                                <input value={createPixKey} onChange={e => setCreatePixKey(e.target.value)} className="w-full bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 text-sm text-white outline-none" />
                             </div>
                          </div>
                       )}
                    </div>
                    <div className="flex items-center justify-end gap-3 px-6 py-4 border-t border-gray-800">
                       <button type="button" onClick={() => setShowCreateModal(false)} className="px-5 py-2.5 rounded-lg bg-gray-800 text-gray-300 font-bold text-sm hover:bg-gray-700 transition-colors">
                          Cancelar
                       </button>
                       <button type="submit" disabled={saving} className="px-5 py-2.5 rounded-lg bg-green-600 hover:bg-green-700 text-white font-bold text-sm transition-colors disabled:opacity-50">
                          {saving ? "Criando..." : "Criar Usuário"}
                       </button>
                    </div>
                  </form>
               </div>
            </div>
         )}

         {/* Edit User Modal */}
         {editingUser && (
            <div className="fixed inset-0 bg-black/70 backdrop-blur-sm z-50 flex items-center justify-center p-4">
               <div className="bg-gray-900 border border-gray-700 rounded-2xl w-full max-w-lg max-h-[92vh] overflow-y-auto shadow-2xl">
                  <div className="flex items-center justify-between px-6 py-4 border-b border-gray-800">
                     <h2 className="text-lg font-black text-white">Editar Usuário</h2>
                     <button onClick={closeEditModal} className="text-gray-500 hover:text-white transition-colors">
                        <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M6 18L18 6M6 6l12 12"></path></svg>
                     </button>
                  </div>
                  <div className="p-6 space-y-5">
                     {/* User Info */}
                     <div className="flex items-center gap-3 bg-gray-800/50 rounded-lg p-3">
                        <div className="w-10 h-10 rounded-full bg-green-900/50 flex items-center justify-center text-green-400 font-bold shrink-0">
                           {(editingUser.name || editingUser.email || "?")[0].toUpperCase()}
                        </div>
                        <div className="overflow-hidden">
                           <p className="font-bold text-white truncate">{editingUser.name || "Sem nome"}</p>
                           <p className="text-xs text-gray-500 truncate">{editingUser.email}</p>
                        </div>
                     </div>

                     {/* Change Name */}
                     <div>
                        <label className="block text-xs font-bold text-gray-400 uppercase mb-2">Nome</label>
                        <input
                           type="text"
                           value={newName}
                           onChange={e => setNewName(e.target.value)}
                           className="w-full bg-gray-800 border border-gray-700 rounded-lg px-4 py-3 text-sm text-white placeholder-gray-500 outline-none focus:border-green-600"
                           placeholder="Nome do usuário"
                        />
                     </div>

                     {/* Change Email */}
                     <div>
                        <label className="block text-xs font-bold text-gray-400 uppercase mb-2 flex items-center justify-between">
                           <span>E-mail</span>
                           {newEmail.trim().toLowerCase() !== (editingUser.email || '').trim().toLowerCase() && (
                              <span className="text-[11px] text-amber-400 font-medium normal-case">
                                 Alterando e-mail
                              </span>
                           )}
                        </label>
                        <input
                           type="email"
                           value={newEmail}
                           onChange={e => setNewEmail(e.target.value)}
                           className="w-full bg-gray-800 border border-gray-700 rounded-lg px-4 py-3 text-sm text-white placeholder-gray-500 outline-none focus:border-green-600"
                           placeholder="usuario@email.com"
                        />
                        <p className="text-[10px] text-gray-500 mt-1">Utilizado para login, notificações e vínculo de reservas.</p>

                        {/* Checkbox para sincronizar reservas anteriores se o email foi alterado */}
                        {newEmail.trim().toLowerCase() !== (editingUser.email || '').trim().toLowerCase() && newEmail.trim() !== '' && (
                           <div className="mt-3 p-3 bg-blue-950/40 border border-blue-800/60 rounded-lg flex items-start gap-3">
                              <input
                                 type="checkbox"
                                 id="syncReservationsCheckbox"
                                 checked={syncReservations}
                                 onChange={e => setSyncReservations(e.target.checked)}
                                 className="mt-0.5 rounded border-gray-600 text-green-600 focus:ring-green-500 h-4 w-4 bg-gray-800"
                              />
                              <label htmlFor="syncReservationsCheckbox" className="text-xs text-gray-300 cursor-pointer select-none">
                                 <span className="font-bold text-blue-300 block">Sincronizar reservas do e-mail anterior</span>
                                 Atualizar reservas e histórico vinculados a <strong className="text-white font-mono">{editingUser.email}</strong> para o novo e-mail, mantendo o histórico acessível pelo cliente.
                              </label>
                           </div>
                        )}
                     </div>

                     {/* Change Password */}
                     <div>
                        <label className="block text-xs font-bold text-gray-400 uppercase mb-2">Nova Senha</label>
                        <input
                           type="password"
                           value={newPassword}
                           onChange={e => setNewPassword(e.target.value)}
                           className="w-full bg-gray-800 border border-gray-700 rounded-lg px-4 py-3 text-sm text-white placeholder-gray-500 outline-none focus:border-green-600"
                           placeholder="Deixe em branco para não alterar"
                        />
                        <p className="text-[10px] text-gray-500 mt-1">A senha será encriptada automaticamente.</p>
                     </div>

                     {/* Perfil de acesso / vínculo de vendedor */}
                     <div>
                        <label className="block text-xs font-bold text-gray-400 uppercase mb-2">Perfil de acesso</label>
                        <select value={editRole} onChange={e => setEditRole(e.target.value)} className="w-full bg-gray-800 border border-gray-700 rounded-lg px-4 py-3 text-sm text-white outline-none focus:border-green-600">
                           <option value="USER">Usuário Comum</option>
                           <option value="VENDEDOR">Apenas Vendedor (só painel de comissão)</option>
                           <option value="VENDEDOR_ADMIN">Vendedor + Administrador (acesso total)</option>
                           <option value="ADMIN">Administrador (sem comissão)</option>
                        </select>
                        <p className="text-[10px] text-gray-500 mt-1">{(ROLE_META[editRole] || ROLE_META.USER).desc}</p>
                     </div>
                     {(editRole === "VENDEDOR" || editRole === "VENDEDOR_ADMIN") && (
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3 rounded-lg bg-emerald-950/30 border border-emerald-800/50">
                           <div>
                              <label className="block text-[10px] font-bold text-gray-400 uppercase mb-1">Tipo de comissão</label>
                              <select value={editCommissionType} onChange={e => setEditCommissionType(e.target.value)} className="w-full bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 text-sm text-white outline-none">
                                 <option value="PERCENTAGE">% sobre a venda</option>
                                 <option value="FIXED">Valor fixo (R$)</option>
                              </select>
                           </div>
                           <div>
                              <label className="block text-[10px] font-bold text-gray-400 uppercase mb-1">{editCommissionType === "FIXED" ? "Valor (R$)" : "Percentual (%)"}</label>
                              <input inputMode="decimal" value={editCommissionValue} onChange={e => setEditCommissionValue(e.target.value)} className="w-full bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 text-sm text-white outline-none" />
                           </div>
                           <div className="sm:col-span-2">
                              <label className="block text-[10px] font-bold text-gray-400 uppercase mb-1">Chave PIX (comissão)</label>
                              <input value={editPixKey} onChange={e => setEditPixKey(e.target.value)} className="w-full bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 text-sm text-white outline-none" />
                           </div>
                        </div>
                     )}

                     {/* Quick Actions */}
                     <div className="flex gap-3">
                        <button
                           onClick={() => handleUpdateUser(editingUser.id, { status: (editingUser.status || "ACTIVE") === "ACTIVE" ? "BLOCKED" : "ACTIVE" })}
                           className={`flex-1 py-2.5 rounded-lg text-xs font-bold transition-colors ${(editingUser.status || "ACTIVE") === "BLOCKED" ? "bg-green-600/20 text-green-400 hover:bg-green-600/30 border border-green-600/30" : "bg-red-600/20 text-red-400 hover:bg-red-600/30 border border-red-600/30"}`}
                        >
                           {(editingUser.status || "ACTIVE") === "BLOCKED" ? "Desbloquear" : "Bloquear"}
                        </button>
                     </div>
                  </div>
                  <div className="flex items-center justify-end gap-3 px-6 py-4 border-t border-gray-800">
                     <button onClick={closeEditModal} className="px-5 py-2.5 rounded-lg bg-gray-800 text-gray-300 font-bold text-sm hover:bg-gray-700 transition-colors">
                        Cancelar
                     </button>
                     <button
                        disabled={saving}
                        onClick={() => {
                           const updates: any = {};
                           if (newName !== editingUser.name) updates.name = newName;

                           const cleanEmail = newEmail.trim().toLowerCase();
                           const currentEmail = (editingUser.email || '').trim().toLowerCase();
                           if (cleanEmail !== currentEmail) {
                              if (!cleanEmail) {
                                 showToast("O e-mail não pode ser vazio.", "error");
                                 return;
                              }
                              const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
                              if (!emailRegex.test(cleanEmail)) {
                                 showToast("Formato de e-mail inválido.", "error");
                                 return;
                              }
                              updates.email = cleanEmail;
                              updates.syncReservations = syncReservations;
                           }

                           if (newPassword) updates.newPassword = newPassword;
                           if (editRole !== (editingUser.role || "USER")) updates.role = editRole;
                           if (editRole === "VENDEDOR" || editRole === "VENDEDOR_ADMIN") {
                              const cv = Number(String(editCommissionValue).replace(",", ".")) || 0;
                              if (editCommissionType !== (editingUser.commissionType || "PERCENTAGE")) updates.commissionType = editCommissionType;
                              if (cv !== Number(editingUser.commissionValue ?? NaN)) updates.commissionValue = cv;
                              if ((editPixKey || "") !== (editingUser.pixKey || "")) updates.pixKey = editPixKey;
                           }
                           if (Object.keys(updates).length === 0) { showToast("Nenhuma alteração para salvar.", "error"); return; }
                           handleUpdateUser(editingUser.id, updates);
                        }}
                        className="px-5 py-2.5 rounded-lg bg-green-600 hover:bg-green-700 text-white font-bold text-sm transition-colors disabled:opacity-50"
                     >
                        {saving ? "Salvando..." : "Salvar Alterações"}
                     </button>
                  </div>
               </div>
            </div>
         )}
         {/* History Modal */}
         {historyUser && (
            <div className="fixed inset-0 bg-black/70 backdrop-blur-sm z-50 flex items-center justify-center p-4" onClick={() => setHistoryUser(null)}>
               <div className="bg-gray-900 border border-gray-700 rounded-2xl w-full max-w-4xl max-h-[85vh] flex flex-col shadow-2xl" onClick={e => e.stopPropagation()}>
                  <div className="flex items-center justify-between px-6 py-4 border-b border-gray-800 shrink-0">
                     <div>
                        <h2 className="text-lg font-black text-white">📋 Histórico de Compras</h2>
                        <p className="text-xs text-gray-400 mt-0.5">{historyUser.name || historyUser.email} · {historyUser.email}</p>
                     </div>
                     <button onClick={() => setHistoryUser(null)} className="text-gray-500 hover:text-white transition-colors">
                        <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M6 18L18 6M6 6l12 12" /></svg>
                     </button>
                  </div>
                  <div className="overflow-y-auto flex-1">
                     {historyLoading ? (
                        <div className="flex items-center justify-center py-16">
                           <div className="w-8 h-8 border-4 border-green-500 border-t-transparent rounded-full animate-spin"></div>
                        </div>
                     ) : historyData.length === 0 ? (
                        <div className="text-center py-16 text-gray-500">
                           <svg className="w-12 h-12 mx-auto mb-3 text-gray-700" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.5" d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2" /></svg>
                           <p className="font-bold">Nenhuma reserva encontrada</p>
                           <p className="text-xs mt-1">Este usuário ainda não fez nenhuma reserva.</p>
                        </div>
                     ) : (
                        <table className="w-full text-sm text-left">
                           <thead className="bg-gray-800/60 border-b border-gray-700 sticky top-0">
                              <tr>
                                 <th className="px-5 py-3 text-[10px] font-bold text-gray-400 uppercase">Reserva</th>
                                 <th className="px-5 py-3 text-[10px] font-bold text-gray-400 uppercase">Veículo</th>
                                 <th className="px-5 py-3 text-[10px] font-bold text-gray-400 uppercase">Retirada</th>
                                 <th className="px-5 py-3 text-[10px] font-bold text-gray-400 uppercase">Valor</th>
                                 <th className="px-5 py-3 text-[10px] font-bold text-gray-400 uppercase">Status</th>
                                 <th className="px-5 py-3 text-[10px] font-bold text-gray-400 uppercase">Data</th>
                              </tr>
                           </thead>
                           <tbody className="divide-y divide-gray-800/50">
                              {historyData.map((res: any) => {
                                 const parsed = (() => { try { return JSON.parse(res.customerData || '{}'); } catch { return {}; } })();
                                 const STATUS_LABELS: Record<string,string> = { CONFIRMED_PREPAID: 'Pago Online', CONFIRMED_NON_PREPAID: 'Pagar Balcão', PENDING_PIX: 'PIX Aguardando', CANCELLED: 'Cancelada', ON_REQUEST: '⏳ Sob Consulta', ON_REQUEST_REJECTED: '❌ Recusada (OR)' };
                                 const STATUS_COLORS: Record<string,string> = { CONFIRMED_PREPAID: 'bg-green-500/20 text-green-400', CONFIRMED_NON_PREPAID: 'bg-blue-500/20 text-blue-400', PENDING_PIX: 'bg-yellow-500/20 text-yellow-400', CANCELLED: 'bg-red-500/20 text-red-400', ON_REQUEST: 'bg-blue-500/20 text-blue-400', ON_REQUEST_REJECTED: 'bg-orange-500/20 text-orange-400' };
                                 const pickupDate = parsed?.booking?.pickupDate || parsed?.booking?.pickupdate || '';
                                 const formattedDate = pickupDate ? `${pickupDate.slice(6,8)}/${pickupDate.slice(4,6)}/${pickupDate.slice(0,4)}` : '—';
                                 const carName = parsed?.booking?.car?.carCategoryName || parsed?.booking?.car?.name || parsed?.booking?.car?.carCategoryCode || '—';
                                 return (
                                    <tr key={res.id} className="hover:bg-gray-800/30 transition-colors">
                                       <td className="px-5 py-3">
                                          <span className="font-mono font-bold text-white text-xs">{res.resNumber || '—'}</span>
                                       </td>
                                       <td className="px-5 py-3">
                                          <span className="text-gray-300 text-xs">{carName}</span>
                                       </td>
                                       <td className="px-5 py-3 text-xs text-gray-400">{formattedDate}</td>
                                       <td className="px-5 py-3">
                                          <span className="font-bold text-green-400 text-xs">
                                             {res.amountInCents ? `R$ ${(res.amountInCents / 100).toLocaleString('pt-BR', { minimumFractionDigits: 2 })}` : '—'}
                                          </span>
                                       </td>
                                       <td className="px-5 py-3">
                                          <span className={`text-[10px] font-bold uppercase px-2 py-1 rounded ${STATUS_COLORS[res.status] || 'bg-gray-700 text-gray-300'}`}>
                                             {STATUS_LABELS[res.status] || res.status}
                                          </span>
                                       </td>
                                       <td className="px-5 py-3 text-xs text-gray-500">
                                          {new Date(res.createdAt).toLocaleDateString('pt-BR')}
                                       </td>
                                    </tr>
                                 );
                              })}
                           </tbody>
                        </table>
                     )}
                  </div>
                  <div className="px-6 py-3 border-t border-gray-800 shrink-0 flex items-center justify-between">
                     <span className="text-xs text-gray-500">{historyData.length} reserva{historyData.length !== 1 ? 's' : ''} encontrada{historyData.length !== 1 ? 's' : ''}</span>
                     <button onClick={() => setHistoryUser(null)} className="px-4 py-2 bg-gray-800 hover:bg-gray-700 text-gray-300 font-bold text-sm rounded-lg transition-colors">Fechar</button>
                  </div>
               </div>
            </div>
         )}
      </div>
   );
}
