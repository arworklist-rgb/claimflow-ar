"use client";

import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useAuth } from "@/lib/auth/use-auth";
import { uid, useDemoStore } from "@/lib/store/demo-store";
import { CLAIM_ACTIONS, type ClaimAction } from "@/lib/types";

export function AddClaimDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const { userId } = useAuth();
  const practices = useDemoStore((s) => s.practices);
  const selectedPracticeId = useDemoStore((s) => s.selectedPracticeId);
  const importNewClaims = useDemoStore((s) => s.importNewClaims);

  const today = new Date().toISOString().slice(0, 10);
  const [practiceId, setPracticeId] = useState("");
  const [claimId, setClaimId] = useState("");
  const [account, setAccount] = useState("");
  const [patientName, setPatientName] = useState("");
  const [claimDate, setClaimDate] = useState(today);
  const [dos, setDos] = useState(today);
  const [billedAmount, setBilledAmount] = useState("");
  const [balance, setBalance] = useState("");
  const [responsible, setResponsible] = useState("Insurance");
  const [action, setAction] = useState<ClaimAction>("New");

  const effectivePracticeId =
    practiceId || (selectedPracticeId !== "all" ? selectedPracticeId : practices[0]?.id ?? "");

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const practice = practices.find((p) => p.id === effectivePracticeId) ?? practices[0];
    if (!practice || !claimId.trim() || !patientName.trim()) {
      toast.error("Practice, Claim No, and Patient Name are required.");
      return;
    }

    const amount = Number(billedAmount) || 0;
    const balanceAmount = balance.trim() ? Number(balance) || 0 : amount;
    const nowIso = new Date().toISOString();
    const newId = uid("clm");

    importNewClaims(
      [
        {
          id: newId,
          claimId: claimId.trim(),
          account: account.trim() || undefined,
          patientName: patientName.trim(),
          claimDate: claimDate || dos,
          dos,
          billedDate: claimDate || dos,
          responsible,
          provider: "Manual Entry",
          cpt: "99213",
          billedAmount: amount,
          balance: balanceAmount,
          denialCodes: [],
          practiceId: practice.id,
          practiceName: practice.name,
          softwareId: practice.softwareId,
          action,
        },
      ],
      {
        id: uid("up"),
        fileName: "Manual Entry",
        type: "New",
        practiceName: practice.name,
        rows: 1,
        uploadedBy: userId,
        uploadedAt: nowIso,
        status: "Completed",
      },
      userId,
    );

    toast.success(`Added claim ${claimId.trim()}`);
    setClaimId("");
    setAccount("");
    setPatientName("");
    setBilledAmount("");
    setBalance("");
    onOpenChange(false);
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <form onSubmit={handleSubmit} className="space-y-4">
          <DialogHeader>
            <DialogTitle>Add Claim to Worklist</DialogTitle>
            <DialogDescription>Create a single claim directly or use dropdowns to classify it.</DialogDescription>
          </DialogHeader>

          <div className="space-y-2">
            <Label>Practice</Label>
            <Select value={effectivePracticeId} onValueChange={setPracticeId}>
              <SelectTrigger><SelectValue placeholder="Select practice" /></SelectTrigger>
              <SelectContent>
                {practices.map((p) => (
                  <SelectItem key={p.id} value={p.id}>{p.name}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-2">
              <Label htmlFor="add-claim-no">Claim No *</Label>
              <Input id="add-claim-no" required placeholder="CLM-10099" value={claimId} onChange={(e) => setClaimId(e.target.value)} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="add-account-no">Account No</Label>
              <Input id="add-account-no" placeholder="A-20417" value={account} onChange={(e) => setAccount(e.target.value)} />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-2">
              <Label htmlFor="add-claim-date">Claim Date</Label>
              <Input id="add-claim-date" type="date" value={claimDate} onChange={(e) => setClaimDate(e.target.value)} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="add-dos">Service Date</Label>
              <Input id="add-dos" type="date" value={dos} onChange={(e) => setDos(e.target.value)} />
            </div>
          </div>

          <div className="space-y-2">
            <Label htmlFor="add-patient">Patient Name *</Label>
            <Input id="add-patient" required placeholder="Doe, Jane" value={patientName} onChange={(e) => setPatientName(e.target.value)} />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-2">
              <Label htmlFor="add-billed">Billed ($)</Label>
              <Input id="add-billed" type="number" min="0" step="0.01" placeholder="250.00" value={billedAmount} onChange={(e) => setBilledAmount(e.target.value)} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="add-balance">Balance ($)</Label>
              <Input id="add-balance" type="number" min="0" step="0.01" placeholder="Defaults to Billed" value={balance} onChange={(e) => setBalance(e.target.value)} />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-2">
              <Label>Responsible</Label>
              <Select value={responsible} onValueChange={setResponsible}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="Insurance">Insurance</SelectItem>
                  <SelectItem value="Patient">Patient</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label>Action</Label>
              <Select value={action} onValueChange={(v) => setAction(v as ClaimAction)}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  {CLAIM_ACTIONS.map((a) => (
                    <SelectItem key={a} value={a}>{a}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
            <Button type="submit">Add Claim</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
