'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Copy, KeyRound, Pencil, Plus, ShieldOff, Trash2, UserCheck, UserPlus } from 'lucide-react';
import { Badge, Button, Card, EmptyState, Input, Modal, Select, Spinner } from '@/components/ui/primitives';
import { useToast } from '@/components/ui/Toast';
import { formatDateTime } from '@/lib/utils';

interface StaffMemberRow {
  id: string;
  userId: string;
  fullName: string | null;
  email: string | null;
  phone: string | null;
  role: 'OWNER' | 'MANAGER' | 'WAITER' | 'KITCHEN' | 'CUSTOMER';
  status: 'INVITED' | 'ACTIVE' | 'SUSPENDED' | 'REVOKED';
  department: string | null;
  assignedSection: string | null;
  hasPin: boolean;
  lastActiveAt: string | null;
}

interface InvitationRow {
  id: string;
  fullName: string;
  email: string | null;
  phone: string | null;
  role: string;
  department: string | null;
  status: string;
  expiresAt: string;
}

export default function AdminStaffPage() {
  const { toast } = useToast();
  const [loading, setLoading] = useState(true);
  const [members, setMembers] = useState<StaffMemberRow[]>([]);
  const [invitations, setInvitations] = useState<InvitationRow[]>([]);

  const [inviteOpen, setInviteOpen] = useState(false);
  const [inviteForm, setInviteForm] = useState({
    fullName: '',
    email: '',
    phone: '',
    role: 'WAITER',
    department: '',
    assignedSection: '',
  });
  const [createdInviteUrl, setCreatedInviteUrl] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const [pinTarget, setPinTarget] = useState<StaffMemberRow | null>(null);
  const [pinValue, setPinValue] = useState('');

  const [editTarget, setEditTarget] = useState<StaffMemberRow | null>(null);
  const [editForm, setEditForm] = useState({
    fullName: '',
    role: 'WAITER',
    department: '',
    assignedSection: '',
  });
  const [revokeTarget, setRevokeTarget] = useState<StaffMemberRow | null>(null);

  const loadStaff = useCallback(async () => {
    try {
      const res = await fetch('/api/staff');
      const json = await res.json();
      if (res.ok) {
        setMembers(json.members || []);
        setInvitations(json.invitations || []);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadStaff();
  }, [loadStaff]);

  const handleCreateInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const res = await fetch('/api/staff', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(inviteForm),
      });
      const json = await res.json();
      if (!res.ok) {
        toast({ title: json.error || 'Failed to send invitation', kind: 'error' });
        return;
      }
      setCreatedInviteUrl(json.inviteUrl);
      toast({
        title: json.emailResult?.sent ? 'Invitation emailed via Google SMTP' : 'Invitation link created',
        msg: json.emailResult?.sent
          ? `Sent to ${inviteForm.email}`
          : 'Google SMTP is not configured; copy and share the one-time invite link.',
        kind: json.emailResult?.sent ? 'success' : 'info',
      });
      setInviteForm({ fullName: '', email: '', phone: '', role: 'WAITER', department: '', assignedSection: '' });
      await loadStaff();
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggleStatus = async (member: StaffMemberRow, status: 'ACTIVE' | 'SUSPENDED' | 'REVOKED') => {
    const res = await fetch(`/api/staff/${member.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status }),
    });
    const json = await res.json();
    if (!res.ok) {
      toast({ title: json.error || 'Action failed', kind: 'error' });
      return;
    }
    toast({ title: `Staff status updated to ${status}`, kind: 'success' });
    await loadStaff();
  };

  const openEditModal = (member: StaffMemberRow) => {
    setEditTarget(member);
    setEditForm({
      fullName: member.fullName || '',
      role: member.role,
      department: member.department || '',
      assignedSection: member.assignedSection || '',
    });
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editTarget) return;
    setSubmitting(true);
    try {
      const res = await fetch(`/api/staff/${editTarget.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fullName: editForm.fullName.trim(),
          role: editForm.role,
          department: editForm.department.trim() || null,
          assignedSection: editForm.assignedSection.trim() || null,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        toast({ title: json.error || 'Could not update staff member', kind: 'error' });
        return;
      }
      toast({ title: 'Staff details updated', kind: 'success' });
      setEditTarget(null);
      await loadStaff();
    } finally {
      setSubmitting(false);
    }
  };

  const handleConfirmRevoke = async () => {
    if (!revokeTarget) return;
    setSubmitting(true);
    try {
      await handleToggleStatus(revokeTarget, 'REVOKED');
      setRevokeTarget(null);
    } finally {
      setSubmitting(false);
    }
  };

  const handleSavePin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pinTarget) return;
    setSubmitting(true);
    try {
      const res = await fetch(`/api/staff/${pinTarget.id}/pin`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ pin: pinValue }),
      });
      const json = await res.json();
      if (!res.ok) {
        toast({ title: json.error || 'Failed to update PIN', kind: 'error' });
        return;
      }
      toast({ title: 'Staff terminal PIN updated', kind: 'success' });
      setPinTarget(null);
      setPinValue('');
      await loadStaff();
    } finally {
      setSubmitting(false);
    }
  };

  const handleRevokeInvite = async (invitationId: string) => {
    const res = await fetch(`/api/staff/invitations/${invitationId}`, { method: 'DELETE' });
    if (res.ok) {
      toast({ title: 'Invitation revoked', kind: 'success' });
      await loadStaff();
    }
  };

  if (loading) return <Spinner label="Loading staff directory..." />;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-medium text-[#171717]">Staff and invitations</h1>
          <p className="text-sm text-[#525252]">
            Manage team roles, shared-device PIN access, and single-use email invitations
          </p>
        </div>
        <Button onClick={() => { setCreatedInviteUrl(null); setInviteOpen(true); }}>
          <Plus className="h-4 w-4" strokeWidth={1.75} />
          Invite staff
        </Button>
      </div>

      <Card className="overflow-hidden">
        <div className="border-b border-[#171717]/8 px-5 py-3.5">
          <h2 className="text-sm font-medium text-[#171717]">Team members ({members.length})</h2>
        </div>
        {members.length === 0 ? (
          <div className="p-6">
            <EmptyState title="No staff members yet" subtitle="Invite managers, kitchen staff, or waiters." />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-[#fafafa] text-xs font-medium text-[#737373] border-b border-[#171717]/8">
                <tr>
                  <th className="px-5 py-3">Member</th>
                  <th className="px-5 py-3">Role</th>
                  <th className="px-5 py-3">Section / Dept</th>
                  <th className="px-5 py-3">PIN</th>
                  <th className="px-5 py-3">Last activity</th>
                  <th className="px-5 py-3">Status</th>
                  <th className="px-5 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#171717]/8">
                {members.map((m) => (
                  <tr key={m.id} className="hover:bg-[#fafafa]">
                    <td className="px-5 py-3.5">
                      <p className="font-medium text-[#171717]">{m.fullName || 'Unnamed'}</p>
                      <p className="text-xs text-[#737373]">{m.email || m.phone}</p>
                    </td>
                    <td className="px-5 py-3.5">
                      <Badge tone="neutral">{m.role}</Badge>
                    </td>
                    <td className="px-5 py-3.5 text-xs text-[#525252]">
                      {[m.department, m.assignedSection].filter(Boolean).join(' · ') || '—'}
                    </td>
                    <td className="px-5 py-3.5">
                      <Badge tone={m.hasPin ? 'green' : 'neutral'}>
                        {m.hasPin ? 'Enabled' : 'Not set'}
                      </Badge>
                    </td>
                    <td className="px-5 py-3.5 text-xs text-[#525252] tabular-nums">
                      {m.lastActiveAt ? formatDateTime(m.lastActiveAt) : 'Never'}
                    </td>
                    <td className="px-5 py-3.5">
                      <Badge
                        tone={
                          m.status === 'ACTIVE'
                            ? 'green'
                            : m.status === 'SUSPENDED'
                            ? 'amber'
                            : 'red'
                        }
                      >
                        {m.status}
                      </Badge>
                    </td>
                    <td className="px-5 py-3.5 text-right">
                      <div className="inline-flex flex-wrap items-center justify-end gap-1.5">
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => openEditModal(m)}
                        >
                          <Pencil className="h-3.5 w-3.5" strokeWidth={1.75} />
                          Edit
                        </Button>
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => {
                            setPinTarget(m);
                            setPinValue('');
                          }}
                        >
                          <KeyRound className="h-3.5 w-3.5" strokeWidth={1.75} />
                          PIN
                        </Button>
                        {m.status === 'ACTIVE' ? (
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => handleToggleStatus(m, 'SUSPENDED')}
                          >
                            <ShieldOff className="h-3.5 w-3.5" strokeWidth={1.75} />
                            Suspend
                          </Button>
                        ) : m.status === 'SUSPENDED' ? (
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => handleToggleStatus(m, 'ACTIVE')}
                          >
                            <UserCheck className="h-3.5 w-3.5" strokeWidth={1.75} />
                            Reactivate
                          </Button>
                        ) : null}
                        {m.status !== 'REVOKED' && (
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => setRevokeTarget(m)}
                          >
                            <Trash2 className="h-3.5 w-3.5 text-[#dc2626]" strokeWidth={1.75} />
                            Revoke
                          </Button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Card className="overflow-hidden">
        <div className="border-b border-[#171717]/8 px-5 py-3.5">
          <h2 className="text-sm font-medium text-[#171717]">Invitations ({invitations.length})</h2>
        </div>
        {invitations.length === 0 ? (
          <div className="p-6 text-xs text-[#737373]">No pending or historical invitations.</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-[#fafafa] text-xs font-medium text-[#737373] border-b border-[#171717]/8">
                <tr>
                  <th className="px-5 py-3">Invitee</th>
                  <th className="px-5 py-3">Role</th>
                  <th className="px-5 py-3">Status</th>
                  <th className="px-5 py-3">Expires</th>
                  <th className="px-5 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#171717]/8">
                {invitations.map((inv) => (
                  <tr key={inv.id}>
                    <td className="px-5 py-3">
                      <p className="font-medium text-[#171717]">{inv.fullName}</p>
                      <p className="text-xs text-[#737373]">{inv.email || inv.phone}</p>
                    </td>
                    <td className="px-5 py-3">
                      <Badge tone="neutral">{inv.role}</Badge>
                    </td>
                    <td className="px-5 py-3">
                      <Badge
                        tone={
                          inv.status === 'ACCEPTED'
                            ? 'green'
                            : inv.status === 'PENDING'
                            ? 'amber'
                            : 'red'
                        }
                      >
                        {inv.status}
                      </Badge>
                    </td>
                    <td className="px-5 py-3 text-xs tabular-nums text-[#525252]">
                      {new Date(inv.expiresAt).toLocaleDateString()}
                    </td>
                    <td className="px-5 py-3 text-right">
                      {inv.status === 'PENDING' && (
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => handleRevokeInvite(inv.id)}
                        >
                          Revoke
                        </Button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Modal
        isOpen={inviteOpen}
        onClose={() => setInviteOpen(false)}
        title="Invite staff member"
        description="Invitations are single-use, hashed server-side, and expire in 48 hours."
      >
        {createdInviteUrl ? (
          <div className="space-y-4">
            <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-800">
              Single-use invitation link generated:
            </div>
            <div className="flex items-center gap-2 rounded-lg border border-[#171717]/12 bg-[#fafafa] p-2.5">
              <code className="flex-1 truncate text-xs font-mono text-[#171717]">
                {createdInviteUrl}
              </code>
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  navigator.clipboard.writeText(createdInviteUrl);
                  toast({ title: 'Invite link copied', kind: 'success' });
                }}
              >
                <Copy className="h-3.5 w-3.5" strokeWidth={1.75} />
              </Button>
            </div>
            <Button className="w-full" onClick={() => setInviteOpen(false)}>
              Done
            </Button>
          </div>
        ) : (
          <form onSubmit={handleCreateInvite} className="space-y-4">
            <Input
              label="Full name"
              required
              value={inviteForm.fullName}
              onChange={(e) => setInviteForm({ ...inviteForm, fullName: e.target.value })}
            />
            <div className="grid gap-3 sm:grid-cols-2">
              <Input
                label="Email"
                type="email"
                value={inviteForm.email}
                onChange={(e) => setInviteForm({ ...inviteForm, email: e.target.value })}
              />
              <Input
                label="Phone"
                value={inviteForm.phone}
                onChange={(e) => setInviteForm({ ...inviteForm, phone: e.target.value })}
              />
            </div>
            <Select
              label="Assigned role"
              value={inviteForm.role}
              onChange={(e) => setInviteForm({ ...inviteForm, role: e.target.value })}
            >
              <option value="WAITER">Floor staff / Waiter</option>
              <option value="KITCHEN">Kitchen staff</option>
              <option value="MANAGER">Manager (Owner only)</option>
              <option value="OWNER">Co-Owner (Owner only)</option>
            </Select>
            <div className="grid gap-3 sm:grid-cols-2">
              <Input
                label="Department (optional)"
                value={inviteForm.department}
                onChange={(e) => setInviteForm({ ...inviteForm, department: e.target.value })}
                placeholder="Floor / Hot Kitchen"
              />
              <Input
                label="Assigned section (optional)"
                value={inviteForm.assignedSection}
                onChange={(e) => setInviteForm({ ...inviteForm, assignedSection: e.target.value })}
                placeholder="Patio / Main Hall"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="outline" onClick={() => setInviteOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" loading={submitting}>
                <UserPlus className="h-4 w-4" strokeWidth={1.75} />
                Create invitation
              </Button>
            </div>
          </form>
        )}
      </Modal>

      <Modal
        isOpen={Boolean(pinTarget)}
        onClose={() => setPinTarget(null)}
        title={`Set terminal PIN for ${pinTarget?.fullName || 'staff'}`}
        description="PINs are hashed with scrypt and rate-limited against brute-force attempts."
      >
        <form onSubmit={handleSavePin} className="space-y-4">
          <Input
            label="4 to 6 digit numeric PIN"
            type="password"
            inputMode="numeric"
            maxLength={6}
            required
            value={pinValue}
            onChange={(e) => setPinValue(e.target.value.replace(/\D/g, ''))}
            placeholder="1234"
          />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setPinTarget(null)}>
              Cancel
            </Button>
            <Button type="submit" loading={submitting}>
              Save PIN
            </Button>
          </div>
        </form>
      </Modal>

      <Modal
        isOpen={Boolean(editTarget)}
        onClose={() => setEditTarget(null)}
        title={`Edit ${editTarget?.fullName || 'staff member'}`}
        description="Role changes and permission boundaries are validated on the server."
      >
        <form onSubmit={handleSaveEdit} className="space-y-4">
          <Input
            label="Full name"
            required
            value={editForm.fullName}
            onChange={(e) => setEditForm({ ...editForm, fullName: e.target.value })}
          />
          <Select
            label="Role"
            value={editForm.role}
            onChange={(e) => setEditForm({ ...editForm, role: e.target.value })}
          >
            <option value="WAITER">Floor staff / Waiter</option>
            <option value="KITCHEN">Kitchen staff</option>
            <option value="MANAGER">Manager (Owner only)</option>
            <option value="OWNER">Co-Owner (Owner only)</option>
          </Select>
          <div className="grid gap-3 sm:grid-cols-2">
            <Input
              label="Department"
              value={editForm.department}
              onChange={(e) => setEditForm({ ...editForm, department: e.target.value })}
              placeholder="Floor / Hot Kitchen"
            />
            <Input
              label="Assigned section"
              value={editForm.assignedSection}
              onChange={(e) => setEditForm({ ...editForm, assignedSection: e.target.value })}
              placeholder="Main Hall / Patio"
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setEditTarget(null)}>
              Cancel
            </Button>
            <Button type="submit" loading={submitting}>
              Save changes
            </Button>
          </div>
        </form>
      </Modal>

      <Modal
        isOpen={Boolean(revokeTarget)}
        onClose={() => setRevokeTarget(null)}
        title={`Revoke access for ${revokeTarget?.fullName || 'staff member'}?`}
        description="Revoking membership immediately ends active PIN terminal sessions and removes portal access."
      >
        <div className="flex justify-end gap-2 pt-2">
          <Button type="button" variant="outline" onClick={() => setRevokeTarget(null)}>
            Cancel
          </Button>
          <Button type="button" variant="danger" loading={submitting} onClick={handleConfirmRevoke}>
            Revoke membership
          </Button>
        </div>
      </Modal>
    </div>
  );
}
