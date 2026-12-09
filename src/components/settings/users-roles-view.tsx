"use client";

import { useState } from "react";
import { Pencil, Shield, Trash2, UserCheck, UserPlus, Users } from "lucide-react";
import { toast } from "sonner";
import { PageHeader } from "@/components/shared/page-header";
import { StatCard } from "@/components/shared/stat-card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { isUuid } from "@/lib/supabase/api-sync";
import { useDemoStore } from "@/lib/store/demo-store";
import type { Status, User } from "@/lib/types";

const RBAC_ROLES = [
  { key: "super_admin", name: "Super Admin", access: "Settings only" },
  { key: "org_admin", name: "Organization Admin", access: "Manage organization, practices and users" },
  { key: "manager", name: "Manager", access: "Access to all practices" },
  { key: "ar_1", name: "AR 1", access: "Access to assigned practices only" },
  { key: "ar_2", name: "AR 2", access: "Access to all practices" },
  { key: "viewer", name: "Viewer", access: "Read-only access" },
];

const ROLE_NAME_BY_KEY = new Map(RBAC_ROLES.map((r) => [r.key, r.name]));

export function validateDefaultPassword(password: string): string | null {
  if (password.length < 8 || password.length > 10) {
    return "Default password must be 8 to 10 characters.";
  }
  if (!/[A-Z]/.test(password)) {
    return "Default password must include at least 1 uppercase letter.";
  }
  if (!/[0-9]/.test(password)) {
    return "Default password must include at least 1 number.";
  }
  if (!/[^A-Za-z0-9]/.test(password)) {
    return "Default password must include at least 1 special character.";
  }
  return null;
}

function mapRoleKeyToDemoRole(roleKey: string): User["role"] {
  switch (roleKey) {
    case "super_admin":
    case "org_admin":
    case "manager":
      return "Admin";
    case "ar_2":
      return "Coder";
    default:
      return "AR Specialist";
  }
}

export function UsersRolesView() {
  const users = useDemoStore((s) => s.users);
  const practices = useDemoStore((s) => s.practices);
  const addUser = useDemoStore((s) => s.addUser);
  const updateUser = useDemoStore((s) => s.updateUser);
  const deleteUser = useDemoStore((s) => s.deleteUser);
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [inviteEmail, setInviteEmail] = useState("");
  const [defaultPassword, setDefaultPassword] = useState("");
  const [inviteRole, setInviteRole] = useState("ar_1");
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const [editingUser, setEditingUser] = useState<User | null>(null);
  const [editName, setEditName] = useState("");
  const [editEmail, setEditEmail] = useState("");
  const [editRoleKey, setEditRoleKey] = useState("ar_1");
  const [editAdditionalRoles, setEditAdditionalRoles] = useState<string[]>([]);
  const [editStatus, setEditStatus] = useState<Status>("Active");
  const [editPassword, setEditPassword] = useState("");

  async function handleAddUser(e: React.FormEvent) {
    e.preventDefault();
    const first = firstName.trim();
    const last = lastName.trim();
    const email = inviteEmail.trim().toLowerCase();
    if (!first || !last || !email) {
      setFormError("First name, last name, and email address are required.");
      return;
    }
    const pwErr = validateDefaultPassword(defaultPassword);
    if (pwErr) {
      setFormError(pwErr);
      return;
    }
    if (users.some((u) => u.email.toLowerCase() === email)) {
      setFormError(`A user with email "${email}" already exists.`);
      return;
    }

    setSaving(true);
    setFormError(null);
    const fullName = `${first} ${last}`;
    let createdId: string | undefined;

    try {
      const res = await fetch("/api/v1/users", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          first_name: first,
          last_name: last,
          email,
          password: defaultPassword,
          role_key: inviteRole,
          additional_roles: [],
          practice_ids: [],
        }),
      });
      const json = (await res.json().catch(() => null)) as { ok?: boolean; data?: { id?: string }; error?: { message?: string } } | null;
      if (res.status !== 401 && !res.ok) {
        setFormError(json?.error?.message ?? "Failed to create user.");
        setSaving(false);
        return;
      }
      createdId = json?.data?.id;
    } catch {
      // Demo/offline fallback continues with local store
    }

    addUser({ id: createdId, name: fullName, email, role: mapRoleKeyToDemoRole(inviteRole), roleKey: inviteRole });
    setFirstName("");
    setLastName("");
    setInviteEmail("");
    setDefaultPassword("");
    setSaving(false);
    toast.success(`Added user ${fullName} (${email})`);
  }

  function openEdit(u: User) {
    setEditingUser(u);
    setEditName(u.name);
    setEditEmail(u.email);
    setEditRoleKey(u.roleKey ?? (u.role === "Admin" ? "org_admin" : u.role === "Coder" ? "ar_2" : "ar_1"));
    setEditAdditionalRoles(u.additionalRoles ?? []);
    setEditStatus(u.status);
    setEditPassword("");
  }

  async function handleSaveEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!editingUser) return;
    if (editPassword.trim()) {
      const pwErr = validateDefaultPassword(editPassword.trim());
      if (pwErr) {
        toast.error(pwErr);
        return;
      }
    }
    if (isUuid(editingUser.id)) {
      const res = await fetch(`/api/v1/users/${editingUser.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          full_name: editName.trim(),
          email: editEmail.trim().toLowerCase(),
          role_key: editRoleKey,
          additional_roles: editAdditionalRoles,
          status: editStatus,
          ...(editPassword.trim() ? { password: editPassword.trim() } : {}),
        }),
      }).catch(() => null);
      if (res && res.status !== 401 && !res.ok) {
        toast.error("Could not update user.");
        return;
      }
    }
    updateUser(editingUser.id, {
      name: editName.trim(),
      email: editEmail.trim().toLowerCase(),
      role: mapRoleKeyToDemoRole(editRoleKey),
      roleKey: editRoleKey,
      additionalRoles: editAdditionalRoles,
      status: editStatus,
    });
    toast.success(`Updated ${editName.trim()}`);
    setEditingUser(null);
  }

  async function handleDeleteUser(u: User) {
    if (u.isOwner || u.roleKey === "super_admin") {
      toast.error("Admin owner user cannot be deleted.");
      return;
    }
    if (isUuid(u.id)) {
      const res = await fetch(`/api/v1/users/${u.id}`, { method: "DELETE" }).catch(() => null);
      if (res && res.status !== 401 && !res.ok) {
        const json = (await res.json().catch(() => null)) as { error?: { message?: string } } | null;
        toast.error(json?.error?.message ?? "Could not delete user.");
        return;
      }
    }
    deleteUser(u.id);
    toast.success(`Deleted user ${u.name}`);
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Users & Roles"
        description="Invite teammates, assign the 6-tier RBAC roles, and scope practice-level access."
      />

      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard label="Team Members" value={users.length} icon={Users} />
        <StatCard label="Active Users" value={users.filter((u) => u.status === "Active").length} icon={UserCheck} tone="green" />
        <StatCard label="RBAC Roles" value={RBAC_ROLES.length} icon={Shield} />
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Add User</CardTitle>
          <CardDescription>Create a user account with role and default password (8–10 chars, 1 uppercase, 1 number, 1 special character).</CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleAddUser} className="space-y-3" noValidate>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
              <div className="space-y-1.5">
                <Label htmlFor="user-first-name">First Name</Label>
                <Input
                  id="user-first-name"
                  required
                  placeholder="Jane"
                  value={firstName}
                  onChange={(e) => setFirstName(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="user-last-name">Last Name</Label>
                <Input
                  id="user-last-name"
                  required
                  placeholder="Doe"
                  value={lastName}
                  onChange={(e) => setLastName(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="invite-email">Email Address</Label>
                <Input
                  id="invite-email"
                  type="email"
                  required
                  placeholder="specialist@billingteam.com"
                  value={inviteEmail}
                  onChange={(e) => setInviteEmail(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="user-default-password">Default Password</Label>
                <Input
                  id="user-default-password"
                  type="password"
                  required
                  minLength={8}
                  maxLength={10}
                  placeholder="8–10 chars (A-Z, 0-9, !@#)"
                  value={defaultPassword}
                  onChange={(e) => setDefaultPassword(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label>Role</Label>
                <Select value={inviteRole} onValueChange={setInviteRole}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {RBAC_ROLES.map((r) => (
                      <SelectItem key={r.key} value={r.key}>{r.name}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              {formError ? (
                <p role="alert" className="text-sm text-destructive">{formError}</p>
              ) : (
                <span />
              )}
              <Button type="submit" disabled={saving}>
                <UserPlus className="size-4" /> {saving ? "Adding..." : "Add User"}
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Role Definitions</CardTitle>
            <CardDescription>Enforced on both Next.js API routes and PostgreSQL RLS.</CardDescription>
          </CardHeader>
          <CardContent className="p-0">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Role</TableHead>
                  <TableHead>Access Scope</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {RBAC_ROLES.map((r) => (
                  <TableRow key={r.key}>
                    <TableCell className="font-medium">{r.name}</TableCell>
                    <TableCell className="text-muted-foreground text-sm">{r.access}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Organization Users</CardTitle>
            <CardDescription>{practices.length} practices configured for scoped assignment.</CardDescription>
          </CardHeader>
          <CardContent className="p-0">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Name</TableHead>
                  <TableHead>Roles</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {users.map((u) => {
                  const isOwner = Boolean(u.isOwner || u.roleKey === "super_admin");
                  const primaryLabel = (u.roleKey && ROLE_NAME_BY_KEY.get(u.roleKey)) || u.role;
                  return (
                    <TableRow key={u.id}>
                      <TableCell>
                        <div className="font-medium">{u.name}</div>
                        <div className="text-muted-foreground text-xs">{u.email}</div>
                      </TableCell>
                      <TableCell>
                        <div className="flex flex-wrap gap-1">
                          <Badge variant="outline">{primaryLabel}</Badge>
                          {(u.additionalRoles ?? []).map((rk) => (
                            <Badge key={rk} variant="secondary">{ROLE_NAME_BY_KEY.get(rk) ?? rk}</Badge>
                          ))}
                        </div>
                      </TableCell>
                      <TableCell>
                        <Badge variant={u.status === "Active" ? "default" : "secondary"}>{u.status}</Badge>
                      </TableCell>
                      <TableCell className="text-right">
                        <div className="inline-flex items-center gap-1">
                          <Button type="button" variant="ghost" size="icon-sm" aria-label={`Edit ${u.name}`} onClick={() => openEdit(u)}>
                            <Pencil className="size-4" aria-hidden />
                          </Button>
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon-sm"
                            aria-label={`Delete ${u.name}`}
                            disabled={isOwner}
                            title={isOwner ? "Admin owner cannot be deleted" : `Delete ${u.name}`}
                            className={isOwner ? "opacity-40" : "hover:text-destructive"}
                            onClick={() => handleDeleteUser(u)}
                          >
                            <Trash2 className="size-4" aria-hidden />
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      </div>

      <Dialog open={!!editingUser} onOpenChange={(o) => !o && setEditingUser(null)}>
        <DialogContent className="sm:max-w-md">
          <form onSubmit={handleSaveEdit} className="space-y-4">
            <DialogHeader>
              <DialogTitle>Edit User</DialogTitle>
              <DialogDescription>Update user details, primary role, additional roles, or status.</DialogDescription>
            </DialogHeader>
            <div className="space-y-1.5">
              <Label htmlFor="edit-user-name">Full Name</Label>
              <Input id="edit-user-name" required value={editName} onChange={(e) => setEditName(e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="edit-user-email">Email</Label>
              <Input id="edit-user-email" type="email" required value={editEmail} onChange={(e) => setEditEmail(e.target.value)} />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label>Primary Role</Label>
                <Select value={editRoleKey} onValueChange={setEditRoleKey}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {RBAC_ROLES.map((r) => (
                      <SelectItem key={r.key} value={r.key}>{r.name}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label>Status</Label>
                <Select value={editStatus} onValueChange={(v) => setEditStatus(v as Status)}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="Active">Active</SelectItem>
                    <SelectItem value="Inactive">Inactive</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="space-y-2">
              <Label>Additional Roles</Label>
              <div className="grid grid-cols-2 gap-2 rounded-lg border p-3">
                {RBAC_ROLES.filter((r) => r.key !== editRoleKey).map((r) => {
                  const checked = editAdditionalRoles.includes(r.key);
                  return (
                    <label key={r.key} className="flex items-center gap-2 text-sm">
                      <Checkbox
                        checked={checked}
                        onCheckedChange={(v) =>
                          setEditAdditionalRoles((prev) =>
                            v === true ? [...prev, r.key] : prev.filter((x) => x !== r.key),
                          )
                        }
                      />
                      <span>{r.name}</span>
                    </label>
                  );
                })}
              </div>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="edit-user-password">Reset Password (optional)</Label>
              <Input
                id="edit-user-password"
                type="password"
                placeholder="Leave blank to keep current"
                value={editPassword}
                onChange={(e) => setEditPassword(e.target.value)}
              />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setEditingUser(null)}>Cancel</Button>
              <Button type="submit">Save Changes</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
