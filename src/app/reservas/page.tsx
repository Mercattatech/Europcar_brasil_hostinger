'use client';

import { useState, useEffect, useCallback } from 'react';
import { useSession } from 'next-auth/react';
import Link from 'next/link';

// ─── Types ────────────────────────────────────────────────────────────────────
interface Reserva {
  id: string;
  resNumber: string | null;
  status: string;
  createdAt: string;
  email?: string;
  driverName?: string;
  pickupDate?: string;
  pickupTime?: string;
  returnDate?: string;
  returnTime?: string;
  pickupStation?: string;
  returnStation?: string;
  pickupStationName?: string;
  returnStationName?: string;
  pickupStationAddress?: string;
  returnStationAddress?: string;
  car?: string;
  acrissCode?: string;
  carSpecs?: string;
  mileage?: string;
  protectionsHtml?: string;
  extrasHtml?: string;
  franchiseHtml?: string;
  cashSummaryHtml?: string;
  valorTotalFormatted?: string;
  valorPagoOnline?: string;
  valorBalcao?: string;
  total?: number;
  paymentMethod?: string;
  paymentData?: any;
}

// ─── Helpers ──────────────────────────────────────────────────────────────────
function formatDate(d?: string) {
  if (!d || d.length < 8) return d || '—';
  return `${d.slice(6, 8)}/${d.slice(4, 6)}/${d.slice(0, 4)}`;
}

function formatTime(t?: string) {
  if (!t || t.length < 4) return t || '—';
  return `${t.slice(0, 2)}:${t.slice(2, 4)}`;
}

function formatIsoDate(iso?: string) {
  if (!iso) return '—';
  const d = new Date(iso);
  return d.toLocaleDateString('pt-BR');
}

function formatCurrency(v?: number) {
  if (v == null) return '—';
  return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(v);
}

const TIME_OPTIONS_24H = Array.from({ length: 48 }, (_, i) => {
  const h = String(Math.floor(i / 2)).padStart(2, '0');
  const m = i % 2 === 0 ? '00' : '30';
  return `${h}${m}`;
});

function getTimeOptions(current?: string) {
  if (current && !TIME_OPTIONS_24H.includes(current) && /^\d{4}$/.test(current)) {
    return [...TIME_OPTIONS_24H, current].sort();
  }
  return TIME_OPTIONS_24H;
}

const STATUS_MAP: Record<string, { label: string; color: string; bg: string }> = {
  CONFIRMED_PREPAID:     { label: 'Confirmada',        color: 'text-emerald-400', bg: 'bg-emerald-400/10 border-emerald-400/30' },
  CONFIRMED_NON_PREPAID: { label: 'Confirmada',        color: 'text-emerald-400', bg: 'bg-emerald-400/10 border-emerald-400/30' },
  PENDING_PIX:           { label: 'Aguard. PIX',       color: 'text-yellow-400',  bg: 'bg-yellow-400/10 border-yellow-400/30' },
  ON_REQUEST:            { label: '⏳ Sob Consulta',   color: 'text-blue-400',    bg: 'bg-blue-400/10 border-blue-400/30' },
  ON_REQUEST_REJECTED:   { label: '❌ Recusada (OR)',  color: 'text-orange-400',  bg: 'bg-orange-400/10 border-orange-400/30' },
  CANCELLED:             { label: 'Cancelada',         color: 'text-red-400',     bg: 'bg-red-400/10 border-red-400/30' },
  CANCELLED_GREENWAY:    { label: 'Cancelada',         color: 'text-red-400',     bg: 'bg-red-400/10 border-red-400/30' },
  NO_SHOW:               { label: 'Não Compareceu',    color: 'text-gray-400',    bg: 'bg-gray-400/10 border-gray-400/30' },
  CHECKED_OUT:           { label: '🚗 Veículo Retirado', color: 'text-purple-300', bg: 'bg-purple-500/20 border-purple-500/40' },
};

function StatusBadge({ status, isReturned }: { status: string; isReturned?: boolean }) {
  if (status === 'CHECKED_OUT' && isReturned) {
    return (
      <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-bold border text-gray-300 bg-gray-700/40 border-gray-600/40">
        🏁 Locação Concluída
      </span>
    );
  }
  const s = STATUS_MAP[status] || { label: status, color: 'text-gray-400', bg: 'bg-gray-400/10 border-gray-400/30' };
  return (
    <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-bold border ${s.color} ${s.bg}`}>
      {s.label}
    </span>
  );
}

function parseReservationDateTime(d?: string, t?: string): Date | null {
  if (!d) return null;
  const cleanD = d.replace(/\D/g, '');
  if (cleanD.length !== 8) return null;
  const y = parseInt(cleanD.slice(0, 4), 10);
  const m = parseInt(cleanD.slice(4, 6), 10) - 1;
  const day = parseInt(cleanD.slice(6, 8), 10);
  let h = 0;
  let min = 0;
  if (t) {
    const cleanT = t.replace(/\D/g, '');
    if (cleanT.length >= 2) h = parseInt(cleanT.slice(0, 2), 10);
    if (cleanT.length >= 4) min = parseInt(cleanT.slice(2, 4), 10);
  }
  return new Date(y, m, day, h, min);
}

function getReservationRentalState(r: Reserva): {
  isPickedUpOrReturned: boolean;
  isReturned: boolean;
  isPickedUp: boolean;
  isNoShow: boolean;
  noticeTitle?: string;
  noticeDesc?: string;
} {
  const isCancelled = r.status === 'CANCELLED' || r.status === 'CANCELLED_GREENWAY' || r.status === 'ON_REQUEST_REJECTED';
  if (isCancelled) {
    return { isPickedUpOrReturned: false, isReturned: false, isPickedUp: false, isNoShow: false };
  }

  const isNoShow = r.status === 'NO_SHOW';
  if (isNoShow) {
    return {
      isPickedUpOrReturned: true,
      isReturned: false,
      isPickedUp: false,
      isNoShow: true,
      noticeTitle: 'Reserva não comparecida (No-show)',
      noticeDesc: 'O horário previsto para a retirada expirou sem comparecimento ao balcão. Não é mais possível modificar ou cancelar.'
    };
  }

  const isCheckedOut = r.status === 'CHECKED_OUT';
  const now = new Date();
  const pickupDt = parseReservationDateTime(r.pickupDate, r.pickupTime);
  const returnDt = parseReservationDateTime(r.returnDate, r.returnTime);

  const isPastReturn = returnDt ? now.getTime() > returnDt.getTime() : false;
  const isPastPickup = pickupDt ? now.getTime() > pickupDt.getTime() : false;

  // Se já passou da data de devolução (ou status CHECKED_OUT e data devolução passada)
  if (isPastReturn) {
    return {
      isPickedUpOrReturned: true,
      isReturned: true,
      isPickedUp: false,
      isNoShow: false,
      noticeTitle: 'Veículo já entregue (locação finalizada)',
      noticeDesc: 'Esta locação foi concluída. As opções de alteração e cancelamento não estão mais disponíveis para esta reserva.'
    };
  }

  // Se o status é CHECKED_OUT ou a data/hora de retirada já passou
  if (isCheckedOut || isPastPickup) {
    return {
      isPickedUpOrReturned: true,
      isReturned: false,
      isPickedUp: true,
      isNoShow: false,
      noticeTitle: 'Veículo já retirado (locação em andamento)',
      noticeDesc: 'A alteração ou cancelamento da reserva só é permitida antes da retirada do veículo. Caso necessite de qualquer assistência, alteração de devolução ou suporte durante a sua locação, por favor dirija-se ou entre em contato diretamente com o balcão da estação Europcar.'
    };
  }

  return { isPickedUpOrReturned: false, isReturned: false, isPickedUp: false, isNoShow: false };
}

// ─── Modal Components ─────────────────────────────────────────────────────────
function ModalOverlay({ children, onClose }: { children: React.ReactNode; onClose: () => void }) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm" onClick={onClose}>
      <div className="relative bg-gray-900 border border-gray-700 rounded-2xl shadow-2xl w-full max-w-md" onClick={e => e.stopPropagation()}>
        {children}
      </div>
    </div>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────
export default function MeuPerfil() {
  const { data: session, status: sessionStatus } = useSession();

  // My reservations (logged in)
  const [reservas, setReservas]     = useState<Reserva[]>([]);
  const [loading, setLoading]       = useState(false);
  const [error, setError]           = useState('');

  // Manual search
  const [searchNum, setSearchNum]   = useState('');
  const [searchEmail, setSearchEmail] = useState(''); // usado quando o cliente não está logado
  const [searching, setSearching]   = useState(false);
  const [searchResult, setSearchResult] = useState<any>(null);
  const [searchError, setSearchError]   = useState('');

  // Modify modal
  const [modifyTarget, setModifyTarget]   = useState<Reserva | null>(null);
  const [modifyTime, setModifyTime]       = useState('1000');
  const [modifyDate, setModifyDate]       = useState('');
  const [modifyReturnDate, setModifyReturnDate] = useState('');
  const [modifyReturnTime, setModifyReturnTime] = useState('1000');
  const [modifying, setModifying]         = useState(false);
  const [modifyMsg, setModifyMsg]         = useState('');

  // Confirmation popup before modify
  const [confirmModifyTarget, setConfirmModifyTarget] = useState<Reserva | null>(null);

  const [cancelTarget, setCancelTarget]   = useState<Reserva | null>(null);
  const [cancelling, setCancelling]       = useState(false);
  const [cancelMsg, setCancelMsg]         = useState('');

  // Extras pós-emissão (pagos no balcão)
  const [extrasTarget, setExtrasTarget] = useState<{ resNumber: string; email?: string; car?: string; pickupStation?: string } | null>(null);
  const [extrasLoading, setExtrasLoading] = useState(false);
  const [extrasError, setExtrasError] = useState('');
  const [extrasData, setExtrasData] = useState<any>(null);
  const [selectedExtraQty, setSelectedExtraQty] = useState<Record<string, number>>({});
  const [savingExtras, setSavingExtras] = useState(false);
  const [extrasMsg, setExtrasMsg] = useState('');

  const openExtrasModal = async (target: { resNumber: string; email?: string; car?: string; pickupStation?: string }) => {
    setExtrasTarget(target);
    setExtrasLoading(true);
    setExtrasError('');
    setExtrasData(null);
    setSelectedExtraQty({});
    setExtrasMsg('');
    try {
      const res = await fetch('/api/europcar/reservationExtras', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          resNumber: target.resNumber,
          email: target.email || searchEmail.trim() || session?.user?.email || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Erro ao carregar extras disponíveis.');
      setExtrasData(data);
      const initQty: Record<string, number> = {};
      for (const item of data.availableEquipment || []) {
        initQty[item.code] = item.currentQty || 0;
      }
      setSelectedExtraQty(initQty);
    } catch (err: any) {
      setExtrasError(err?.message || 'Erro ao consultar extras.');
    } finally {
      setExtrasLoading(false);
    }
  };

  const handleSaveExtras = async () => {
    if (!extrasTarget?.resNumber || !extrasData) return;
    setSavingExtras(true);
    setExtrasMsg('');
    try {
      const available: any[] = extrasData.availableEquipment || [];
      const equipmentList = available
        .filter((item) => (selectedExtraQty[item.code] || 0) > 0)
        .map((item) => ({
          code: item.code,
          qty: selectedExtraQty[item.code] || 0,
          name: item.name,
          icon: item.icon,
          price: item.priceLocal,
          priceBRL: item.priceBRL,
          totalBRL: item.totalBRL,
          currency: item.currency || extrasData.currency || 'EUR',
        }));

      const res = await fetch('/api/europcar/modifyReservation', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          resNumber: extrasTarget.resNumber,
          email: extrasTarget.email || searchEmail.trim() || session?.user?.email || undefined,
          equipmentList,
        }),
      });
      const data = await res.json();
      if (data.success) {
        setExtrasMsg('✅ Extras incluídos na reserva com sucesso! Você receberá o comprovante atualizado por e-mail.');
        loadReservas();
        // Atualiza lista local dentro do modal para refletir as quantidades recém-salvas
        setExtrasData((prev: any) =>
          prev
            ? {
                ...prev,
                availableEquipment: (prev.availableEquipment || []).map((it: any) => ({
                  ...it,
                  currentQty: selectedExtraQty[it.code] ?? it.currentQty ?? 0,
                })),
              }
            : prev
        );
      } else {
        setExtrasMsg(`❌ Erro: ${data.error || data.returnCode || 'A Europcar não permitiu incluir estes itens on-line.'}`);
      }
    } catch (err: any) {
      setExtrasMsg(`❌ ${err?.message || 'Erro ao incluir extras.'}`);
    } finally {
      setSavingExtras(false);
    }
  };

  // Voucher modal (Espelho 100% idêntico ao e-mail)
  const [voucherTarget, setVoucherTarget] = useState<Reserva | null>(null);
  const [voucherMirrorHtml, setVoucherMirrorHtml] = useState<string>('');
  const [voucherLoading, setVoucherLoading] = useState<boolean>(false);

  const openVoucherMirror = useCallback(async (r: Reserva, emailHint?: string) => {
    setVoucherTarget(r);
    setVoucherMirrorHtml('');
    if (!r.resNumber) return;
    setVoucherLoading(true);
    try {
      const qEmail = emailHint || r.email || searchEmail || '';
      const url = `/api/customer/reserva-espelho/${encodeURIComponent(r.resNumber)}${
        qEmail ? `?email=${encodeURIComponent(qEmail)}` : ''
      }`;
      const res = await fetch(url);
      if (res.ok) {
        const data = await res.json();
        if (data?.mirrorHtml) {
          setVoucherMirrorHtml(data.mirrorHtml);
        }
      }
    } catch (e) {
      console.error('Falha ao carregar espelho da reserva:', e);
    } finally {
      setVoucherLoading(false);
    }
  }, [searchEmail]);

  const handlePrintVoucher = useCallback(() => {
    const win = window.open('', '_blank', 'width=820,height=920');
    if (!win) return;
    if (voucherMirrorHtml) {
      win.document.open();
      win.document.write(voucherMirrorHtml);
      win.document.close();
      setTimeout(() => {
        win.focus();
        win.print();
      }, 350);
      return;
    }
    const printContent = document.getElementById('print-area')?.innerHTML || '';
    win.document.open();
    win.document.write(`<!DOCTYPE html><html><head><meta charset="utf-8"><title>Reserva ${voucherTarget?.resNumber || ''}</title></head><body>${printContent}</body></html>`);
    win.document.close();
    setTimeout(() => {
      win.focus();
      win.print();
    }, 250);
  }, [voucherMirrorHtml, voucherTarget]);

  // Resend email modal
  const [resendTarget, setResendTarget]   = useState<Reserva | null>(null);
  const [resendLoading, setResendLoading] = useState(false);
  const [resendDone, setResendDone]       = useState(false);
  const [resendError, setResendError]     = useState('');
  const [videoUrl, setVideoUrl]           = useState<string | null>(null);

  // Load video URL for resend tutorial
  useEffect(() => {
    fetch('/api/config/resend-video').then(r => r.json()).then(d => setVideoUrl(d.url || null)).catch(() => {});
  }, []);

  const handleResendCustomer = async () => {
    if (!resendTarget?.resNumber) return;
    setResendLoading(true);
    setResendError('');
    try {
      const r = await fetch(`/api/customer/resend-email/${encodeURIComponent(resendTarget.resNumber)}`, { method: 'POST' });
      const d = await r.json();
      if (d.ok) { setResendDone(true); }
      else       { setResendError(d.error || 'Erro ao reenviar e-mail'); }
    } catch { setResendError('Erro de conexão'); }
    setResendLoading(false);
  };

  // User profile
  const [activeTab, setActiveTab] = useState<'reservas'|'dados'>('reservas');
  const [profileData, setProfileData] = useState({ name: '', phone: '', city: '', cpf: '', password: '' });
  const [loadingProfile, setLoadingProfile] = useState(false);
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileMsg, setProfileMsg] = useState('');

  // ── Load user profile ──
  const loadProfile = useCallback(async () => {
    if (!session?.user) return;
    setLoadingProfile(true);
    try {
      const res = await fetch('/api/auth/me');
      if (res.ok) {
        const data = await res.json();
        setProfileData({
          name: data.name || '',
          phone: data.phone || '',
          city: data.city || '',
          cpf: data.cpf || '',
          password: ''
        });
      }
    } catch (e: any) {
      console.error('Error loading profile', e);
    } finally {
      setLoadingProfile(false);
    }
  }, [session]);

  useEffect(() => {
    if (activeTab === 'dados') loadProfile();
  }, [activeTab, loadProfile]);

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingProfile(true);
    setProfileMsg('');
    try {
      const res = await fetch('/api/auth/me', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(profileData)
      });
      if (res.ok) {
        setProfileMsg('✅ Dados atualizados com sucesso!');
        setProfileData(prev => ({ ...prev, password: '' }));
      } else {
        const data = await res.json();
        setProfileMsg(`❌ Erro: ${data.error || 'Falha ao atualizar dados'}`);
      }
    } catch (e: any) {
      setProfileMsg(`❌ ${e.message}`);
    } finally {
      setSavingProfile(false);
    }
  };

  // ── Load user reservations ──
  const loadReservas = useCallback(async () => {
    if (!session?.user) return;
    setLoading(true);
    setError('');
    try {
      const res = await fetch('/api/reservas/user');
      if (!res.ok) throw new Error('Erro ao carregar reservas');
      const data = await res.json();
      setReservas(data);
    } catch (e: any) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }, [session]);

  useEffect(() => { loadReservas(); }, [loadReservas]);

  // ── Manual search ──
  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!searchNum.trim()) return;
    if (sessionStatus !== 'authenticated' && !searchEmail.trim()) {
      setSearchError('Informe o e-mail utilizado na compra da reserva.');
      return;
    }
    setSearching(true);
    setSearchResult(null);
    setSearchError('');
    try {
      const res = await fetch('/api/europcar/searchById', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ resNumber: searchNum.trim(), email: searchEmail.trim() || undefined })
      });
      const data = await res.json();
      if (!res.ok || data.error) throw new Error(data.error || 'Reserva não encontrada');
      setSearchResult(data);
    } catch (e: any) {
      setSearchError(e.message);
    } finally {
      setSearching(false);
    }
  };

  // ── Modify ──
  const handleModify = async () => {
    if (!modifyTarget?.resNumber) return;
    setModifying(true);
    setModifyMsg('');
    try {
      const payload: any = {
        resNumber: modifyTarget.resNumber,
        pickupDate: modifyDate ? modifyDate.replace(/-/g, '') : modifyTarget.pickupDate,
        pickupTime: modifyTime,
        firstName: session?.user?.name?.split(' ')[0] || 'Passageiro',
        lastName:  session?.user?.name?.split(' ').slice(1).join(' ') || 'Europcar',
      };
      // Only send return fields if changed
      if (modifyReturnDate) payload.returnDate = modifyReturnDate.replace(/-/g, '');
      if (modifyReturnTime && modifyReturnTime !== '1000') payload.returnTime = modifyReturnTime;

      const res = await fetch('/api/europcar/modifyReservation', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      const data = await res.json();
      if (data.success) {
        setModifyMsg('✅ Reserva modificada com sucesso!');
        setTimeout(() => { setModifyTarget(null); setModifyMsg(''); setModifyReturnDate(''); setModifyReturnTime('1000'); loadReservas(); }, 2000);
      } else {
        setModifyMsg(`❌ Erro: ${data.error || data.returnCode || 'Falha ao modificar'}`);
      }
    } catch (e: any) {
      setModifyMsg(`❌ ${e.message}`);
    } finally {
      setModifying(false);
    }
  };

  // ── Cancel ──
  const handleCancel = async () => {
    if (!cancelTarget?.resNumber) return;
    setCancelling(true);
    setCancelMsg('');
    try {
      const res = await fetch('/api/europcar/cancelReservation', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ resNumber: cancelTarget.resNumber, email: searchEmail.trim() || undefined })
      });
      const data = await res.json();
      if (data.success) {
        setCancelMsg('✅ Reserva cancelada com sucesso! Você receberá a confirmação por e-mail.');
        // Update local status
        setReservas(prev => prev.map(r =>
          r.resNumber === cancelTarget.resNumber ? { ...r, status: 'CANCELLED' } : r
        ));
        setSearchResult((prev: any) =>
          prev && prev.resNumber === cancelTarget.resNumber ? { ...prev, cancelled: true, confirmed: false, onRequest: false, statusCode: 'CC' } : prev
        );
        setTimeout(() => { setCancelTarget(null); setCancelMsg(''); }, 2000);
      } else {
        setCancelMsg(`❌ Erro: ${data.error || data.returnCode || 'Falha ao cancelar'}`);
      }
    } catch (e: any) {
      setCancelMsg(`❌ ${e.message}`);
    } finally {
      setCancelling(false);
    }
  };

  // ── Render ──
  return (
    <>
      {/* ── Voucher Modal (Espelho 100% Fiel do E-mail de Confirmação) ───────── */}
      {voucherTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-black/75 backdrop-blur-sm"
          onClick={() => setVoucherTarget(null)}
        >
          <div
            className="relative bg-gray-900 border border-gray-700 rounded-2xl shadow-2xl w-full max-w-2xl max-h-[92vh] flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-3.5 bg-gray-950 border-b border-gray-800 flex items-center justify-between gap-3">
              <div>
                <h3 className="text-white font-bold text-sm sm:text-base flex items-center gap-2">
                  <span>📄</span> Comprovante Oficial da Reserva Nº {voucherTarget.resNumber}
                </h3>
                <p className="text-gray-400 text-xs">
                  Espelho completo com todas as proteções, franquias, extras e resumo financeiro do seu e-mail.
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  onClick={handlePrintVoucher}
                  className="bg-[#008d36] hover:bg-[#007a2d] text-white font-bold px-3.5 py-2 rounded-xl transition-colors text-xs flex items-center gap-1.5"
                >
                  🖨️ Imprimir / Salvar PDF
                </button>
                <button
                  onClick={() => setVoucherTarget(null)}
                  className="bg-gray-800 hover:bg-gray-700 text-gray-300 font-bold px-3 py-2 rounded-xl transition-colors text-xs"
                >
                  ✕ Fechar
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-auto bg-[#eef1ed] p-2 sm:p-4" id="print-area">
              {voucherLoading ? (
                <div className="bg-white rounded-xl p-12 flex flex-col items-center justify-center gap-3 min-h-[420px]">
                  <div className="w-9 h-9 border-3 border-[#008d36] border-t-transparent rounded-full animate-spin" />
                  <p className="text-gray-600 text-sm font-medium">
                    Carregando espelho completo da reserva {voucherTarget.resNumber}...
                  </p>
                </div>
              ) : voucherMirrorHtml ? (
                <iframe
                  title={`Espelho da Reserva ${voucherTarget.resNumber}`}
                  srcDoc={voucherMirrorHtml}
                  className="w-full min-h-[680px] bg-white rounded-xl border border-gray-200 shadow"
                  sandbox="allow-same-origin"
                />
              ) : (
                <div className="bg-white rounded-xl p-6 space-y-4 text-gray-900">
                  <div className="flex items-center justify-between border-b pb-4">
                    <div>
                      <h3 className="font-black text-2xl uppercase italic text-[#008d36]">Europcar</h3>
                      <p className="text-gray-500 text-sm font-bold">Comprovante de Reserva</p>
                    </div>
                    <div className="text-right">
                      <p className="text-xs text-gray-500 uppercase font-bold">Número da Reserva</p>
                      <p className="font-mono text-xl text-[#008d36] font-black">{voucherTarget.resNumber}</p>
                    </div>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 bg-gray-50 p-4 rounded-xl border border-gray-200">
                    <div>
                      <p className="text-[11px] uppercase font-bold text-[#008d36]">Retirada</p>
                      <p className="text-sm font-bold">{formatDate(voucherTarget.pickupDate)} {formatTime(voucherTarget.pickupTime)}</p>
                      <p className="text-xs font-semibold text-gray-700">{voucherTarget.pickupStationName || voucherTarget.pickupStation}</p>
                      {voucherTarget.pickupStationAddress && (
                        <p className="text-xs text-gray-500 mt-0.5">📍 {voucherTarget.pickupStationAddress}</p>
                      )}
                    </div>
                    <div>
                      <p className="text-[11px] uppercase font-bold text-[#008d36]">Devolução</p>
                      <p className="text-sm font-bold">{formatDate(voucherTarget.returnDate)} {formatTime(voucherTarget.returnTime)}</p>
                      <p className="text-xs font-semibold text-gray-700">{voucherTarget.returnStationName || voucherTarget.returnStation || voucherTarget.pickupStation}</p>
                      {voucherTarget.returnStationAddress && (
                        <p className="text-xs text-gray-500 mt-0.5">📍 {voucherTarget.returnStationAddress}</p>
                      )}
                    </div>
                  </div>
                  <div className="border-t pt-3">
                    <p className="text-[11px] uppercase font-bold text-gray-400">Modelo / Exemplo</p>
                    <p className="text-sm font-bold">{voucherTarget.car || 'Veículo Europcar'} {voucherTarget.acrissCode ? `(${voucherTarget.acrissCode})` : ''}</p>
                    {voucherTarget.carSpecs && <p className="text-xs text-gray-600 mt-0.5">{voucherTarget.carSpecs}</p>}
                    {voucherTarget.mileage && <p className="text-xs text-gray-600 mt-0.5">Quilometragem: {voucherTarget.mileage}</p>}
                  </div>
                  {voucherTarget.cashSummaryHtml && (
                    <div
                      className="pt-2"
                      dangerouslySetInnerHTML={{ __html: voucherTarget.cashSummaryHtml }}
                    />
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ── Extras Modal (Incluir itens pagos no balcão após emissão) ── */}
      {extrasTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm"
          onClick={() => setExtrasTarget(null)}
        >
          <div
            className="relative bg-gray-900 border border-emerald-700/40 rounded-2xl shadow-2xl w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-6 py-4 bg-gray-950 border-b border-gray-800 flex items-center justify-between gap-3">
              <div>
                <h3 className="text-white font-bold text-base sm:text-lg flex items-center gap-2">
                  <span>🍼</span> Incluir Extras na Reserva (Pagamento no Balcão)
                </h3>
                <p className="text-gray-400 text-xs mt-0.5">
                  Reserva <span className="font-mono text-emerald-400 font-bold">#{extrasTarget.resNumber}</span>
                  {extrasTarget.car ? ` · ${extrasTarget.car}` : ''}
                </p>
              </div>
              <button
                onClick={() => setExtrasTarget(null)}
                className="bg-gray-800 hover:bg-gray-700 text-gray-300 font-bold px-3 py-1.5 rounded-xl text-xs"
              >
                ✕ Fechar
              </button>
            </div>

            <div className="p-6 overflow-y-auto space-y-4">
              <div className="bg-emerald-950/50 border border-emerald-700/40 rounded-xl p-3.5 text-xs text-emerald-200 leading-relaxed">
                <strong>💡 Como funciona:</strong> os itens adicionados aqui (ex.: cadeirinha de bebê, bebê conforto, booster, GPS ou condutor adicional) são incluídos diretamente na sua reserva e <strong>pagos somente no balcão da loja na retirada</strong>. O valor já pago on-line não é alterado nem cancelado.
              </div>

              {extrasLoading ? (
                <div className="py-10 flex flex-col items-center justify-center gap-3 text-gray-400 text-sm">
                  <div className="w-7 h-7 border-2 border-[#008d36] border-t-transparent rounded-full animate-spin" />
                  Consultando extras disponíveis na estação Europcar...
                </div>
              ) : extrasError ? (
                <div className="bg-red-900/20 border border-red-700/40 rounded-xl p-4 text-red-300 text-sm">
                  {extrasError}
                </div>
              ) : extrasData ? (
                <>
                  {!extrasData.isModifiable && (
                    <div className="bg-amber-900/30 border border-amber-600/40 rounded-xl p-3.5 text-xs text-amber-200">
                      ⚠️ {extrasData.reason || 'Esta reserva não aceita alterações on-line.'}
                    </div>
                  )}

                  {(extrasData.availableEquipment || []).length === 0 ? (
                    <div className="bg-gray-800/60 border border-gray-700 rounded-xl p-5 text-center text-sm text-gray-300">
                      Nenhum equipamento extra opcional retornado pela estação para esta categoria/período. Entre em contato com nossa central caso precise solicitar algum item especial.
                    </div>
                  ) : (
                    <div className="space-y-2.5">
                      {(extrasData.availableEquipment || []).map((item: any) => {
                        const cur = item.currentQty || 0;
                        const qty = selectedExtraQty[item.code] ?? cur;
                        const addedDelta = Math.max(0, qty - cur);
                        return (
                          <div
                            key={item.code}
                            className={`rounded-xl border p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 transition-colors ${
                              qty > cur
                                ? 'bg-emerald-950/40 border-emerald-500/50'
                                : cur > 0
                                  ? 'bg-gray-800/80 border-gray-600/60'
                                  : 'bg-gray-800/40 border-gray-700/60'
                            }`}
                          >
                            <div className="min-w-0 flex-1">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="text-lg leading-none">{item.icon || '📦'}</span>
                                <span className="text-sm font-bold text-white">{item.name}</span>
                                <span className="text-[10px] font-mono bg-gray-900 text-gray-400 px-1.5 py-0.5 rounded border border-gray-700">
                                  {item.code}
                                </span>
                                {cur > 0 && (
                                  <span className="text-[10px] font-bold bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 px-2 py-0.5 rounded-full">
                                    Já incluído ({cur}x)
                                  </span>
                                )}
                                {item.onRequest && (
                                  <span className="text-[10px] font-bold bg-amber-500/20 text-amber-300 px-2 py-0.5 rounded-full">
                                    Sob consulta
                                  </span>
                                )}
                              </div>
                              {item.description && (
                                <p className="text-xs text-gray-400 mt-1">{item.description}</p>
                              )}
                              <div className="text-xs text-emerald-300 font-semibold mt-1">
                                {item.totalLocal > 0
                                  ? `Balcão: ${item.currency} ${Number(item.totalLocal).toFixed(2).replace('.', ',')}`
                                  : item.priceLocal > 0
                                    ? `Balcão: ${item.currency} ${Number(item.priceLocal).toFixed(2).replace('.', ',')}${item.per === 'R' ? '/locação' : '/dia'}`
                                    : 'Valor informado no balcão'}
                                {item.totalBRL > 0 && item.currency !== 'BRL' && (
                                  <span className="text-gray-400 font-normal ml-1.5">
                                    (~R$ {Number(item.totalBRL).toFixed(2).replace('.', ',')}{addedDelta > 1 ? ` / un.` : ''})
                                  </span>
                                )}
                              </div>
                            </div>

                            <div className="flex items-center gap-2 shrink-0 self-end sm:self-center">
                              <button
                                type="button"
                                disabled={!extrasData.isModifiable || qty <= cur || savingExtras}
                                onClick={() =>
                                  setSelectedExtraQty((p) => ({ ...p, [item.code]: Math.max(cur, (p[item.code] ?? cur) - 1) }))
                                }
                                className="w-8 h-8 rounded-lg bg-gray-800 hover:bg-gray-700 disabled:opacity-40 disabled:cursor-not-allowed text-white font-bold flex items-center justify-center border border-gray-600"
                              >
                                −
                              </button>
                              <span className="w-7 text-center font-mono font-bold text-white text-sm">{qty}</span>
                              <button
                                type="button"
                                disabled={!extrasData.isModifiable || qty >= (item.maxQty || 3) || savingExtras}
                                onClick={() =>
                                  setSelectedExtraQty((p) => ({ ...p, [item.code]: Math.min(item.maxQty || 3, (p[item.code] ?? cur) + 1) }))
                                }
                                className="w-8 h-8 rounded-lg bg-[#008d36] hover:bg-[#007530] disabled:opacity-40 disabled:cursor-not-allowed text-white font-bold flex items-center justify-center"
                              >
                                +
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </>
              ) : null}

              {extrasMsg && (
                <div className={`rounded-xl p-3.5 text-sm font-medium ${extrasMsg.startsWith('✅') ? 'bg-emerald-950/60 border border-emerald-600/40 text-emerald-300' : 'bg-red-950/60 border border-red-600/40 text-red-300'}`}>
                  {extrasMsg}
                </div>
              )}
            </div>

            {(() => {
              const addedItems = (extrasData?.availableEquipment || []).filter(
                (it: any) => (selectedExtraQty[it.code] ?? it.currentQty ?? 0) > (it.currentQty || 0)
              );
              const addedEstLocal = addedItems.reduce(
                (acc: number, it: any) => acc + ((it.totalLocal || it.priceLocal || 0) * ((selectedExtraQty[it.code] || 0) - (it.currentQty || 0))),
                0
              );
              return (
                <div className="px-6 py-4 bg-gray-950 border-t border-gray-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="text-xs text-gray-400">
                    {addedItems.length > 0 ? (
                      <>
                        <span className="text-emerald-300 font-bold">{addedItems.length} tipo(s) de extra(s) adicionado(s)</span>
                        {addedEstLocal > 0 && extrasData?.currency && (
                          <span className="ml-1.5 text-gray-300">
                            (estimado no balcão: +{extrasData.currency} {addedEstLocal.toFixed(2).replace('.', ',')})
                          </span>
                        )}
                      </>
                    ) : (
                      'Selecione os itens acima com o botão "+" para incluir.'
                    )}
                  </div>
                  <div className="flex gap-2.5">
                    <button
                      type="button"
                      onClick={() => setExtrasTarget(null)}
                      className="px-4 py-2 bg-gray-800 hover:bg-gray-700 text-gray-300 font-medium rounded-xl text-sm"
                    >
                      Fechar
                    </button>
                    <button
                      type="button"
                      disabled={!extrasData?.isModifiable || addedItems.length === 0 || savingExtras}
                      onClick={handleSaveExtras}
                      className="px-5 py-2 bg-[#008d36] hover:bg-[#007530] disabled:opacity-45 disabled:cursor-not-allowed text-white font-bold rounded-xl text-sm flex items-center gap-2"
                    >
                      {savingExtras ? (
                        <><span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" /> Salvando no XRS...</>
                      ) : (
                        'Confirmar Inclusão na Reserva'
                      )}
                    </button>
                  </div>
                </div>
              );
            })()}
          </div>
        </div>
      )}

      {/* ── Confirm Modify Popup ──────────────────────────────────────────── */}
      {confirmModifyTarget && (
        <ModalOverlay onClose={() => setConfirmModifyTarget(null)}>
          <div className="p-6">
            <div className="flex items-center gap-3 mb-5">
              <div className="w-12 h-12 rounded-xl bg-amber-500/20 flex items-center justify-center">
                <svg className="w-6 h-6 text-amber-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-2.5L13.732 4c-.77-.833-1.964-.833-2.732 0L4.082 16.5c-.77.833.192 2.5 1.732 2.5z" />
                </svg>
              </div>
              <div>
                <h3 className="text-white font-bold text-lg">Atenção — Alteração de Reserva</h3>
                <p className="text-gray-400 text-sm">Nº {confirmModifyTarget.resNumber}</p>
              </div>
            </div>

            <div className="bg-amber-900/20 border border-amber-600/30 rounded-xl p-4 mb-5 space-y-3">
              <p className="text-amber-200 text-sm leading-relaxed">
                <strong>⚠️ Ao confirmar a alteração:</strong>
              </p>
              <ul className="text-amber-200/90 text-sm space-y-2 list-none">
                <li className="flex items-start gap-2">
                  <span className="text-amber-400 mt-0.5">•</span>
                  <span>Seu ticket atual será <strong>automaticamente cancelado</strong> e <strong>100% renovado</strong> com as novas informações da alteração.</span>
                </li>
                <li className="flex items-start gap-2">
                  <span className="text-amber-400 mt-0.5">•</span>
                  <span>Caso já tenha realizado o pagamento, o valor pago será <strong>reembolsado em até 30 dias</strong> — prazo solicitado pela operadora de crédito para processar o estorno.</span>
                </li>
              </ul>
            </div>

            <div className="bg-gray-800/60 rounded-xl p-4 mb-5 space-y-2">
              <div className="flex justify-between text-sm">
                <span className="text-gray-400">Nº da Reserva</span>
                <span className="text-white font-mono font-bold">{confirmModifyTarget.resNumber}</span>
              </div>
              {confirmModifyTarget.car && (
                <div className="flex justify-between text-sm">
                  <span className="text-gray-400">Veículo</span>
                  <span className="text-white">{confirmModifyTarget.car}</span>
                </div>
              )}
              {confirmModifyTarget.pickupDate && (
                <div className="flex justify-between text-sm">
                  <span className="text-gray-400">Retirada atual</span>
                  <span className="text-white">{formatDate(confirmModifyTarget.pickupDate)}</span>
                </div>
              )}
              {confirmModifyTarget.total != null && (
                <div className="flex justify-between text-sm">
                  <span className="text-gray-400">Valor pago</span>
                  <span className="text-emerald-400 font-bold">{formatCurrency(confirmModifyTarget.total)}</span>
                </div>
              )}
            </div>

            <div className="flex gap-3">
              <button
                onClick={() => setConfirmModifyTarget(null)}
                className="flex-1 bg-gray-800 hover:bg-gray-700 text-gray-300 font-medium py-2.5 rounded-xl transition-colors text-sm"
              >
                Voltar
              </button>
              <button
                onClick={() => {
                  setConfirmModifyTarget(null);
                  window.location.href = '/';
                }}
                className="flex-1 bg-amber-600 hover:bg-amber-500 text-white font-bold py-2.5 rounded-xl transition-colors text-sm flex items-center justify-center gap-2"
              >
                Entendi, fazer nova reserva
              </button>
            </div>
          </div>
        </ModalOverlay>
      )}

      {/* ── Modify Modal ─────────────────────────────────────────────────── */}
      {modifyTarget && (
        <ModalOverlay onClose={() => setModifyTarget(null)}>
          <div className="p-6">
            <div className="flex items-center gap-3 mb-5">
              <div className="w-10 h-10 rounded-xl bg-blue-500/20 flex items-center justify-center">
                <svg className="w-5 h-5 text-blue-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />
                </svg>
              </div>
              <div>
                <h3 className="text-white font-bold text-lg">Modificar Reserva</h3>
                <p className="text-gray-400 text-sm">Nº {modifyTarget.resNumber}</p>
              </div>
            </div>

            <div className="space-y-4">
              <p className="text-[10px] font-bold text-gray-500 uppercase">Retirada</p>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-sm font-medium text-gray-300 mb-1.5">Data</label>
                  <input
                    type="date"
                    value={modifyDate || (modifyTarget.pickupDate
                      ? `${modifyTarget.pickupDate.slice(0,4)}-${modifyTarget.pickupDate.slice(4,6)}-${modifyTarget.pickupDate.slice(6,8)}`
                      : '')}
                    onChange={e => setModifyDate(e.target.value)}
                    className="w-full bg-gray-800 border border-gray-700 rounded-lg px-3 py-2.5 text-white text-sm focus:outline-none focus:border-blue-500 transition-colors"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-300 mb-1.5">Horário</label>
                  <select
                    value={modifyTime}
                    onChange={e => setModifyTime(e.target.value)}
                    className="w-full bg-gray-800 border border-gray-700 rounded-lg px-3 py-2.5 text-white text-sm focus:outline-none focus:border-blue-500 transition-colors"
                  >
                    {getTimeOptions(modifyTime).map(t =>
                      <option key={t} value={t}>{t.slice(0,2)}:{t.slice(2)}</option>
                    )}
                  </select>
                </div>
              </div>
              <p className="text-[10px] font-bold text-gray-500 uppercase mt-2">Devolução</p>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-sm font-medium text-gray-300 mb-1.5">Data</label>
                  <input
                    type="date"
                    value={modifyReturnDate || (modifyTarget.returnDate
                      ? `${modifyTarget.returnDate.slice(0,4)}-${modifyTarget.returnDate.slice(4,6)}-${modifyTarget.returnDate.slice(6,8)}`
                      : '')}
                    onChange={e => setModifyReturnDate(e.target.value)}
                    className="w-full bg-gray-800 border border-gray-700 rounded-lg px-3 py-2.5 text-white text-sm focus:outline-none focus:border-blue-500 transition-colors"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-300 mb-1.5">Horário</label>
                  <select
                    value={modifyReturnTime}
                    onChange={e => setModifyReturnTime(e.target.value)}
                    className="w-full bg-gray-800 border border-gray-700 rounded-lg px-3 py-2.5 text-white text-sm focus:outline-none focus:border-blue-500 transition-colors"
                  >
                    {getTimeOptions(modifyReturnTime).map(t =>
                      <option key={t} value={t}>{t.slice(0,2)}:{t.slice(2)}</option>
                    )}
                  </select>
                </div>
              </div>
            </div>

            {modifyMsg && (
              <p className={`mt-4 text-sm text-center font-medium ${modifyMsg.startsWith('✅') ? 'text-emerald-400' : 'text-red-400'}`}>
                {modifyMsg}
              </p>
            )}

            <div className="flex gap-3 mt-6">
              <button onClick={() => setModifyTarget(null)} className="flex-1 bg-gray-800 hover:bg-gray-700 text-gray-300 font-medium py-2.5 rounded-xl transition-colors text-sm">
                Cancelar
              </button>
              <button
                onClick={handleModify}
                disabled={modifying}
                className="flex-1 bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white font-bold py-2.5 rounded-xl transition-colors text-sm flex items-center justify-center gap-2"
              >
                {modifying ? <><span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin"/> Salvando...</> : 'Salvar Alteração'}
              </button>
            </div>
          </div>
        </ModalOverlay>
      )}

      {/* ── Cancel Modal ─────────────────────────────────────────────────── */}
      {/* ── Modal Reenviar E-mail ──────────────────────────────────────────────── */}
      {resendTarget && (
        <ModalOverlay onClose={() => setResendTarget(null)}>
          <div className="p-0">
            {/* Header */}
            <div className="bg-indigo-950 px-6 py-4 flex items-center justify-between border-b border-indigo-800/40 rounded-t-2xl">
              <div>
                <h2 className="text-white font-bold text-base">✉️ Reenviar E-mail de Confirmação</h2>
                <p className="text-indigo-300 text-xs mt-0.5">Confirme os dados antes de reenviar</p>
              </div>
              <button onClick={() => setResendTarget(null)} className="text-gray-400 hover:text-white">
                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M6 18L18 6M6 6l12 12"/></svg>
              </button>
            </div>

            <div className="px-6 py-5 space-y-4">
              {/* Destinatário */}
              <div className="bg-gray-800 rounded-xl p-4">
                <p className="text-[10px] text-gray-500 uppercase font-bold tracking-wider mb-2">Destinatário</p>
                <p className="text-white font-semibold">{session?.user?.name || session?.user?.email}</p>
                <p className="text-indigo-300 text-sm">{session?.user?.email}</p>
              </div>

              {/* Resumo da reserva — idêntico ao painel */}
              <div className="bg-gray-800 rounded-xl p-4">
                <p className="text-[10px] text-gray-500 uppercase font-bold tracking-wider mb-2">Reserva</p>
                <p className="text-white font-mono font-bold text-lg">{resendTarget.resNumber}</p>
                <p className="text-gray-400 text-sm">{resendTarget.car || '—'}</p>
                <p className="text-gray-400 text-sm mt-1">
                  {resendTarget.pickupStation} → {resendTarget.returnStation || resendTarget.pickupStation}
                </p>
                <div className="flex gap-4 mt-2">
                  <div>
                    <p className="text-[10px] text-gray-600">Retirada</p>
                    <p className="text-white text-sm font-bold">{formatDate(resendTarget.pickupDate)}</p>
                  </div>
                  <div>
                    <p className="text-[10px] text-gray-600">Devolução</p>
                    <p className="text-white text-sm font-bold">{formatDate(resendTarget.returnDate)}</p>
                  </div>
                  {resendTarget.total != null && (
                    <div>
                      <p className="text-[10px] text-gray-600">Valor</p>
                      <p className="text-emerald-400 text-sm font-bold">{formatCurrency(resendTarget.total)}</p>
                    </div>
                  )}
                </div>
              </div>

              {/* Vídeo tutorial */}
              {videoUrl && !resendDone && (
                <div>
                  <p className="text-[10px] text-gray-500 uppercase font-bold tracking-wider mb-2">Tutorial: como receber o e-mail</p>
                  <div className="rounded-xl overflow-hidden border border-gray-700 bg-black" style={{aspectRatio: '16/9'}}>
                    <iframe
                      src={videoUrl}
                      className="w-full h-full"
                      allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                      allowFullScreen
                    />
                  </div>
                </div>
              )}

              {/* Sucesso */}
              {resendDone && (
                <div className="bg-emerald-900/30 border border-emerald-700/40 rounded-xl p-4 text-center">
                  <p className="text-emerald-400 font-bold text-base">✅ E-mail enviado com sucesso!</p>
                  <p className="text-emerald-300 text-sm mt-1">Verifique sua caixa de entrada e spam.</p>
                </div>
              )}

              {/* Erro */}
              {resendError && (
                <div className="bg-red-900/30 border border-red-700/40 rounded-xl p-3 text-red-400 text-sm">{resendError}</div>
              )}
            </div>

            {/* Footer */}
            <div className="px-6 pb-5 flex gap-3">
              <button onClick={() => setResendTarget(null)} className="flex-1 bg-gray-800 hover:bg-gray-700 text-gray-300 font-bold py-3 rounded-xl text-sm transition-colors">
                {resendDone ? 'Fechar' : 'Cancelar'}
              </button>
              {!resendDone && (
                <button
                  onClick={handleResendCustomer}
                  disabled={resendLoading}
                  className="flex-1 bg-indigo-700 hover:bg-indigo-600 disabled:opacity-50 disabled:cursor-wait text-white font-bold py-3 rounded-xl text-sm flex items-center justify-center gap-2 transition-colors"
                >
                  {resendLoading ? (
                    <><svg className="w-4 h-4 animate-spin" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15"/></svg>Enviando...</>
                  ) : '✉️ Confirmar e Enviar'}
                </button>
              )}
            </div>
          </div>
        </ModalOverlay>
      )}

      {cancelTarget && (
        <ModalOverlay onClose={() => setCancelTarget(null)}>
          <div className="p-6">
            <div className="flex items-center gap-3 mb-5">
              <div className="w-10 h-10 rounded-xl bg-red-500/20 flex items-center justify-center">
                <svg className="w-5 h-5 text-red-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                </svg>
              </div>
              <div>
                <h3 className="text-white font-bold text-lg">Cancelar Reserva</h3>
                <p className="text-gray-400 text-sm">Nº {cancelTarget.resNumber}</p>
              </div>
            </div>

            <div className="bg-red-900/20 border border-red-700/40 rounded-xl p-4 mb-5">
              <p className="text-red-300 text-sm">
                Você está prestes a cancelar esta reserva. <strong>Esta ação não pode ser desfeita.</strong> Políticas de cancelamento da Europcar podem se aplicar.
              </p>
            </div>

            <div className="bg-gray-800/60 rounded-xl p-4 mb-5 space-y-2">
              <div className="flex justify-between text-sm">
                <span className="text-gray-400">Nº da Reserva</span>
                <span className="text-white font-mono font-bold">{cancelTarget.resNumber}</span>
              </div>
              {cancelTarget.car && (
                <div className="flex justify-between text-sm">
                  <span className="text-gray-400">Veículo</span>
                  <span className="text-white">{cancelTarget.car}</span>
                </div>
              )}
              {cancelTarget.pickupDate && (
                <div className="flex justify-between text-sm">
                  <span className="text-gray-400">Retirada</span>
                  <span className="text-white">{formatDate(cancelTarget.pickupDate)}</span>
                </div>
              )}
            </div>

            {cancelMsg && (
              <p className={`mb-4 text-sm text-center font-medium ${cancelMsg.startsWith('✅') ? 'text-emerald-400' : 'text-red-400'}`}>
                {cancelMsg}
              </p>
            )}

            <div className="flex gap-3">
              <button onClick={() => setCancelTarget(null)} className="flex-1 bg-gray-800 hover:bg-gray-700 text-gray-300 font-medium py-2.5 rounded-xl transition-colors text-sm">
                Voltar
              </button>
              <button
                onClick={handleCancel}
                disabled={cancelling}
                className="flex-1 bg-red-600 hover:bg-red-500 disabled:opacity-50 text-white font-bold py-2.5 rounded-xl transition-colors text-sm flex items-center justify-center gap-2"
              >
                {cancelling ? <><span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin"/> Cancelando...</> : 'Confirmar Cancelamento'}
              </button>
            </div>
          </div>
        </ModalOverlay>
      )}

      {/* ── Page ─────────────────────────────────────────────────────────── */}
      <div className="min-h-screen" style={{ background: 'linear-gradient(135deg, #0f172a 0%, #1e293b 100%)' }}>
        {/* Header */}
        <div className="border-b border-white/10 bg-white/5 backdrop-blur-xl">
          <div className="max-w-5xl mx-auto px-4 py-5">
            <div className="flex items-center gap-4 mb-6">
              <Link href="/" className="text-gray-400 hover:text-white transition-colors">
                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
                </svg>
              </Link>
              <div>
                <h1 className="text-2xl font-black text-white">Meu Perfil</h1>
                <p className="text-gray-400 text-sm">Consulte seu histórico, altere reservas e edite seus dados</p>
              </div>
            </div>

            {/* Tabs */}
            {sessionStatus === 'authenticated' && (
              <div className="flex gap-6">
                <button
                  onClick={() => setActiveTab('reservas')}
                  className={`pb-3 text-sm font-bold border-b-2 transition-colors ${activeTab === 'reservas' ? 'border-[#008d36] text-[#008d36]' : 'border-transparent text-gray-400 hover:text-white'}`}
                >
                  Histórico de Compras
                </button>
                <button
                  onClick={() => setActiveTab('dados')}
                  className={`pb-3 text-sm font-bold border-b-2 transition-colors ${activeTab === 'dados' ? 'border-[#008d36] text-[#008d36]' : 'border-transparent text-gray-400 hover:text-white'}`}
                >
                  Meus Dados
                </button>
              </div>
            )}
          </div>
        </div>

        <div className="max-w-5xl mx-auto px-4 py-8 space-y-10">

          {/* ── Section 1: User reservations ─────────────────────────────── */}
          {sessionStatus === 'authenticated' && activeTab === 'reservas' && (
            <section>
              <div className="flex items-center justify-between mb-5">
                <h2 className="text-lg font-bold text-white flex items-center gap-2">
                  <span className="text-xl">📋</span> Meu Histórico de Compras
                </h2>
                <button onClick={loadReservas} className="text-xs text-gray-400 hover:text-white flex items-center gap-1.5 transition-colors">
                  <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
                  </svg>
                  Atualizar
                </button>
              </div>

              {loading && (
                <div className="flex items-center justify-center py-16">
                  <div className="w-8 h-8 border-2 border-emerald-500 border-t-transparent rounded-full animate-spin" />
                </div>
              )}

              {error && (
                <div className="bg-red-900/20 border border-red-700/40 rounded-xl p-4 text-red-300 text-sm">{error}</div>
              )}

              {!loading && !error && reservas.length === 0 && (
                <div className="text-center py-16 bg-white/5 border border-white/10 rounded-2xl">
                  <div className="w-14 h-14 rounded-2xl bg-gray-700/50 flex items-center justify-center mx-auto mb-4">
                    <svg className="w-7 h-7 text-gray-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2" />
                    </svg>
                  </div>
                  <p className="text-gray-400 font-medium">Nenhuma reserva encontrada</p>
                  <p className="text-gray-600 text-sm mt-1">Suas reservas aparecerão aqui após a confirmação.</p>
                </div>
              )}

              {!loading && reservas.length > 0 && (
                <div className="grid gap-4">
                  {reservas.map(r => {
                    const isCancelled = r.status === 'CANCELLED' || r.status === 'CANCELLED_GREENWAY' || r.status === 'ON_REQUEST_REJECTED';
                    const rentalState = getReservationRentalState(r);
                    return (
                      <div
                        key={r.id}
                        className={`bg-white/5 border rounded-2xl p-5 transition-all ${isCancelled ? 'border-white/5 opacity-60' : 'border-white/10 hover:border-white/20'}`}
                      >
                        <div className="flex items-start justify-between gap-4">
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center gap-3 flex-wrap mb-3">
                              <span className="font-mono font-bold text-white text-lg">
                                {r.resNumber || '—'}
                              </span>
                              <StatusBadge status={r.status} isReturned={rentalState.isReturned} />
                            </div>

                            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-sm">
                              <div>
                                <p className="text-gray-500 text-xs mb-0.5">Veículo (Modelo / ACRISS)</p>
                                <p className="text-white font-bold truncate" title={r.car || '—'}>
                                  {r.car || '—'}
                                </p>
                                <p className="text-gray-400 text-xs">
                                  {r.acrissCode ? `Categoria ${r.acrissCode}` : ''}
                                  {r.mileage ? ` • Km: ${r.mileage}` : ''}
                                </p>
                              </div>
                              <div>
                                <p className="text-gray-500 text-xs mb-0.5">Retirada</p>
                                <p className="text-gray-200 font-medium">
                                  {r.pickupDate ? formatDate(r.pickupDate) : '—'} {r.pickupTime ? formatTime(r.pickupTime) : ''}
                                </p>
                                <p className="text-gray-400 text-xs truncate" title={r.pickupStationName || r.pickupStation || ''}>
                                  {r.pickupStationName || r.pickupStation || '—'}
                                </p>
                              </div>
                              <div>
                                <p className="text-gray-500 text-xs mb-0.5">Devolução</p>
                                <p className="text-gray-200 font-medium">
                                  {r.returnDate ? formatDate(r.returnDate) : '—'} {r.returnTime ? formatTime(r.returnTime) : ''}
                                </p>
                                <p className="text-gray-400 text-xs truncate" title={r.returnStationName || r.returnStation || ''}>
                                  {r.returnStationName || r.returnStation || r.pickupStationName || r.pickupStation || '—'}
                                </p>
                              </div>
                              <div>
                                <p className="text-gray-500 text-xs mb-0.5">Resumo Financeiro</p>
                                <p className="text-emerald-400 font-bold">
                                  {r.valorTotalFormatted || (r.total != null ? formatCurrency(r.total) : '—')}
                                </p>
                                {r.valorPagoOnline && !/^R\$\s*0,00/.test(r.valorPagoOnline) && (
                                  <p className="text-[11px] text-gray-400 truncate">
                                    On-line: {r.valorPagoOnline}
                                  </p>
                                )}
                                {r.valorBalcao && !/^Nada a pagar/i.test(r.valorBalcao) && (
                                  <p className="text-[11px] text-amber-300/90 truncate">
                                    Balcão: {r.valorBalcao}
                                  </p>
                                )}
                              </div>
                            </div>

                            {/* Aviso ao cliente se o veículo já foi retirado ou entregue */}
                            {rentalState.isPickedUpOrReturned && rentalState.noticeTitle && (
                              <div className="mt-4 bg-amber-500/10 border border-amber-500/30 rounded-xl p-3 sm:p-3.5 flex items-start gap-2.5">
                                <span className="text-base leading-none mt-0.5 shrink-0">ℹ️</span>
                                <div className="text-xs">
                                  <p className="font-bold text-amber-200">{rentalState.noticeTitle}</p>
                                  <p className="text-amber-300/80 mt-1 leading-relaxed">{rentalState.noticeDesc}</p>
                                </div>
                              </div>
                            )}
                          </div>

                          {r.resNumber && (
                            <div className="flex flex-col gap-2 shrink-0">
                              <button
                                onClick={() => openVoucherMirror(r)}
                                className="flex items-center justify-center gap-1.5 px-3 py-1.5 bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-500/40 text-emerald-300 text-xs font-bold rounded-lg transition-all"
                              >
                                📄 Ver Comprovante
                              </button>

                              {!isCancelled && (
                                <>
                                  <button
                                    onClick={() => { setResendTarget(r); setResendDone(false); setResendError(''); }}
                                    className="flex items-center justify-center gap-1.5 px-3 py-1.5 bg-indigo-500/15 hover:bg-indigo-500/25 border border-indigo-500/30 text-indigo-400 text-xs font-bold rounded-lg transition-all"
                                  >
                                    ✉️ Reenviar E-mail
                                  </button>

                                  {!rentalState.isPickedUpOrReturned ? (
                                    <>
                                      <button
                                        onClick={() => openExtrasModal({
                                          resNumber: r.resNumber!,
                                          email: r.email || session?.user?.email || undefined,
                                          car: r.car,
                                          pickupStation: r.pickupStation,
                                        })}
                                        className="flex items-center justify-center gap-1.5 px-3 py-1.5 bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/35 text-amber-300 text-xs font-bold rounded-lg transition-all"
                                      >
                                        🍼 Incluir Extras (Balcão)
                                      </button>
                                      <button
                                        onClick={() => setConfirmModifyTarget(r)}
                                        className="flex items-center justify-center gap-1.5 px-3 py-1.5 bg-blue-500/15 hover:bg-blue-500/25 border border-blue-500/30 text-blue-400 text-xs font-bold rounded-lg transition-all"
                                      >
                                        ✏️ Modificar
                                      </button>
                                      <button
                                        onClick={() => { setCancelTarget(r); setCancelMsg(''); }}
                                        className="flex items-center justify-center gap-1.5 px-3 py-1.5 bg-red-500/15 hover:bg-red-500/25 border border-red-500/30 text-red-400 text-xs font-bold rounded-lg transition-all"
                                      >
                                        ❌ Cancelar
                                      </button>
                                    </>
                                  ) : (
                                    <span className="text-[11px] text-gray-500 italic text-center px-1 py-1">
                                      Não modificável
                                    </span>
                                  )}
                                </>
                              )}
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          )}

          {sessionStatus === 'authenticated' && activeTab === 'dados' && (
            <section className="bg-white/5 border border-white/10 rounded-2xl p-6">
              <h2 className="text-lg font-bold text-white flex items-center gap-2 mb-5">
                <span className="text-xl">👤</span> Atualizar Meus Dados
              </h2>
              {loadingProfile ? (
                 <div className="flex items-center justify-center py-10">
                   <div className="w-6 h-6 border-2 border-[#008d36] border-t-transparent rounded-full animate-spin" />
                 </div>
              ) : (
                <form onSubmit={handleSaveProfile} className="space-y-4 max-w-2xl">
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-sm font-medium text-gray-300 mb-1.5">Nome Completo</label>
                      <input type="text" value={profileData.name} onChange={e => setProfileData({...profileData, name: e.target.value})} className="w-full bg-gray-800 border border-gray-700 rounded-lg px-4 py-2.5 text-white text-sm focus:border-[#008d36] focus:outline-none transition-colors" />
                    </div>
                    <div>
                      <label className="block text-sm font-medium text-gray-300 mb-1.5">E-mail</label>
                      <input type="email" value={session?.user?.email || ''} disabled className="w-full bg-gray-900 border border-gray-800 rounded-lg px-4 py-2.5 text-gray-500 text-sm cursor-not-allowed" />
                    </div>
                    <div>
                      <label className="block text-sm font-medium text-gray-300 mb-1.5">Telefone</label>
                      <input type="text" value={profileData.phone} onChange={e => setProfileData({...profileData, phone: e.target.value})} className="w-full bg-gray-800 border border-gray-700 rounded-lg px-4 py-2.5 text-white text-sm focus:border-[#008d36] focus:outline-none transition-colors" />
                    </div>
                    <div>
                      <label className="block text-sm font-medium text-gray-300 mb-1.5">CPF</label>
                      <input type="text" value={profileData.cpf} onChange={e => setProfileData({...profileData, cpf: e.target.value})} className="w-full bg-gray-800 border border-gray-700 rounded-lg px-4 py-2.5 text-white text-sm focus:border-[#008d36] focus:outline-none transition-colors" />
                    </div>
                    <div className="md:col-span-2">
                      <label className="block text-sm font-medium text-gray-300 mb-1.5">Cidade</label>
                      <input type="text" value={profileData.city} onChange={e => setProfileData({...profileData, city: e.target.value})} className="w-full bg-gray-800 border border-gray-700 rounded-lg px-4 py-2.5 text-white text-sm focus:border-[#008d36] focus:outline-none transition-colors" />
                    </div>
                    <div className="md:col-span-2 mt-4 pt-4 border-t border-white/10">
                      <label className="block text-sm font-medium text-gray-300 mb-1.5">Nova Senha <span className="text-gray-500 font-normal">(deixe em branco para não alterar)</span></label>
                      <input type="password" placeholder="••••••••" value={profileData.password} onChange={e => setProfileData({...profileData, password: e.target.value})} className="w-full bg-gray-800 border border-gray-700 rounded-lg px-4 py-2.5 text-white text-sm focus:border-[#008d36] focus:outline-none transition-colors" />
                    </div>
                  </div>

                  {profileMsg && (
                    <p className={`mt-4 text-sm font-medium ${profileMsg.startsWith('✅') ? 'text-emerald-400' : 'text-red-400'}`}>
                      {profileMsg}
                    </p>
                  )}

                  <div className="pt-4">
                    <button type="submit" disabled={savingProfile} className="bg-[#008d36] hover:bg-[#007a2d] disabled:opacity-50 text-white font-bold px-6 py-2.5 rounded-xl text-sm transition-colors flex items-center gap-2">
                      {savingProfile ? <span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin"/> : 'Salvar Alterações'}
                    </button>
                  </div>
                </form>
              )}
            </section>
          )}

          {/* ── Section 2: Manual search ──────────────────────────────────── */}
          {activeTab === 'reservas' && (
            <section>
            <h2 className="text-lg font-bold text-white flex items-center gap-2 mb-5">
              <span className="text-xl">🔍</span> Buscar reserva por número
            </h2>

            <div className="bg-white/5 border border-white/10 rounded-2xl p-6">
              <form onSubmit={handleSearch} className="flex flex-col sm:flex-row gap-3">
                <input
                  id="searchResNumber"
                  type="text"
                  placeholder="Nº da reserva (ex: 1201272521)"
                  value={searchNum}
                  onChange={e => setSearchNum(e.target.value)}
                  className="flex-1 bg-gray-800 border border-gray-700 rounded-xl px-4 py-2.5 text-white placeholder-gray-500 text-sm focus:outline-none focus:border-emerald-500 transition-colors"
                />
                {sessionStatus !== 'authenticated' && (
                  <input
                    id="searchResEmail"
                    type="email"
                    placeholder="E-mail usado na compra"
                    value={searchEmail}
                    onChange={e => setSearchEmail(e.target.value)}
                    className="flex-1 bg-gray-800 border border-gray-700 rounded-xl px-4 py-2.5 text-white placeholder-gray-500 text-sm focus:outline-none focus:border-emerald-500 transition-colors"
                  />
                )}
                <button
                  type="submit"
                  disabled={searching || !searchNum.trim() || (sessionStatus !== 'authenticated' && !searchEmail.trim())}
                  className="bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white font-bold px-5 py-2.5 rounded-xl text-sm transition-colors flex items-center justify-center gap-2"
                >
                  {searching ? <span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin"/> : null}
                  Buscar
                </button>
              </form>
              {sessionStatus !== 'authenticated' && (
                <p className="mt-2 text-xs text-gray-500">Não precisa de login: informe o número da reserva e o mesmo e-mail usado na compra.</p>
              )}

              {searchError && (
                <div className="mt-4 bg-red-900/20 border border-red-700/40 rounded-xl p-4 text-red-300 text-sm">{searchError}</div>
              )}

              {searchResult && (
                <div className="mt-5 bg-gray-800/60 border border-gray-700 rounded-xl p-5 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="font-mono font-black text-white text-xl">{searchResult.resNumber}</span>
                    <span className={`px-3 py-1 rounded-full text-xs font-bold border ${
                      searchResult.cancelled ? 'bg-red-400/10 border-red-400/30 text-red-400' :
                      searchResult.confirmed ? 'bg-emerald-400/10 border-emerald-400/30 text-emerald-400' :
                      searchResult.onRequest ? 'bg-blue-400/10 border-blue-400/30 text-blue-400' :
                      searchResult.statusCode === 'CO' ? 'bg-purple-500/20 border-purple-500/40 text-purple-300' :
                      'bg-gray-400/10 border-gray-400/30 text-gray-400'
                    }`}>
                      {searchResult.cancelled ? 'Cancelada' : searchResult.confirmed ? 'Confirmada' : searchResult.onRequest ? 'Sob Consulta' : searchResult.statusCode === 'CO' ? '🚗 Veículo Retirado' : searchResult.statusCode}
                    </span>
                  </div>
                  <p className="text-gray-500 text-xs">Status XRS: <span className="text-gray-300 font-mono">{searchResult.statusCode}</span></p>
                  {searchResult.warnings?.length > 0 && (
                    <div className="bg-yellow-900/20 border border-yellow-700/40 rounded-lg p-3">
                      {searchResult.warnings.map((w: any, i: number) => (
                        <p key={i} className="text-yellow-300 text-xs">{w.msg || JSON.stringify(w)}</p>
                      ))}
                    </div>
                  )}
                  <div className="flex flex-col sm:flex-row gap-2.5 pt-2">
                    <button
                      type="button"
                      onClick={() =>
                        openVoucherMirror(
                          {
                            id: searchResult.resNumber,
                            resNumber: searchResult.resNumber,
                            status: searchResult.statusCode || 'CONFIRMED_PREPAID',
                            createdAt: new Date().toISOString(),
                            email: searchEmail.trim() || session?.user?.email || '',
                          },
                          searchEmail.trim() || session?.user?.email || '',
                        )
                      }
                      className="flex-1 bg-[#008d36] hover:bg-[#007a2d] text-white font-bold py-2.5 rounded-xl text-sm transition-colors flex items-center justify-center gap-2"
                    >
                      📄 Ver Comprovante Completo (Espelho do E-mail)
                    </button>
                    {searchResult.statusCode === 'CO' ? (
                      <div className="flex-1 bg-amber-500/10 border border-amber-500/30 rounded-xl p-3 text-xs text-amber-200">
                        <p className="font-bold text-amber-200">ℹ️ Veículo já retirado</p>
                        <p className="text-amber-300/80 mt-1">Esta locação já foi iniciada ou concluída.</p>
                      </div>
                    ) : !searchResult.cancelled && (
                      <>
                        <button
                          type="button"
                          onClick={() => openExtrasModal({
                            resNumber: searchResult.resNumber,
                            email: searchEmail.trim() || session?.user?.email || undefined,
                          })}
                          className="flex-1 bg-amber-600/90 hover:bg-amber-500 text-white font-bold py-2.5 px-3 rounded-xl text-sm transition-colors"
                        >
                          🍼 Incluir Extras (Balcão)
                        </button>
                        <button
                          id="searchResultCancel"
                          onClick={() => { setCancelMsg(''); setCancelTarget({ resNumber: searchResult.resNumber } as Reserva); }}
                          className="flex-1 bg-red-600/90 hover:bg-red-500 text-white font-bold py-2.5 rounded-xl text-sm transition-colors"
                        >
                          Cancelar esta reserva
                        </button>
                      </>
                    )}
                  </div>
                </div>
              )}
            </div>
          </section>
          )}

          {/* ── Not logged in CTA ─────────────────────────────────────────── */}
          {sessionStatus === 'unauthenticated' && (
            <div className="bg-emerald-900/20 border border-emerald-700/40 rounded-2xl p-6 text-center">
              <p className="text-emerald-300 font-medium mb-3">Faça login para ver todas as suas reservas automaticamente</p>
              <Link href="/api/auth/signin" className="inline-block bg-emerald-600 hover:bg-emerald-500 text-white font-bold px-6 py-2.5 rounded-xl text-sm transition-colors">
                Entrar na conta
              </Link>
            </div>
          )}

        </div>
      </div>
    </>
  );
}
