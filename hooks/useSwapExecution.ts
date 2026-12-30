"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useAccount, useConfig } from "wagmi";
import { getTransaction, getTransactionReceipt, waitForTransactionReceipt } from "wagmi/actions";
import { executeTrade, type TradeExecutionSnapshot } from "@/lib/trade/trade-execution";
import { idleTradeExecutionSnapshot } from "@/lib/trade/trade-execution-snapshot";
import type { TradeProposal } from "@/lib/trade/trade-types";
import { swapQuotePolicyError, verifySwapSettlement, type SwapSettlement } from "@/lib/swap/swap-policy";
import { APPROVAL_STILL_INSUFFICIENT, APPROVAL_VERIFICATION_DELAYED, APPROVAL_VERIFYING_LABEL, readSwapAllowance, receiptHasApproval, swapTransactionMatches, validateSwapWallet } from "@/lib/swap/swap-wallet";
import { useSwapBalances } from "./useSwapBalances";

export interface SwapActivity {
  id: string;
  proposal: TradeProposal;
  startedAt: number;
  approvalHash: string | null;
  swapHash: string | null;
  approvalStatus: "pending" | "confirmed" | "reverted" | "unknown" | null;
  swapStatus: "pending" | "confirmed" | "reverted" | "unverified" | null;
  proof: SwapSettlement | null;
}

export function useSwapExecution(proposal: TradeProposal | null, refreshQuote: (p: TradeProposal) => Promise<TradeProposal>) {
  const account = useAccount();
  const config = useConfig();
  const [snapshot, setSnapshot] = useState<TradeExecutionSnapshot>(idleTradeExecutionSnapshot());
  const [proof, setProof] = useState<SwapSettlement | null>(null);
  const [activities, setActivities] = useState<SwapActivity[]>([]);
  const [checking, setChecking] = useState(false);
  const [sessionExpired, setSessionExpired] = useState(false);
  const [quoteUpdated, setQuoteUpdated] = useState(false);
  const [historyError, setHistoryError] = useState<string | null>(null);
  const mounted = useRef(true);
  const session = useRef(0);
  const active = useRef(false);
  const approvalReceipt = useRef<Awaited<ReturnType<typeof getTransactionReceipt>> | null>(null);
  const accountRef = useRef(account);
  accountRef.current = account;
  const refreshBalancesRef = useRef<() => void>(() => {});
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  const isBusy = snapshot.state !== "IDLE" && snapshot.state !== "SUCCESS" && snapshot.state !== "ERROR";
  const open = useCallback((p: TradeProposal) => {
    session.current += 1;
    setProof(null);
    setQuoteUpdated(false);
    setSessionExpired(false);
    setSnapshot(idleTradeExecutionSnapshot());
    approvalReceipt.current = null;
  }, []);
  const close = useCallback(() => {
    session.current += 1;
    setSnapshot(idleTradeExecutionSnapshot());
    setProof(null);
  }, []);
  const confirm = useCallback(async () => {
    if (!proposal || active.current) return;
    const policy = swapQuotePolicyError(proposal);
    if (policy) { setSnapshot(s => ({ ...s, state: "ERROR", error: { code: "INVALID_INPUT", message: policy } })); return; }
    active.current = true;
    const run = session.current;
    const activityId = `${proposal.quoteId}-${Date.now()}`;
    let effective = proposal;
    let verified: SwapSettlement | null = null;
    let approvalStatus: SwapActivity["approvalStatus"] = null;
    let last: TradeExecutionSnapshot = idleTradeExecutionSnapshot();
    setSnapshot(s => ({ ...s, state: "REQUOTING", error: null, stepLabel: "Checking live swap details…" }));
    const update = (next: TradeExecutionSnapshot) => {
      last = next;
      if (session.current === run) setSnapshot(next);
      if (!next.approvalHash && !next.swapHash) return;
      const entry: SwapActivity = { id: activityId, proposal: effective, startedAt: Date.now(), approvalHash: next.approvalHash, swapHash: next.swapHash,
        approvalStatus: next.approvalHash ? approvalStatus ?? "pending" : null,
        swapStatus: !next.swapHash ? null : next.state === "SUCCESS" && verified?.verified ? "confirmed"
          : next.state === "ERROR" ? next.error?.code === "SEND_FAILED" ? "reverted" : "unverified" : "pending", proof: verified };
      setActivities(current => {
        const existing = current.find(a => a.id === activityId);
        return [{ ...entry, startedAt: existing?.startedAt ?? entry.startedAt }, ...current.filter(a => a.id !== activityId)].slice(0, 20);
      });
    };
    try {
      await executeTrade({ proposal, confirmationState: "READY_FOR_CONFIRMATION", currentAccount: accountRef.current.address, currentChainId: accountRef.current.chainId,
        safety: {
          beforeSignature: async (p, phase) => {
            if (!mounted.current || session.current !== run) return { code: "INVALID_INPUT", message: "Swap view closed. No further wallet request was initiated." };
            const invalid = await validateSwapWallet(p, phase, approvalReceipt.current);
            return !mounted.current || session.current !== run ? { code: "INVALID_INPUT", message: "Swap view closed. Request a new quote." } : invalid;
          },
          onEffectiveProposal: p => { effective = p; if (session.current === run) setProposal(p); },
          readAllowance: (p, receipt) => readSwapAllowance(p, receipt ?? approvalReceipt.current),
          onApprovalReceipt: (_hash, status, receipt) => {
            if (status === "success") approvalReceipt.current = receipt;
            approvalStatus = status === "success" ? "confirmed" : "reverted"; refreshBalancesRef.current();
          },
          verifySettlement: async (p, receipt) => {
            if (!mounted.current || session.current !== run) return { code: "INVALID_INPUT", message: "Swap view closed." };
            const remote = await fetch("/api/swap/verify", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ proposal: p, receipt }) }).then(r => r.json()).catch(() => null);
            if (remote && typeof remote.verified === "boolean") {
              verified = remote;
              if (session.current === run) setProof(verified);
              return remote.error ?? (verified.verified ? null : { code: "PROVIDER_ERROR", message: verified.reason! });
            }
            verified = verifySwapSettlement(p, receipt);
            if (session.current === run) setProof(verified);
            return verified.verified ? null : { code: "PROVIDER_ERROR", message: verified.reason! };
          },
        } }, update);
      if (last.error?.code === "QUOTE_EXPIRED" && !last.swapHash && mounted.current && session.current === run) {
        setSnapshot(s => ({ ...s, state: "REQUOTING", error: null, stepLabel: "Refreshing quote…" }));
        try {
          const fresh = await refreshQuote(effective);
          if (mounted.current && session.current === run) {
            setProposal(fresh); setQuoteUpdated(true);
            setSnapshot({ ...idleTradeExecutionSnapshot(), approvalHash: last.approvalHash });
          }
        } catch (e) {
          if (mounted.current && session.current === run) setSnapshot(s => ({ ...s, state: "ERROR", error: { code: "PROVIDER_ERROR", message: e instanceof Error ? e.message : "Quote refresh failed." } }));
        }
      }
    } finally {
      if (last.approvalHash && !last.swapHash && approvalStatus === null) setActivities(current => current.map(a => a.id === activityId ? { ...a, approvalStatus: "unknown" } : a));
      active.current = false; refreshBalancesRef.current();
    }
  }, [proposal, snapshot.swapHash, snapshot.approvalHash, activities, refreshQuote, retryQuote]);
  const retryAllowanceCheck = useCallback(async () => {
    if (!proposal || active.current || snapshot.swapHash || !snapshot.approvalHash) return;
    if (snapshot.error?.message !== APPROVAL_VERIFICATION_DELAYED) return;
    const run = session.current;
    active.current = true;
    setSnapshot((s) => ({ ...s, state: "APPROVING", error: null, stepLabel: APPROVAL_VERIFYING_LABEL }));
    try {
      const value = await readSwapAllowance(proposal, approvalReceipt.current);
      if (!mounted.current || session.current !== run) return;
      let required = 0n;
      try { required = BigInt(proposal.fromAmount); } catch { required = 0n; }
      if (value !== null && required > 0n && value >= required) {
        setSnapshot((s) => ({ ...s, state: "IDLE", error: null, stepLabel: null }));
      } else if (value !== null) {
        setSnapshot((s) => ({ ...s, state: "ERROR", stepLabel: null, error: { code: "APPROVAL_FAILED", message: APPROVAL_STILL_INSUFFICIENT } }));
      } else {
        setSnapshot((s) => ({ ...s, state: "ERROR", stepLabel: null, error: { code: "PROVIDER_ERROR", message: APPROVAL_VERIFICATION_DELAYED } }));
      }
    } catch {
      if (mounted.current && session.current === run) {
        setSnapshot((s) => ({ ...s, state: "ERROR", stepLabel: null, error: { code: "PROVIDER_ERROR", message: APPROVAL_VERIFICATION_DELAYED } }));
      }
    } finally { active.current = false; }
  }, [proposal, snapshot.swapHash, snapshot.approvalHash, snapshot.error?.message]);
  const checkHistory = useCallback(async () => {
    if (checking || active.current) return;
    const wallet = accountRef.current;
    if (!wallet.address || wallet.chainId !== 8453 || !wallet.isConnected) return;
    setChecking(true); setHistoryError(null);
    const historySession = session.current;
    let readFailed = false;
    try {
      const mine = activities.filter(a => a.proposal.taker.toLowerCase() === wallet.address!.toLowerCase());
      const updated = await Promise.all(mine.map(async a => {
        let next = { ...a };
        if (a.approvalHash) {
          try { const receipt = await getTransactionReceipt(config, { hash: a.approvalHash, chainId: 8453 });
            const hashOk = receipt.transactionHash?.toLowerCase() === a.approvalHash.toLowerCase();
            const direct = hashOk && receipt.from?.toLowerCase() === a.proposal.taker.toLowerCase() && receipt.to?.toLowerCase() === a.proposal.from.address.toLowerCase();
            let amount = -1n;
            try { amount = BigInt(a.proposal.fromAmount); } catch { amount = -1n; }
            const logProof = hashOk && !!a.proposal.permit2Spender && receiptHasApproval(
              receipt.logs, a.proposal.from.address, a.proposal.taker, a.proposal.permit2Spender, amount,
            );
            if (direct || logProof) next.approvalStatus = receipt.status === "success" ? "confirmed" : "reverted";
            else next.approvalStatus = "unknown";
            if (next.approvalStatus === "confirmed" && mounted.current && session.current === historySession && snapshot.approvalHash === a.approvalHash) approvalReceipt.current = receipt;
          } catch { readFailed = true; }
        }
        if (a.swapHash) {
          try {
            const [receipt, tx] = await Promise.all([getTransactionReceipt(config, { hash: a.swapHash, chainId: 8453 }), getTransaction(config, { hash: a.swapHash, chainId: 8453 })]);
            const transactionMatches = swapTransactionMatches(a.proposal, receipt, tx);
            const result = transactionMatches ? verifySwapSettlement(a.proposal, receipt) : null;
            next = { ...next, swapStatus: !transactionMatches ? "unverified" : receipt.status === "reverted" ? "reverted" : result?.verified ? "confirmed" : "unverified", proof: result };
            if (mounted.current && session.current === historySession && snapshot.swapHash === a.swapHash && result?.verified) {
              setProof(result); setSnapshot(s => s.swapHash === a.swapHash ? { ...s, state: "SUCCESS", error: null } : s);
            }
          } catch { readFailed = true; }
        }
        return next;
      }));
      setActivities(current => current.map(a => updated.find(u => u.id === a.id) ?? a));
      refreshBalancesRef.current();
    } finally { setChecking(false); if (readFailed) setHistoryError("Some transaction receipts could not be refreshed. Status remains pending or previously verified; do not infer failure or resubmit."); }
  }, [activities, checking, snapshot.swapHash]);
  useEffect(() => {
    // Poll only while something is still pending. Once a swap is unverified
    // (verification failed or no matching event) stop the tight loop so the
    // UI does not stay locked on "Checking receipt…".
    const needsPoll = activities.some(a => a.swapStatus === "pending" || a.approvalStatus === "pending");
    if (!needsPoll) return;
    const kick = setTimeout(() => { void checkHistory(); }, 400);
    const interval = setInterval(() => { void checkHistory(); }, 4_000);
    return () => { clearTimeout(kick); clearInterval(interval); };
  }, [activities, checkHistory]);
  return { proposal, snapshot, proof, isBusy, open, close, confirm, retryQuote, retryAllowanceCheck, checking, sessionExpired, quoteUpdated, historyError, checkHistory,
    activities: account.isConnected && account.chainId === 8453 ? activities.filter(a => a.proposal.taker.toLowerCase() === account.address?.toLowerCase()) : [] };
}
