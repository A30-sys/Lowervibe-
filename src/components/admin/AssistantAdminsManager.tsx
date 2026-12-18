import {
  Check,
  Copy,
  Loader2,
  Mail,
  PauseCircle,
  PlayCircle,
  ShieldCheck,
  Trash2,
  UserPlus,
  Users,
} from 'lucide-react';
import React, { useEffect, useState } from 'react';
import {
  inviteAssistantAdmin,
  listAssistantAdmins,
  PRIMARY_ADMIN_EMAIL,
  removeAssistantAdmin,
  updateAssistantAdmin,
} from '../../services/authService';
import {
  ADMIN_SECTION_DEFINITIONS,
  AdminSectionPermission,
  AssistantAdminInvite,
} from '../../types';
import { useToast } from '../../context/ToastContext';

interface AssistantAdminsManagerProps {
  onInviteCountChange?: (count: number) => void;
}

export const AssistantAdminsManager: React.FC<AssistantAdminsManagerProps> = ({
  onInviteCountChange,
}) => {
  const { showToast } = useToast();
  const [assistants, setAssistants] = useState<AssistantAdminInvite[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const [emailInput, setEmailInput] = useState('');
  const [nameInput, setNameInput] = useState('');
  const [roleInput, setRoleInput] = useState('Assistant Administrator');
  const [selectedPerms, setSelectedPerms] = useState<AdminSectionPermission[]>([
    'overview',
    'applications',
    'support',
  ]);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingPerms, setEditingPerms] = useState<AdminSectionPermission[]>([]);
  const [busyId, setBusyId] = useState<string | null>(null);

  const loadList = async () => {
    setLoading(true);
    try {
      const items = await listAssistantAdmins();
      setAssistants(items);
      onInviteCountChange?.(items.filter((a) => a.active && a.status !== 'revoked').length);
    } catch {
      showToast('Could not load assistant team list.', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadList();
  }, []);

  const togglePerm = (perm: AdminSectionPermission, list: AdminSectionPermission[]) =>
    list.includes(perm) ? list.filter((p) => p !== perm) : [...list, perm];

  const getInviteUrl = () => {
    const origin =
      typeof window !== 'undefined' && window.location.origin
        ? window.location.origin
        : 'https://lowervibemusic.web.app';
    return `${origin}/administrationside/login?invite=assistant`;
  };

  const handleCopyInviteLink = async (email?: string) => {
    const url = email
      ? `${getInviteUrl()}&email=${encodeURIComponent(email)}`
      : getInviteUrl();
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(url);
        showToast('Assistant admin sign-in link copied!', 'success');
        return;
      }
      const textarea = document.createElement('textarea');
      textarea.value = url;
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.select();
      const ok = document.execCommand('copy');
      document.body.removeChild(textarea);
      if (ok) {
        showToast('Assistant admin sign-in link copied!', 'success');
      } else {
        showToast(url, 'info');
      }
    } catch {
      showToast('Could not copy link automatically. Copy from address bar.', 'error');
    }
  };

  const handleInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await inviteAssistantAdmin({
        email: emailInput,
        displayName: nameInput,
        roleTitle: roleInput,
        permissions: selectedPerms,
      });
      if (!res.success || !res.invite) {
        showToast(res.error || 'Could not invite assistant administrator.', 'error');
        return;
      }
      setEmailInput('');
      setNameInput('');
      setRoleInput('Assistant Administrator');
      showToast(
        `Invited ${res.invite.email} with ${res.invite.permissions.length} assigned section(s).`,
        'success'
      );
      await loadList();
    } finally {
      setSaving(false);
    }
  };

  const handleSavePermissions = async (assistant: AssistantAdminInvite) => {
    if (editingPerms.length === 0) {
      showToast('Keep at least one section enabled or pause the assistant.', 'error');
      return;
    }
    setBusyId(assistant.id);
    try {
      const res = await updateAssistantAdmin(assistant.id, {
        permissions: editingPerms,
      });
      if (!res.success) {
        showToast(res.error || 'Could not update permissions.', 'error');
        return;
      }
      setEditingId(null);
      showToast(`Updated permissions for ${assistant.email}.`, 'success');
      await loadList();
    } finally {
      setBusyId(null);
    }
  };

  const handleToggleActive = async (assistant: AssistantAdminInvite) => {
    setBusyId(assistant.id);
    try {
      const nextActive = !assistant.active;
      const res = await updateAssistantAdmin(assistant.id, {
        active: nextActive,
        status: nextActive ? 'active' : 'revoked',
      });
      if (!res.success) {
        showToast(res.error || 'Could not update status.', 'error');
        return;
      }
      showToast(
        nextActive
          ? `Reactivated ${assistant.email}.`
          : `Paused staff access for ${assistant.email}.`,
        'success'
      );
      await loadList();
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (assistant: AssistantAdminInvite) => {
    setBusyId(assistant.id);
    try {
      const res = await removeAssistantAdmin(assistant.id);
      if (!res.success) {
        showToast(res.error || 'Could not remove assistant.', 'error');
        return;
      }
      showToast(`Removed ${assistant.email} from administration.`, 'success');
      await loadList();
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-6">
      {/* Head Admin Header */}
      <div className="p-5 sm:p-6 rounded-3xl bg-[var(--surface)] border border-[var(--border)] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-xs font-mono font-bold text-[var(--accent-text)]">
            <ShieldCheck className="w-4 h-4 shrink-0" />
            <span>Head Admin Only · {PRIMARY_ADMIN_EMAIL}</span>
          </div>
          <h2 className="text-lg font-extrabold font-heading text-[var(--text)]">
            Assistant Administrators
          </h2>
          <p className="text-xs text-[var(--text-muted)] max-w-2xl leading-relaxed">
            Invite trusted team members by Google email and choose the exact parts of LOWERVIBE they may manage.
            Assistant staff only see listening duration across the platform and queues — never raw song counts.
          </p>
        </div>
        <button
          type="button"
          onClick={() => handleCopyInviteLink()}
          className="px-4 py-2.5 rounded-2xl bg-[var(--surface-2)] border border-[var(--border-strong)] text-xs font-bold text-[var(--text)] hover:border-[var(--accent)] transition inline-flex items-center gap-2 cursor-pointer shrink-0 min-h-[44px]"
        >
          <Copy className="w-4 h-4 text-[var(--accent-text)]" />
          <span>Copy Staff Sign-In Link</span>
        </button>
      </div>

      {/* Invite Form */}
      <form
        onSubmit={handleInvite}
        className="p-5 sm:p-6 rounded-3xl bg-[var(--surface)] border border-[var(--border)] space-y-5"
      >
        <div className="flex items-center gap-2 text-sm font-bold text-[var(--text)]">
          <UserPlus className="w-4 h-4 text-[var(--accent-text)]" />
          <span>Invite New Assistant Administrator</span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <label className="space-y-1.5 text-xs">
            <span className="font-semibold text-[var(--text-muted)]">Google Email *</span>
            <input
              type="email"
              required
              value={emailInput}
              onChange={(e) => setEmailInput(e.target.value)}
              placeholder="assistant@gmail.com"
              className="w-full h-11 px-3.5 rounded-xl bg-[var(--surface-2)] border border-[var(--border)] text-[var(--text)] placeholder:text-[var(--text-muted)]/60 focus:outline-none focus:border-[var(--accent)]"
            />
          </label>
          <label className="space-y-1.5 text-xs">
            <span className="font-semibold text-[var(--text-muted)]">Full Name</span>
            <input
              type="text"
              value={nameInput}
              onChange={(e) => setNameInput(e.target.value)}
              placeholder="e.g. Grace Banda"
              className="w-full h-11 px-3.5 rounded-xl bg-[var(--surface-2)] border border-[var(--border)] text-[var(--text)] placeholder:text-[var(--text-muted)]/60 focus:outline-none focus:border-[var(--accent)]"
            />
          </label>
          <label className="space-y-1.5 text-xs">
            <span className="font-semibold text-[var(--text-muted)]">Assigned Title</span>
            <input
              type="text"
              value={roleInput}
              onChange={(e) => setRoleInput(e.target.value)}
              placeholder="e.g. Support Moderator"
              className="w-full h-11 px-3.5 rounded-xl bg-[var(--surface-2)] border border-[var(--border)] text-[var(--text)] placeholder:text-[var(--text-muted)]/60 focus:outline-none focus:border-[var(--accent)]"
            />
          </label>
        </div>

        <div className="space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-[var(--text)]">
              Choose Sections This Assistant Can Manage ({selectedPerms.length} selected)
            </span>
            <div className="flex items-center gap-3 text-[11px] font-semibold">
              <button
                type="button"
                onClick={() =>
                  setSelectedPerms(ADMIN_SECTION_DEFINITIONS.map((s) => s.id))
                }
                className="text-[var(--accent-text)] hover:underline cursor-pointer"
              >
                Select all
              </button>
              <button
                type="button"
                onClick={() => setSelectedPerms(['overview'])}
                className="text-[var(--text-muted)] hover:text-[var(--text)] hover:underline cursor-pointer"
              >
                Clear
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
            {ADMIN_SECTION_DEFINITIONS.map((section) => {
              const checked = selectedPerms.includes(section.id);
              return (
                <button
                  key={section.id}
                  type="button"
                  onClick={() =>
                    setSelectedPerms((prev) => togglePerm(section.id, prev))
                  }
                  className={`p-3 rounded-2xl border text-left transition cursor-pointer flex items-start gap-2.5 ${
                    checked
                      ? 'bg-[var(--accent)]/12 border-[var(--accent)]/60 text-[var(--text)]'
                      : 'bg-[var(--surface-2)]/60 border-[var(--border)] text-[var(--text-muted)] hover:border-[var(--border-strong)]'
                  }`}
                >
                  <span
                    className={`w-4 h-4 rounded-md border mt-0.5 flex items-center justify-center shrink-0 ${
                      checked
                        ? 'bg-[var(--accent)] border-[var(--accent)] text-[var(--accent-contrast)]'
                        : 'border-[var(--border-strong)]'
                    }`}
                  >
                    {checked && <Check className="w-3 h-3 stroke-[3]" />}
                  </span>
                  <span className="min-w-0">
                    <span className="block text-xs font-bold text-[var(--text)] truncate">
                      {section.label}
                    </span>
                    <span className="block text-[11px] text-[var(--text-muted)] leading-snug">
                      {section.description}
                    </span>
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <p className="text-[11px] text-[var(--text-muted)]">
            After saving, share the sign-in link or email them to sign in with Google at{' '}
            <span className="font-mono text-[var(--text)]">/administrationside/login</span>.
          </p>
          <button
            type="submit"
            disabled={saving}
            className="px-5 py-2.5 rounded-2xl bg-[var(--accent)] text-[var(--accent-contrast)] text-xs font-extrabold inline-flex items-center gap-2 hover:brightness-95 transition cursor-pointer min-h-[44px] disabled:opacity-60"
          >
            {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <UserPlus className="w-4 h-4" />}
            <span>{saving ? 'Inviting...' : 'Invite Assistant'}</span>
          </button>
        </div>
      </form>

      {/* Active & Invited Assistants List */}
      <div className="space-y-3">
        <div className="flex items-center gap-2 text-xs font-mono font-bold text-[var(--text-muted)]">
          <Users className="w-4 h-4" />
          <span>Invited Staff ({assistants.length})</span>
        </div>

        {loading ? (
          <div className="p-8 rounded-3xl bg-[var(--surface)] border border-[var(--border)] flex items-center justify-center gap-2 text-xs text-[var(--text-muted)]">
            <Loader2 className="w-4 h-4 animate-spin" />
            <span>Loading assistant administrators...</span>
          </div>
        ) : assistants.length === 0 ? (
          <div className="p-8 rounded-3xl bg-[var(--surface)] border border-[var(--border)] text-center space-y-1.5">
            <p className="text-sm font-bold text-[var(--text)]">No assistant administrators yet</p>
            <p className="text-xs text-[var(--text-muted)]">
              Use the form above to invite a collaborator with exact section permissions.
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {assistants.map((assistant) => {
              const isEditing = editingId === assistant.id;
              const isBusy = busyId === assistant.id;
              const mailtoHref = `mailto:${encodeURIComponent(
                assistant.email
              )}?subject=${encodeURIComponent(
                'LOWERVIBE Assistant Administrator Invitation'
              )}&body=${encodeURIComponent(
                `Hello ${assistant.displayName || ''},\n\nYou have been invited by Head Admin (${PRIMARY_ADMIN_EMAIL}) to join LOWERVIBE Administration as ${assistant.roleTitle || 'Assistant Administrator'}.\n\nAssigned sections: ${assistant.permissions.join(', ')}\n\nSign in using your verified Google account here:\n${getInviteUrl()}&email=${encodeURIComponent(assistant.email)}\n\n— LOWERVIBE Media House (lowervibe@gmail.com)`
              )}`;

              return (
                <div
                  key={assistant.id}
                  className="p-5 rounded-3xl bg-[var(--surface)] border border-[var(--border)] space-y-4"
                >
                  <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-bold text-[var(--text)] truncate">
                          {assistant.displayName || assistant.email}
                        </span>
                        <span className="text-[11px] font-mono text-[var(--text-muted)]">
                          · {assistant.roleTitle || 'Assistant'}
                        </span>
                        <span
                          className={`text-[11px] font-semibold ${
                            assistant.active && assistant.status !== 'revoked'
                              ? 'text-emerald-500'
                              : 'text-amber-500'
                          }`}
                        >
                          · {assistant.active && assistant.status !== 'revoked' ? 'Active' : 'Paused'}
                        </span>
                      </div>
                      <p className="text-xs font-mono text-[var(--text-muted)] truncate">
                        {assistant.email}
                      </p>
                      <p className="text-[11px] text-[var(--text-muted)]">
                        Access:{' '}
                        <span className="text-[var(--text)] font-medium">
                          {assistant.permissions
                            .map(
                              (pid) =>
                                ADMIN_SECTION_DEFINITIONS.find((d) => d.id === pid)?.label || pid
                            )
                            .join(' · ')}
                        </span>
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <a
                        href={mailtoHref}
                        className="px-3 py-2 rounded-xl bg-[var(--surface-2)] border border-[var(--border)] text-xs font-semibold text-[var(--text)] hover:border-[var(--accent)] transition inline-flex items-center gap-1.5 min-h-[40px]"
                      >
                        <Mail className="w-3.5 h-3.5 text-[var(--accent-text)]" />
                        <span>Email</span>
                      </a>
                      <button
                        type="button"
                        onClick={() => handleCopyInviteLink(assistant.email)}
                        className="px-3 py-2 rounded-xl bg-[var(--surface-2)] border border-[var(--border)] text-xs font-semibold text-[var(--text)] hover:border-[var(--accent)] transition inline-flex items-center gap-1.5 cursor-pointer min-h-[40px]"
                      >
                        <Copy className="w-3.5 h-3.5" />
                        <span>Link</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          if (isEditing) {
                            setEditingId(null);
                          } else {
                            setEditingId(assistant.id);
                            setEditingPerms(assistant.permissions);
                          }
                        }}
                        className="px-3 py-2 rounded-xl bg-[var(--surface-2)] border border-[var(--border)] text-xs font-semibold text-[var(--text)] hover:border-[var(--accent)] transition cursor-pointer min-h-[40px]"
                      >
                        {isEditing ? 'Cancel' : 'Edit Parts'}
                      </button>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleToggleActive(assistant)}
                        className="p-2 rounded-xl bg-[var(--surface-2)] border border-[var(--border)] text-[var(--text-muted)] hover:text-[var(--text)] transition cursor-pointer min-h-[40px] min-w-[40px] flex items-center justify-center"
                        title={assistant.active ? 'Pause access' : 'Reactivate access'}
                      >
                        {assistant.active ? (
                          <PauseCircle className="w-4 h-4 text-amber-500" />
                        ) : (
                          <PlayCircle className="w-4 h-4 text-emerald-500" />
                        )}
                      </button>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleDelete(assistant)}
                        className="p-2 rounded-xl bg-[var(--danger)]/10 border border-[var(--danger)]/30 text-[var(--danger)] hover:bg-[var(--danger)]/20 transition cursor-pointer min-h-[40px] min-w-[40px] flex items-center justify-center"
                        title="Remove assistant"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>

                  {isEditing && (
                    <div className="pt-3 border-t border-[var(--border)] space-y-3">
                      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2">
                        {ADMIN_SECTION_DEFINITIONS.map((section) => {
                          const checked = editingPerms.includes(section.id);
                          return (
                            <button
                              key={section.id}
                              type="button"
                              onClick={() =>
                                setEditingPerms((prev) => togglePerm(section.id, prev))
                              }
                              className={`px-3 py-2 rounded-xl border text-left text-xs font-semibold flex items-center gap-2 cursor-pointer ${
                                checked
                                  ? 'bg-[var(--accent)]/12 border-[var(--accent)]/60 text-[var(--text)]'
                                  : 'bg-[var(--surface-2)] border-[var(--border)] text-[var(--text-muted)]'
                              }`}
                            >
                              <Check className={`w-3.5 h-3.5 ${checked ? 'opacity-100 text-[var(--accent-text)]' : 'opacity-20'}`} />
                              <span className="truncate">{section.label}</span>
                            </button>
                          );
                        })}
                      </div>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleSavePermissions(assistant)}
                        className="px-4 py-2 rounded-xl bg-[var(--accent)] text-[var(--accent-contrast)] text-xs font-extrabold cursor-pointer min-h-[40px]"
                      >
                        {isBusy ? 'Saving...' : 'Save Permissions'}
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
