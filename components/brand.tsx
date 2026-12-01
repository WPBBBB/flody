import Image from "next/image";

export function Brand({ compact = false }: { compact?: boolean }) {
  return (
    compact ? (
      <span className="brand brand-compact"><span className="brand-mark"><Image src="/brand/flody-icon.svg" alt="" width={38} height={38} unoptimized /></span></span>
    ) : (
      <div className="brand">
        <Image className="brand-logo" src="/brand/flody-logo.svg" alt="Flody" width={116} height={58} unoptimized priority />
        <span className="brand-copy"><strong>البريد الحكومي</strong><small>هيئة الحشد الشعبي</small></span>
      </div>
    )
  );
}
