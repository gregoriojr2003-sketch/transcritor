import React, { useEffect, useState } from 'react';
import { Crown, Plus, RefreshCw, Trash2, UserCheck, Users } from 'lucide-react';
import type { AdminUserGrant, KnownUserSummary } from '../types';
import { typewriterAudio } from '../utils/typewriterAudio';

interface AdminVipPanelProps {
  getBearerToken: () => Promise<string | null>;
}

interface AdminUsersResponse {
  today: string;
  grants: AdminUserGrant[];
  knownUsers: KnownUserSummary[];
}

export const AdminVipPanel: React.FC<AdminVipPanelProps> = ({ getBearerToken }) => {
  const [emailInput, setEmailInput] = useState('');
  const [isVipInput, setIsVipInput] = useState(true);
  const [dailyLimitInput, setDailyLimitInput] = useState(15);
  const [bonusTodayInput, setBonusTodayInput] = useState(0);
  const [noteInput, setNoteInput] = useState('');

  const [grants, setGrants] = useState<AdminUserGrant[]>([]);
  const [knownUsers, setKnownUsers] = useState<KnownUserSummary[]>([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const loadOverview = async () => {
    setLoading(true);
    try {
      const token = await getBearerToken();
      if (!token) return;
      const res = await fetch('/api/gregorio/admin/users', {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) return;
      const data = (await res.json()) as AdminUsersResponse;
      setGrants(data.grants || []);
      setKnownUsers(data.knownUsers || []);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadOverview();
  }, []);

  const handleSaveGrant = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    const trimmed = emailInput.trim().toLowerCase();
    if (!trimmed) {
      setFeedback({ type: 'err', text: 'Informe o e-mail do usuário.' });
      return;
    }

    setSaving(true);
    typewriterAudio.playKeyClack();
    try {
      const token = await getBearerToken();
      if (!token) return;
      const res = await fetch('/api/gregorio/admin/users', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          email: trimmed,
          isVip: isVipInput,
          dailyLimit: isVipInput ? 5 : dailyLimitInput,
          bonusUsesToday: isVipInput ? 0 : bonusTodayInput,
          note: noteInput.trim() || undefined,
        }),
      });
      const data = (await res.json()) as { overview?: AdminUsersResponse; error?: string };
      if (!res.ok) {
        setFeedback({ type: 'err', text: data.error || 'Falha ao salvar permissão.' });
        return;
      }
      if (data.overview) {
        setGrants(data.overview.grants || []);
        setKnownUsers(data.overview.knownUsers || []);
      }
      typewriterAudio.playCarriageReturnBell();
      setFeedback({
        type: 'ok',
        text: isVipInput
          ? `${trimmed} promovido a VIP (uso ilimitado).`
          : `Cota de ${trimmed} atualizada (${dailyLimitInput}/dia${bonusTodayInput > 0 ? ` + ${bonusTodayInput} hoje` : ''}).`,
      });
      setEmailInput('');
      setBonusTodayInput(0);
      setNoteInput('');
    } catch {
      setFeedback({ type: 'err', text: 'Erro de conexão ao salvar permissão.' });
    } finally {
      setSaving(false);
    }
  };

  const handleQuickToggleVip = async (email: string, nextVip: boolean, currentLimit = 5) => {
    setFeedback(null);
    setSaving(true);
    typewriterAudio.playKeyClack();
    try {
      const token = await getBearerToken();
      if (!token) return;
      const res = await fetch('/api/gregorio/admin/users', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          email,
          isVip: nextVip,
          dailyLimit: currentLimit,
          bonusUsesToday: 0,
        }),
      });
      const data = (await res.json()) as { overview?: AdminUsersResponse; error?: string };
      if (res.ok && data.overview) {
        setGrants(data.overview.grants || []);
        setKnownUsers(data.overview.knownUsers || []);
        setFeedback({
          type: 'ok',
          text: nextVip ? `${email} agora é VIP.` : `VIP removido de ${email}.`,
        });
      }
    } finally {
      setSaving(false);
    }
  };

  const handleQuickAddBonus = async (email: string, extraUses: number) => {
    setFeedback(null);
    setSaving(true);
    typewriterAudio.playKeyClack();
    try {
      const token = await getBearerToken();
      if (!token) return;
      const res = await fetch('/api/gregorio/admin/users/bonus', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ email, extraUses }),
      });
      const data = (await res.json()) as { overview?: AdminUsersResponse; error?: string };
      if (res.ok && data.overview) {
        setGrants(data.overview.grants || []);
        setKnownUsers(data.overview.knownUsers || []);
        typewriterAudio.playCarriageReturnBell();
        setFeedback({
          type: 'ok',
          text: `+${extraUses} degustações extras liberadas hoje para ${email}.`,
        });
      }
    } finally {
      setSaving(false);
    }
  };

  const handleRemoveGrant = async (email: string) => {
    setFeedback(null);
    setSaving(true);
    typewriterAudio.playKeyClack();
    try {
      const token = await getBearerToken();
      if (!token) return;
      const res = await fetch(`/api/gregorio/admin/users/${encodeURIComponent(email)}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = (await res.json()) as { overview?: AdminUsersResponse };
      if (res.ok && data.overview) {
        setGrants(data.overview.grants || []);
        setKnownUsers(data.overview.knownUsers || []);
        setFeedback({
          type: 'ok',
          text: `${email} retornou à degustação padrão (05 usos/dia).`,
        });
      }
    } finally {
      setSaving(false);
    }
  };

  const ungrantedKnownUsers = knownUsers.filter((u) => !u.hasGrant);

  return (
    <section
      id="painel-adm-vip"
      className="bg-[#EBE4D6] dark:bg-[#1C1916] border border-amber-800/50 dark:border-amber-700/50 rounded-lg p-4 space-y-4 font-typewriter"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-stone-300 dark:border-stone-800 pb-2">
        <div className="flex items-center gap-2 text-xs font-bold text-stone-950 dark:text-amber-100 uppercase">
          <Crown className="w-4 h-4 text-amber-800 dark:text-amber-400 shrink-0" />
          <span>Gestão ADM · Usuários VIP e Degustações Diárias</span>
        </div>
        <button
          type="button"
          onClick={loadOverview}
          disabled={loading}
          className="min-h-[32px] inline-flex items-center gap-1 px-2.5 py-1 text-[11px] bg-[#FBF8F1] dark:bg-stone-800 border border-stone-300 dark:border-stone-700 rounded hover:bg-amber-100 cursor-pointer"
        >
          <RefreshCw className={`w-3 h-3 ${loading ? 'animate-spin' : ''}`} />
          <span>Atualizar</span>
        </button>
      </div>

      {/* Add / Update User VIP or Extra Quota Form */}
      <form onSubmit={handleSaveGrant} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-2.5 items-end">
        <div className="lg:col-span-4">
          <label className="block text-[11px] font-bold text-stone-700 dark:text-stone-300 mb-1">
            E-MAIL DO USUÁRIO
          </label>
          <input
            type="email"
            required
            value={emailInput}
            onChange={(e) => setEmailInput(e.target.value)}
            placeholder="usuario@gmail.com"
            className="w-full min-h-[40px] px-2.5 py-1.5 text-xs bg-[#FBF8F1] dark:bg-[#141210] border border-stone-400 dark:border-stone-700 rounded"
          />
        </div>

        <div className="lg:col-span-2 flex items-center min-h-[40px]">
          <label className="inline-flex items-center gap-2 text-xs font-bold text-stone-900 dark:text-amber-100 cursor-pointer">
            <input
              type="checkbox"
              checked={isVipInput}
              onChange={(e) => setIsVipInput(e.target.checked)}
              className="w-4 h-4 accent-amber-900 rounded cursor-pointer"
            />
            <span>VIP (Ilimitado)</span>
          </label>
        </div>

        {!isVipInput && (
          <>
            <div className="lg:col-span-2">
              <label className="block text-[11px] font-bold text-stone-700 dark:text-stone-300 mb-1">
                LIMITE / DIA
              </label>
              <input
                type="number"
                min={5}
                max={500}
                value={dailyLimitInput}
                onChange={(e) => setDailyLimitInput(Math.max(5, Number(e.target.value) || 5))}
                className="w-full min-h-[40px] px-2.5 py-1.5 text-xs bg-[#FBF8F1] dark:bg-[#141210] border border-stone-400 dark:border-stone-700 rounded tabular-nums"
              />
            </div>

            <div className="lg:col-span-2">
              <label className="block text-[11px] font-bold text-stone-700 dark:text-stone-300 mb-1">
                + EXTRAS HOJE
              </label>
              <input
                type="number"
                min={0}
                max={500}
                value={bonusTodayInput}
                onChange={(e) => setBonusTodayInput(Math.max(0, Number(e.target.value) || 0))}
                className="w-full min-h-[40px] px-2.5 py-1.5 text-xs bg-[#FBF8F1] dark:bg-[#141210] border border-stone-400 dark:border-stone-700 rounded tabular-nums"
              />
            </div>
          </>
        )}

        <div className={isVipInput ? 'lg:col-span-4' : 'lg:col-span-2'}>
          <label className="block text-[11px] font-bold text-stone-700 dark:text-stone-300 mb-1">
            OBSERVAÇÃO
          </label>
          <input
            type="text"
            maxLength={80}
            value={noteInput}
            onChange={(e) => setNoteInput(e.target.value)}
            placeholder="Opcional (ex: Delegacia)"
            className="w-full min-h-[40px] px-2.5 py-1.5 text-xs bg-[#FBF8F1] dark:bg-[#141210] border border-stone-400 dark:border-stone-700 rounded"
          />
        </div>

        <div className="lg:col-span-2 sm:col-span-2 lg:col-start-11">
          <button
            type="submit"
            disabled={saving}
            className="w-full min-h-[40px] inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-bold text-white bg-stone-900 hover:bg-stone-800 dark:bg-amber-800 dark:hover:bg-amber-700 disabled:opacity-50 rounded cursor-pointer whitespace-nowrap"
          >
            <UserCheck className="w-3.5 h-3.5 shrink-0" />
            <span>{saving ? 'Salvando...' : 'Aplicar'}</span>
          </button>
        </div>
      </form>

      {feedback && (
        <div
          className={`p-2.5 rounded border text-xs ${
            feedback.type === 'ok'
              ? 'bg-emerald-950/10 dark:bg-emerald-950/35 border-emerald-700/50 text-emerald-900 dark:text-emerald-200'
              : 'bg-rose-950/10 dark:bg-rose-950/35 border-rose-700/50 text-rose-900 dark:text-rose-200'
          }`}
        >
          {feedback.text}
        </div>
      )}

      {/* Active VIP & Custom Quota Grants */}
      <div className="space-y-2">
        <div className="text-[11px] font-bold uppercase text-stone-700 dark:text-stone-300">
          Usuários VIP e Cotas Ampliadas ({grants.length})
        </div>

        {grants.length === 0 ? (
          <p className="text-xs text-stone-600 dark:text-stone-400">
            Nenhum usuário VIP ou com cota ampliada ainda. Informe um e-mail acima para liberar.
          </p>
        ) : (
          <div className="divide-y divide-stone-300 dark:divide-stone-800 bg-[#FBF8F1] dark:bg-[#141210] border border-stone-300 dark:border-stone-700 rounded">
            {grants.map((g) => {
              const effectiveDaily = g.dailyLimit + g.bonusUsesToday;
              return (
                <div
                  key={g.email}
                  className="p-2.5 flex flex-wrap items-center justify-between gap-2 text-xs"
                >
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-bold text-stone-950 dark:text-amber-50 break-all">
                        {g.email}
                      </span>
                      <span aria-hidden="true" className="text-stone-400">·</span>
                      {g.isVip ? (
                        <span className="font-bold text-emerald-800 dark:text-emerald-300">
                          VIP · Ilimitado
                        </span>
                      ) : (
                        <span className="tabular-nums font-bold text-amber-900 dark:text-amber-300">
                          {g.usedToday}/{effectiveDaily} hoje
                          {g.bonusUsesToday > 0 ? ` (+${g.bonusUsesToday} extra)` : ''}
                        </span>
                      )}
                    </div>
                    {g.note && (
                      <div className="text-[11px] text-stone-600 dark:text-stone-400">
                        {g.note}
                      </div>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => handleQuickToggleVip(g.email, !g.isVip, g.dailyLimit)}
                      className="min-h-[34px] px-2.5 py-1 text-[11px] font-bold bg-[#EBE4D6] dark:bg-stone-800 hover:bg-amber-100 border border-stone-400 dark:border-stone-700 rounded cursor-pointer whitespace-nowrap"
                    >
                      {g.isVip ? 'Remover VIP' : 'Tornar VIP'}
                    </button>
                    {!g.isVip && (
                      <>
                        <button
                          type="button"
                          disabled={saving}
                          onClick={() => handleQuickAddBonus(g.email, 5)}
                          className="min-h-[34px] inline-flex items-center gap-0.5 px-2 py-1 text-[11px] font-bold bg-[#EBE4D6] dark:bg-stone-800 hover:bg-emerald-100 border border-stone-400 dark:border-stone-700 rounded cursor-pointer whitespace-nowrap"
                        >
                          <Plus className="w-3 h-3" />
                          <span>5 hoje</span>
                        </button>
                        <button
                          type="button"
                          disabled={saving}
                          onClick={() => handleQuickAddBonus(g.email, 10)}
                          className="min-h-[34px] inline-flex items-center gap-0.5 px-2 py-1 text-[11px] font-bold bg-[#EBE4D6] dark:bg-stone-800 hover:bg-emerald-100 border border-stone-400 dark:border-stone-700 rounded cursor-pointer whitespace-nowrap"
                        >
                          <Plus className="w-3 h-3" />
                          <span>10 hoje</span>
                        </button>
                      </>
                    )}
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => handleRemoveGrant(g.email)}
                      title="Voltar para 05 usos/dia"
                      className="min-h-[34px] px-2 py-1 text-[11px] text-rose-800 dark:text-rose-300 bg-[#EBE4D6] dark:bg-stone-800 hover:bg-rose-50 border border-stone-400 dark:border-stone-700 rounded cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Recently Logged-in Standard Users (1-Click Promote or Boost) */}
      {ungrantedKnownUsers.length > 0 && (
        <div className="space-y-2">
          <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase text-stone-700 dark:text-stone-300">
            <Users className="w-3.5 h-3.5" />
            <span>Usuários Recentes na Degustação ({ungrantedKnownUsers.length})</span>
          </div>
          <div className="divide-y divide-stone-300 dark:divide-stone-800 bg-[#FBF8F1] dark:bg-[#141210] border border-stone-300 dark:border-stone-700 rounded">
            {ungrantedKnownUsers.map((u) => (
              <div
                key={u.email}
                className="p-2.5 flex flex-wrap items-center justify-between gap-2 text-xs"
              >
                <div className="flex flex-wrap items-center gap-2 min-w-0">
                  <span className="font-bold text-stone-900 dark:text-stone-100 break-all">
                    {u.email}
                  </span>
                  <span aria-hidden="true" className="text-stone-400">·</span>
                  <span className="tabular-nums text-stone-600 dark:text-stone-400">
                    {u.usedToday}/5 hoje
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => handleQuickToggleVip(u.email, true, 5)}
                    className="min-h-[34px] px-2.5 py-1 text-[11px] font-bold text-amber-50 bg-amber-900 hover:bg-amber-800 rounded cursor-pointer whitespace-nowrap"
                  >
                    Tornar VIP
                  </button>
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => handleQuickAddBonus(u.email, 5)}
                    className="min-h-[34px] inline-flex items-center gap-0.5 px-2 py-1 text-[11px] font-bold bg-[#EBE4D6] dark:bg-stone-800 hover:bg-emerald-100 border border-stone-400 dark:border-stone-700 rounded cursor-pointer whitespace-nowrap"
                  >
                    <Plus className="w-3 h-3" />
                    <span>5 hoje</span>
                  </button>
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => handleQuickAddBonus(u.email, 10)}
                    className="min-h-[34px] inline-flex items-center gap-0.5 px-2 py-1 text-[11px] font-bold bg-[#EBE4D6] dark:bg-stone-800 hover:bg-emerald-100 border border-stone-400 dark:border-stone-700 rounded cursor-pointer whitespace-nowrap"
                  >
                    <Plus className="w-3 h-3" />
                    <span>10 hoje</span>
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </section>
  );
};
