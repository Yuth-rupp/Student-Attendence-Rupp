import React, { useMemo, useState } from 'react';
import { Pencil, RotateCcw, Search, Trash2, UserPlus } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { useData } from '../../contexts/DataContext';
import { useLanguage } from '../../contexts/LanguageContext';
import { deleteInviteDoc, saveInvite, updateUserAccount } from '../../lib/firestoreService';
import type { UserInvite, UserProfile, UserRole } from '../../types/models';
import {
  AvatarChip,
  BentoCard,
  Button,
  ConfirmDialog,
  EmptyState,
  Input,
  Modal,
  PaginationBar,
  Select,
  StatusBadge,
  useToast,
} from '../ui/DesignSystem';

const PAGE_SIZE = 10;

export const UsersInvitesPanel: React.FC<{
  onError: (msg: string | null) => void;
}> = ({ onError }) => {
  const { profile, isDemoMode } = useAuth();
  const { data, refreshScope, mutateDemo, serverTime } = useData();
  const { t } = useLanguage();
  const { pushToast } = useToast();

  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState<string>('all');
  const [page, setPage] = useState(1);
  const [busy, setBusy] = useState(false);

  const [inviteOpen, setInviteOpen] = useState(false);
  const [editingInvite, setEditingInvite] = useState<UserInvite | null>(null);
  const [inviteForm, setInviteForm] = useState({
    email: '',
    name: '',
    role: 'student' as UserRole,
    departmentId: '',
    studentCode: '',
  });
  const [revokeInviteTarget, setRevokeInviteTarget] = useState<UserInvite | null>(null);

  const [editingUser, setEditingUser] = useState<UserProfile | null>(null);
  const [userForm, setUserForm] = useState({
    role: 'student' as UserRole,
    departmentId: '',
    studentCode: '',
  });

  const [confirmUser, setConfirmUser] = useState<UserProfile | null>(null);

  const filteredUsers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return data.users.filter((u) => {
      if (roleFilter !== 'all' && u.role !== roleFilter) return false;
      if (!q) return true;
      return (
        u.name.toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q) ||
        (u.studentCode ?? '').toLowerCase().includes(q)
      );
    });
  }, [data.users, roleFilter, search]);

  const pendingInvites = useMemo(
    () => data.invites.filter((i) => !i.linkedUid),
    [data.invites]
  );

  if (!profile) return null;

  const hasFilters = search.trim() !== '' || roleFilter !== 'all';
  const totalUserPages = Math.max(1, Math.ceil(filteredUsers.length / PAGE_SIZE));
  const pagedUsers = filteredUsers.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  const resetFilters = () => {
    setSearch('');
    setRoleFilter('all');
    setPage(1);
  };

  const openNewInvite = () => {
    setEditingInvite(null);
    setInviteForm({ email: '', name: '', role: 'student', departmentId: '', studentCode: '' });
    setInviteOpen(true);
  };

  const openEditInvite = (inv: UserInvite) => {
    setEditingInvite(inv);
    setInviteForm({
      email: inv.email,
      name: inv.name,
      role: inv.role,
      departmentId: inv.departmentId || '',
      studentCode: inv.studentCode || '',
    });
    setInviteOpen(true);
  };

  const openEditUser = (u: UserProfile) => {
    setEditingUser(u);
    setUserForm({
      role: u.role,
      departmentId: u.departmentId || '',
      studentCode: u.studentCode || '',
    });
  };

  const handleSaveInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    onError(null);
    if (!inviteForm.email.includes('@') || inviteForm.name.trim().length < 2) {
      onError(t.settings.displayNameMinError);
      return;
    }
    setBusy(true);
    try {
      const email = inviteForm.email.trim().toLowerCase();
      if (isDemoMode) {
        mutateDemo((prev) => ({
          ...prev,
          invites: [
            {
              id: email,
              email,
              name: inviteForm.name.trim(),
              role: inviteForm.role,
              departmentId: inviteForm.departmentId,
              studentCode: inviteForm.studentCode.trim(),
              active: editingInvite ? editingInvite.active : true,
              linkedUid: '',
              createdByUid: editingInvite?.createdByUid ?? profile.uid,
              createdAt: editingInvite?.createdAt ?? serverTime.iso,
              updatedAt: serverTime.iso,
            },
            ...prev.invites.filter((i) => i.email !== email),
          ],
        }));
      } else {
        await saveInvite(profile, {
          email,
          name: inviteForm.name.trim(),
          role: inviteForm.role,
          departmentId: inviteForm.departmentId,
          studentCode: inviteForm.studentCode.trim(),
          active: editingInvite ? editingInvite.active : true,
        });
        await refreshScope(['invites']);
      }
      const roleLabel = t.roles[inviteForm.role];
      pushToast({
        message: editingInvite
          ? t.extras.inviteUpdatedSuccess.replace('{email}', email)
          : t.admin.inviteAddedSuccess.replace('{email}', email).replace('{role}', roleLabel),
        tone: 'success',
      });
      setInviteForm({ email: '', name: '', role: 'student', departmentId: '', studentCode: '' });
      setEditingInvite(null);
      setInviteOpen(false);
    } catch (err) {
      onError(err instanceof Error ? err.message : t.common.somethingWentWrong);
    } finally {
      setBusy(false);
    }
  };

  const handleRevokeInvite = async () => {
    if (!revokeInviteTarget) return;
    onError(null);
    setBusy(true);
    try {
      const email = revokeInviteTarget.email.toLowerCase();
      if (isDemoMode) {
        mutateDemo((prev) => ({
          ...prev,
          invites: prev.invites.filter((i) => i.email.toLowerCase() !== email),
        }));
      } else {
        await deleteInviteDoc(profile, email);
        await refreshScope(['invites']);
      }
      pushToast({
        message: t.extras.inviteRevokedSuccess.replace('{email}', email),
        tone: 'info',
      });
      setRevokeInviteTarget(null);
    } catch (err) {
      onError(err instanceof Error ? err.message : t.common.somethingWentWrong);
    } finally {
      setBusy(false);
    }
  };

  const handleSaveUserEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingUser) return;
    onError(null);
    setBusy(true);
    try {
      const updates = {
        role: userForm.role,
        departmentId: userForm.departmentId,
        studentCode: userForm.studentCode.trim(),
      };
      if (isDemoMode) {
        mutateDemo((prev) => ({
          ...prev,
          users: prev.users.map((u) =>
            u.uid === editingUser.uid ? { ...u, ...updates, updatedAt: serverTime.iso } : u
          ),
          invites: prev.invites.map((i) =>
            i.email.toLowerCase() === editingUser.email.toLowerCase()
              ? { ...i, ...updates, updatedAt: serverTime.iso }
              : i
          ),
        }));
      } else {
        await updateUserAccount(profile, editingUser, updates);
        await refreshScope(['users', 'invites']);
      }
      pushToast({
        message: t.extras.userUpdatedSuccess.replace('{name}', editingUser.name),
        tone: 'success',
      });
      setEditingUser(null);
    } catch (err) {
      onError(err instanceof Error ? err.message : t.common.somethingWentWrong);
    } finally {
      setBusy(false);
    }
  };

  const handleToggleUserActive = async () => {
    if (!confirmUser) return;
    onError(null);
    setBusy(true);
    try {
      const nextActive = !confirmUser.active;
      if (isDemoMode) {
        mutateDemo((prev) => ({
          ...prev,
          users: prev.users.map((u) => (u.uid === confirmUser.uid ? { ...u, active: nextActive } : u)),
        }));
      } else {
        await updateUserAccount(profile, confirmUser, { active: nextActive });
        await refreshScope(['users', 'invites']);
      }
      pushToast({
        message: (nextActive ? t.admin.userActivatedSuccess : t.admin.userDeactivatedSuccess).replace(
          '{name}',
          confirmUser.name
        ),
        tone: nextActive ? 'success' : 'warning',
      });
      setConfirmUser(null);
    } catch (err) {
      onError(err instanceof Error ? err.message : t.common.somethingWentWrong);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      <BentoCard className="p-4 sm:p-5 flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex flex-col sm:flex-row gap-3 flex-1">
          <div className="relative flex-1 max-w-md">
            <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-ink-muted" />
            <input
              type="search"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder={t.admin.searchUsersPlaceholder}
              className="w-full min-h-[44px] pl-10 pr-4 rounded-[12px] border border-line-strong bg-surface text-ink text-[15px] placeholder:text-ink-muted/70"
            />
          </div>
          <Select
            aria-label={t.admin.filterByRole}
            value={roleFilter}
            onChange={(e) => {
              setRoleFilter(e.target.value);
              setPage(1);
            }}
            className="sm:w-52"
          >
            <option value="all">{t.admin.allRoles}</option>
            <option value="admin">{t.roles.admin}</option>
            <option value="hod">{t.roles.hod}</option>
            <option value="lecturer">{t.roles.lecturer}</option>
            <option value="class_monitor">{t.roles.class_monitor}</option>
            <option value="student">{t.roles.student}</option>
          </Select>
        </div>
        <Button onClick={openNewInvite}>
          <UserPlus className="w-4 h-4" />
          <span>{t.admin.addUserByEmail}</span>
        </Button>
      </BentoCard>

      <BentoCard className="p-4 sm:p-5 space-y-4">
        <h2 className="font-display text-[19px] font-bold tabular-nums">
          {t.admin.linkedAccounts} ({filteredUsers.length})
        </h2>
        {pagedUsers.length === 0 ? (
          <EmptyState
            title={t.admin.noLinkedUsersTitle}
            description={t.admin.noLinkedUsersDesc}
            action={
              hasFilters ? (
                <Button variant="secondary" size="sm" onClick={resetFilters}>
                  <RotateCcw className="w-4 h-4" />
                  <span>{t.common.clearFilters}</span>
                </Button>
              ) : undefined
            }
          />
        ) : (
          <>
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-line text-[14px] font-semibold text-ink-muted">
                    <th className="py-3 pr-4">{t.admin.colNameId}</th>
                    <th className="py-3 pr-4">{t.admin.colEmail}</th>
                    <th className="py-3 pr-4">{t.admin.colRole}</th>
                    <th className="py-3 pr-4">{t.admin.colDepartment}</th>
                    <th className="py-3 pr-4">{t.admin.colStatus}</th>
                    <th className="py-3 text-right">{t.admin.colAction}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line text-[15px]">
                  {pagedUsers.map((u) => {
                    const dept = data.departments.find((d) => d.id === u.departmentId);
                    return (
                      <tr key={u.uid} className="hover:bg-surface-subtle/60 transition-colors">
                        <td className="py-3.5 pr-4 font-semibold">
                          <div className="flex items-center gap-3">
                            <AvatarChip name={u.name} seed={u.email} size="sm" />
                            <div>
                              <span>{u.name}</span>
                              {u.studentCode && (
                                <span className="block text-[13px] font-normal text-ink-muted tabular-nums">
                                  {u.studentCode}
                                </span>
                              )}
                            </div>
                          </div>
                        </td>
                        <td className="py-3.5 pr-4 text-ink-muted">{u.email}</td>
                        <td className="py-3.5 pr-4">{t.roles[u.role]}</td>
                        <td className="py-3.5 pr-4">{dept ? dept.name : '—'}</td>
                        <td className="py-3.5 pr-4">
                          <StatusBadge status={u.active ? 'active' : 'inactive'} />
                        </td>
                        <td className="py-3.5 text-right">
                          <div className="inline-flex items-center justify-end gap-2">
                            <Button
                              variant="secondary"
                              size="sm"
                              aria-label={`${t.common.edit} ${u.name}`}
                              onClick={() => openEditUser(u)}
                            >
                              <Pencil className="w-3.5 h-3.5" />
                              <span>{t.common.edit}</span>
                            </Button>
                            {u.uid !== profile.uid && (
                              <Button
                                variant={u.active ? 'danger' : 'success'}
                                size="sm"
                                onClick={() => setConfirmUser(u)}
                              >
                                {u.active ? t.admin.deactivate : t.admin.reactivate}
                              </Button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <div className="md:hidden space-y-3">
              {pagedUsers.map((u) => {
                const dept = data.departments.find((d) => d.id === u.departmentId);
                return (
                  <div
                    key={u.uid}
                    className="p-4 rounded-[14px] border border-line bg-surface-subtle space-y-2.5"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <AvatarChip name={u.name} seed={u.email} size="sm" />
                        <div className="min-w-0">
                          <p className="font-bold text-[16px] truncate">{u.name}</p>
                          <p className="text-[13px] text-ink-muted break-all">{u.email}</p>
                        </div>
                      </div>
                      <StatusBadge status={u.active ? 'active' : 'inactive'} />
                    </div>
                    <div className="flex flex-wrap gap-x-4 gap-y-1 text-[14px] text-ink-muted">
                      <span>
                        {t.admin.colRole}: {t.roles[u.role]}
                      </span>
                      {dept && (
                        <span>
                          {t.admin.deptShort}: {dept.name}
                        </span>
                      )}
                      {u.studentCode && (
                        <span className="tabular-nums">
                          {t.admin.studentIdLabel}: {u.studentCode}
                        </span>
                      )}
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <Button variant="secondary" size="sm" onClick={() => openEditUser(u)} className="flex-1">
                        <Pencil className="w-3.5 h-3.5" />
                        <span>{t.common.edit}</span>
                      </Button>
                      {u.uid !== profile.uid && (
                        <Button
                          variant={u.active ? 'danger' : 'success'}
                          size="sm"
                          onClick={() => setConfirmUser(u)}
                          className="flex-1"
                        >
                          {u.active ? t.admin.deactivate : t.admin.reactivate}
                        </Button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            <PaginationBar
              page={page}
              totalPages={totalUserPages}
              totalItems={filteredUsers.length}
              onPageChange={setPage}
            />
          </>
        )}
      </BentoCard>

      <BentoCard className="p-4 sm:p-5 space-y-3">
        <h2 className="font-display text-[19px] font-bold tabular-nums">
          {t.admin.pendingInvites} ({pendingInvites.length})
        </h2>
        {pendingInvites.length === 0 ? (
          <EmptyState
            icon={<UserPlus className="w-6 h-6" />}
            title={t.admin.noPendingInvitesTitle}
            description={t.admin.noPendingInvitesDesc}
          />
        ) : (
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {pendingInvites.map((inv) => (
              <div
                key={inv.id}
                className="p-3.5 rounded-[14px] border border-line bg-surface-subtle flex flex-col justify-between gap-2.5"
              >
                <div className="space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <AvatarChip name={inv.name} seed={inv.email} size="sm" />
                      <span className="font-bold text-[15px] truncate">{inv.name}</span>
                    </div>
                    <StatusBadge status={inv.active ? 'pending' : 'inactive'} />
                  </div>
                  <span className="block text-[14px] text-ink-muted break-all">{inv.email}</span>
                  <span className="block text-[14px] font-semibold text-violet-ink tabular-nums">
                    {t.roles[inv.role]} {inv.studentCode ? `· ${inv.studentCode}` : ''}
                  </span>
                </div>
                <div className="flex items-center gap-2 pt-2 border-t border-line">
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => openEditInvite(inv)}
                    className="flex-1"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                    <span>{t.common.edit}</span>
                  </Button>
                  <Button
                    variant="danger"
                    size="sm"
                    onClick={() => setRevokeInviteTarget(inv)}
                    className="flex-1"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>{t.extras.revokeInvite}</span>
                  </Button>
                </div>
              </div>
            ))}
          </div>
        )}
      </BentoCard>

      {/* Add / Edit Invite Modal */}
      <Modal
        open={inviteOpen}
        onClose={() => {
          setInviteOpen(false);
          setEditingInvite(null);
        }}
        title={editingInvite ? t.extras.editInvite : t.admin.modalAddUserTitle}
      >
        <form onSubmit={(e) => void handleSaveInvite(e)} className="space-y-4">
          <Input
            label={t.admin.googleEmailLabel}
            type="email"
            required
            disabled={Boolean(editingInvite)}
            placeholder="lecturer@college.edu.kh"
            value={inviteForm.email}
            onChange={(e) => setInviteForm({ ...inviteForm, email: e.target.value })}
          />
          <Input
            label={t.admin.fullNameLabel}
            required
            placeholder="Prof. Sokha Mean"
            value={inviteForm.name}
            onChange={(e) => setInviteForm({ ...inviteForm, name: e.target.value })}
          />
          <Select
            label={t.admin.roleLabel}
            value={inviteForm.role}
            onChange={(e) => setInviteForm({ ...inviteForm, role: e.target.value as UserRole })}
          >
            <option value="student">{t.roles.student}</option>
            <option value="class_monitor">{t.roles.class_monitor}</option>
            <option value="lecturer">{t.roles.lecturer}</option>
            <option value="hod">{t.roles.hod}</option>
            <option value="admin">{t.roles.admin}</option>
          </Select>
          <Select
            label={t.admin.departmentLabel}
            value={inviteForm.departmentId}
            onChange={(e) => setInviteForm({ ...inviteForm, departmentId: e.target.value })}
          >
            <option value="">{t.admin.collegeWide}</option>
            {data.departments.map((d) => (
              <option key={d.id} value={d.id}>
                {d.code} — {d.name}
              </option>
            ))}
          </Select>
          {(inviteForm.role === 'student' || inviteForm.role === 'class_monitor') && (
            <Input
              label={t.admin.studentCodeLabel}
              placeholder="CS-2026-042"
              value={inviteForm.studentCode}
              onChange={(e) => setInviteForm({ ...inviteForm, studentCode: e.target.value })}
            />
          )}
          <div className="flex justify-end gap-2 pt-2">
            <Button
              type="button"
              variant="secondary"
              onClick={() => {
                setInviteOpen(false);
                setEditingInvite(null);
              }}
            >
              {t.common.cancel}
            </Button>
            <Button type="submit" disabled={busy}>
              {editingInvite ? t.extras.saveChanges : t.admin.addUserBtn}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Edit Linked User Modal */}
      <Modal
        open={Boolean(editingUser)}
        onClose={() => setEditingUser(null)}
        title={t.extras.editUser}
      >
        <form onSubmit={(e) => void handleSaveUserEdit(e)} className="space-y-4">
          <div className="flex items-center gap-3 p-3 rounded-[14px] bg-surface-subtle border border-line">
            <AvatarChip name={editingUser?.name ?? ''} seed={editingUser?.email} size="md" />
            <div className="min-w-0">
              <p className="font-bold text-[15px] text-ink truncate">{editingUser?.name}</p>
              <p className="text-[13px] text-ink-muted truncate">{editingUser?.email}</p>
            </div>
          </div>
          <Select
            label={t.admin.roleLabel}
            value={userForm.role}
            onChange={(e) => setUserForm({ ...userForm, role: e.target.value as UserRole })}
          >
            <option value="student">{t.roles.student}</option>
            <option value="class_monitor">{t.roles.class_monitor}</option>
            <option value="lecturer">{t.roles.lecturer}</option>
            <option value="hod">{t.roles.hod}</option>
            <option value="admin">{t.roles.admin}</option>
          </Select>
          <Select
            label={t.admin.departmentLabel}
            value={userForm.departmentId}
            onChange={(e) => setUserForm({ ...userForm, departmentId: e.target.value })}
          >
            <option value="">{t.admin.collegeWide}</option>
            {data.departments.map((d) => (
              <option key={d.id} value={d.id}>
                {d.code} — {d.name}
              </option>
            ))}
          </Select>
          <Input
            label={t.admin.studentCodeLabel}
            placeholder="CS-2026-042"
            value={userForm.studentCode}
            onChange={(e) => setUserForm({ ...userForm, studentCode: e.target.value })}
          />
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={() => setEditingUser(null)}>
              {t.common.cancel}
            </Button>
            <Button type="submit" disabled={busy}>
              {t.extras.saveChanges}
            </Button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(revokeInviteTarget)}
        title={t.extras.revokeInviteTitle}
        message={t.extras.revokeInviteConfirm.replace('{email}', revokeInviteTarget?.email ?? '')}
        confirmLabel={t.extras.revokeInvite}
        danger
        busy={busy}
        onCancel={() => setRevokeInviteTarget(null)}
        onConfirm={() => void handleRevokeInvite()}
      />

      <ConfirmDialog
        open={Boolean(confirmUser)}
        title={confirmUser?.active ? t.admin.deactivateModalTitle : t.admin.reactivateModalTitle}
        message={
          confirmUser?.active
            ? t.admin.deactivateConfirmMsg
                .replace('{name}', confirmUser.name)
                .replace('{appName}', t.appName)
            : t.admin.reactivateConfirmMsg.replace('{name}', confirmUser?.name ?? '')
        }
        confirmLabel={confirmUser?.active ? t.admin.deactivateImmediately : t.admin.reactivate}
        danger={Boolean(confirmUser?.active)}
        busy={busy}
        onCancel={() => setConfirmUser(null)}
        onConfirm={() => void handleToggleUserActive()}
      />
    </div>
  );
};
