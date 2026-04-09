"use client";

import { useState } from "react";

type CopyTextButtonProps = {
  value: string;
  className?: string;
  label?: string;
  doneLabel?: string;
  failedLabel?: string;
};

type CopyStatus = "idle" | "done" | "failed";

async function copyWithClipboardApi(value: string): Promise<boolean> {
  if (typeof navigator === "undefined" || !navigator.clipboard || !window.isSecureContext) {
    return false;
  }
  try {
    await navigator.clipboard.writeText(value);
    return true;
  } catch {
    return false;
  }
}

function copyWithExecCommand(value: string): boolean {
  if (typeof document === "undefined") return false;
  const textarea = document.createElement("textarea");
  textarea.value = value;
  textarea.setAttribute("readonly", "");
  textarea.style.position = "fixed";
  textarea.style.top = "0";
  textarea.style.left = "0";
  textarea.style.opacity = "0";
  textarea.style.pointerEvents = "none";
  textarea.style.zIndex = "-1";
  document.body.appendChild(textarea);

  const selection = document.getSelection();
  const previousRange = selection && selection.rangeCount > 0 ? selection.getRangeAt(0) : null;

  textarea.focus();
  textarea.select();
  textarea.setSelectionRange(0, textarea.value.length);

  let copied = false;
  try {
    copied = document.execCommand("copy");
  } catch {
    copied = false;
  }

  document.body.removeChild(textarea);

  if (selection) {
    selection.removeAllRanges();
    if (previousRange) {
      selection.addRange(previousRange);
    }
  }

  return copied;
}

export function CopyTextButton({
  value,
  className = "tap-target tap-feedback inline-flex items-center justify-center rounded-full bg-ink px-3 py-1 text-xs font-semibold leading-none text-paper",
  label = "コピー",
  doneLabel = "コピー済み",
  failedLabel = "コピー失敗"
}: CopyTextButtonProps) {
  const [status, setStatus] = useState<CopyStatus>("idle");

  async function handleCopy(): Promise<void> {
    if (!value.trim()) return;

    const copiedByClipboard = await copyWithClipboardApi(value);
    const copied = copiedByClipboard || copyWithExecCommand(value);
    setStatus(copied ? "done" : "failed");
    window.setTimeout(() => {
      setStatus("idle");
    }, 1500);
  }

  return (
    <button
      type="button"
      onClick={() => void handleCopy()}
      className={`${className} inline-flex items-center justify-center leading-none align-middle`}
      aria-label={label}
    >
      {status === "done" ? doneLabel : status === "failed" ? failedLabel : label}
    </button>
  );
}
