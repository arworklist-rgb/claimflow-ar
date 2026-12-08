"use client";

import { useState } from "react";
import { Shield, UserCheck, UserPlus, Users } from "lucide-react";
import { toast } from "sonner";
import { PageHeader } from "@/components/shared/page-header";
import { StatCard } from "@/components/shared/stat-card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useDemoStore } from "@/lib/store/demo-store";
import type { User } from "@/lib/types";

const RBAC_ROLES = [
  { key: "super_admin", name: "Super Admin", access: "Settings only" },
  { key: "org_admin", name: "Organization Admin", access: "Manage organization, practices and users" },
  { key: "manager", name: "Manager", access: "Access to all practices" },
  { key: "ar_1", name: "AR 1", access: "Access to assigned practices only" },
  { key: "ar_2", name: "AR 2", access: "Access to all practices" },
  { key: "viewer", name: "Viewer", access: "Read-only access" },
];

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
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [inviteEmail, setInviteEmail] = useState("");
  const [defaultPassword, setDefaultPassword] = useState("");
  const [inviteRole, setInviteRole] = useState("ar_1");
  const [formError, setFormError] = useState<string | null>(null);

  function handleAddUser(e: React.FormEvent) {
    e.preventDefault();
    const first = firstName.trim();
    const last = lastName.trim();
    const email = inviteEmail.trim();
    if (!first || !last || !email) {
      setFormError("First name, last name, and email address are required.");
      return;
    }
    const pwErr = validateDefaultPassword(defaultPassword);
    if (pwErr) {
      setFormError(pwErr);
      return;
    }
    if (users.some((u) => u.email.toLowerCase() === email.toLowerCase())) {
      setFormError(`A user with email "${email}" already exists.`);
      return;
    }
    const fullName = `${first} ${last}`;
    addUser({ name: fullName, email, role: mapRoleKeyToDemoRole(inviteRole) });
    setFirstName("");
    setLastName("");
    setInviteEmail("");
    setDefaultPassword("");
    setFormError(null);
    toast.success(`Added user ${fullName} (${email})`);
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
              <Button type="submit">
                <UserPlus className="size-4" /> Add User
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
                  <TableHead>Role</TableHead>
                  <TableHead>Status</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {users.map((u) => (
                  <TableRow key={u.id}>
                    <TableCell>
                      <div className="font-medium">{u.name}</div>
                      <div className="text-muted-foreground text-xs">{u.email}</div>
                    </TableCell>
                    <TableCell><Badge variant="outline">{u.role}</Badge></TableCell>
                    <TableCell>
                      <Badge variant={u.status === "Active" ? "default" : "secondary"}>{u.status}</Badge>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
